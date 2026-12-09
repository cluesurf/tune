/**
 * Stage 1: Build structured 14-facet profiles and compute contrast-set distinctness.
 *
 * Usage:
 *   tsx case/v24/code/naming/profile.ts --domain pilot --engine claude --model sonnet --commit
 *   tsx case/v24/code/naming/profile.ts --domain pilot --engine ollama --model qwen3.5:9b --commit
 *   tsx case/v24/code/naming/profile.ts --domain smoke --engine seed --limit 100 --commit
 *   tsx case/v24/code/naming/profile.ts --domain pilot --reweight-only --commit
 */

import path from 'node:path'
import {
  FACETS,
  PATHS,
  appendJsonl,
  callLlmText,
  extractJsonObject,
  hasFlag,
  loadAskHard,
  loadKinds,
  loadVocab,
  mapTextToBases,
  parseArg,
  readCsv,
  readJsonl,
  resolveSingleWord,
  runDirFor,
  writeCsv,
  writeJsonl,
  type Facet,
  type LlmEngine,
  type PilotItem,
  type Profile,
  type Trait,
} from './shared'

const PROFILE_SYSTEM = `You describe concepts and organisms in plain, concrete, sensory English for a naming pipeline.
You NEVER invent or suggest a compound name. You ONLY report real observable traits, uses, likenesses, and cultural stories.
Reply with ONE valid JSON object and nothing else.`

function buildProfilePrompt(item: PilotItem, kindList: string[]): string {
  const sampleKinds = kindList.slice(0, 80).join(', ')
  return `Describe the concept "${item.term}"${item.group === 'plant_v4' ? ' (a plant)' : ''}.
Return ONLY a JSON object with this exact shape:
{
  "gloss": "one short plain sentence of what it is",
  "kind": "single plain concrete category noun (prefer one from: ${sampleKinds}, or another simple concrete noun if none fits)",
  "feeling": "one short plain word for what it makes a person feel, or empty string",
  "known": 0.0 to 1.0 (everyday human familiarity),
  "gendered": true ONLY if the meaning is inherently male or female, else false,
  "traits": [
    { "facet": one of [${FACETS.join(', ')}], "value": "1 to 3 concrete plain English words", "salience": 1 to 5 }
  ]
}
Rules:
- Include 5 to 10 traits across multiple facets.
- Always check "likeness" (what it looks or acts like, e.g. "lion tooth", "sword leaf") and "story" (how people picture it, e.g. "shy", "turns to sun") separately from "look".
- Use concrete sensory words people can see, hear, touch, smell, taste, or feel. Avoid vague adjectives like small, big, good, strong, common.
- Do NOT include proper nouns or Latin words.`
}

function buildSeedProfile(
  item: PilotItem,
  vocab: ReturnType<typeof loadVocab>,
  askByWord: Map<string, ReturnType<typeof loadAskHard>[number]>,
): Profile {
  const traits: Trait[] = []
  const ask = askByWord.get(item.term.toLowerCase())

  if (ask) {
    const pieces = ask.traits
      .split(';')
      .map(s => s.trim())
      .filter(Boolean)
    pieces.forEach((p, idx) => {
      const facet: Facet = idx === 0 ? 'likeness' : idx === 1 ? 'look' : idx === 2 ? 'use' : 'place'
      traits.push({ facet, value: p, salience: Math.max(2, 5 - idx), source: 'ask_hard' })
    })
  } else if (item.source === 'plant_v4' && item.v4_parts) {
    const words = item.v4_parts.split(/\s+/).filter(Boolean)
    const marks = words.slice(0, Math.max(1, words.length - 1))
    marks.forEach((w, idx) => {
      const facet: Facet =
        ['red', 'orange', 'yellow', 'green', 'white', 'dark', 'purple', 'gray'].includes(w)
          ? 'look'
          : ['water', 'ground', 'tree', 'dry'].includes(w)
            ? 'place'
            : ['sweet', 'hot', 'sharp', 'cool', 'smell'].includes(w)
              ? 'smell'
              : ['lion', 'tail', 'sword', 'feather', 'arrow'].includes(w)
                ? 'likeness'
                : ['sting', 'cling'].includes(w)
                  ? 'effect'
                  : 'shape'
      traits.push({ facet, value: w, salience: idx === 0 ? 5 : 4, source: 'seed_v4' })
    })
    if (marks.length >= 2) {
      traits.push({ facet: 'likeness', value: marks.slice(0, 2).join(' '), salience: 4, source: 'seed_v4' })
    }
  } else {
    // Offline seed smoke-test profile using non-leaky English term words only (NEVER holdout_literal!)
    const tokens = item.term
      .toLowerCase()
      .split(/[\s-]+/)
      .filter(Boolean)
    tokens.forEach((t, idx) => {
      traits.push({
        facet: idx === 0 ? 'story' : 'part',
        value: t,
        salience: Math.max(3, 5 - idx),
        source: 'seed_gloss',
      })
    })
    if (item.hint_kind && !tokens.includes(item.hint_kind)) {
      traits.push({ facet: 'part', value: item.hint_kind, salience: 3, source: 'seed_hint' })
    }
  }

  const rawKind = item.hint_kind || (item.source === 'plant_v4' ? 'plant' : 'thing')
  const kindBase = resolveSingleWord(rawKind, vocab) ?? 'thing'

  return {
    id: item.id,
    term: item.term,
    group: item.group,
    genus: item.genus,
    gloss: item.gloss || item.term,
    kind: rawKind,
    kind_base: kindBase,
    feeling: '',
    known: item.known,
    gendered: /\b(man|woman|boy|girl|father|mother|brother|sister|king|queen)\b/i.test(item.term),
    traits,
  }
}

function parseLlmProfile(
  item: PilotItem,
  rawText: string,
  engine: LlmEngine,
  vocab: ReturnType<typeof loadVocab>,
): Profile | null {
  const obj = extractJsonObject<{
    gloss?: string
    kind?: string
    feeling?: string
    known?: number
    gendered?: boolean
    traits?: Array<{ facet?: string; value?: string; salience?: number }>
  }>(rawText)
  if (!obj || !Array.isArray(obj.traits)) return null

  const facetSet = new Set<string>(FACETS)
  const traits: Trait[] = []
  for (const t of obj.traits) {
    const facet = String(t.facet ?? '').toLowerCase().trim()
    const value = String(t.value ?? '').trim()
    const salience = Math.max(1, Math.min(5, Math.round(Number(t.salience) || 3)))
    if (!facetSet.has(facet) || !value) continue
    traits.push({
      facet: facet as Facet,
      value,
      salience,
      source: `llm:${engine}`,
    })
  }
  if (traits.length === 0) return null

  const rawKind = String(obj.kind ?? item.hint_kind ?? 'thing')
    .toLowerCase()
    .trim()
  const kindBase =
    resolveSingleWord(rawKind, vocab) ??
    mapTextToBases(rawKind, vocab, false).bases[0] ??
    resolveSingleWord(item.hint_kind, vocab) ??
    'thing'

  const knownVal = Number(obj.known)
  const known =
    Number.isFinite(knownVal) && knownVal >= 0 && knownVal <= 1 ? knownVal : item.known

  return {
    id: item.id,
    term: item.term,
    group: item.group,
    genus: item.genus,
    gloss: String(obj.gloss ?? item.gloss ?? item.term).trim(),
    kind: rawKind,
    kind_base: kindBase,
    feeling: String(obj.feeling ?? '').trim().toLowerCase(),
    known,
    gendered: Boolean(obj.gendered),
    traits,
  }
}

function computeContrastWeights(
  profiles: Profile[],
  vocab: ReturnType<typeof loadVocab>,
  itemById: Map<string, PilotItem>,
): Profile[] {
  // 1. Canonicalize every trait onto seated base words
  const traitBaseSets = new Map<string, Set<string>>()
  for (const p of profiles) {
    const set = new Set<string>()
    const unmapped: Array<{ facet: Facet; value: string; salience: number; weight: number }> = []
    for (const t of p.traits) {
      const mapped = mapTextToBases(t.value, vocab, p.gendered)
      t.bases = mapped.bases
      for (const b of mapped.bases) set.add(b)
      if (mapped.bases.length === 0 && mapped.unmapped.length > 0) {
        unmapped.push({
          facet: t.facet,
          value: mapped.unmapped.join(' '),
          salience: t.salience,
          weight: t.salience / 5,
        })
      }
    }
    p.unmapped_traits = unmapped
    traitBaseSets.set(p.id, set)
  }

  // 2. Group profiles into contrast sets (by group, fallback to kind_base, fallback to all)
  const byGroup = new Map<string, Profile[]>()
  const byKind = new Map<string, Profile[]>()
  for (const p of profiles) {
    const g = byGroup.get(p.group) ?? []
    g.push(p)
    byGroup.set(p.group, g)

    const k = byKind.get(p.kind_base) ?? []
    k.push(p)
    byKind.set(p.kind_base, k)
  }

  for (const p of profiles) {
    const groupSibs = (byGroup.get(p.group) ?? []).filter(s => s.id !== p.id)
    const kindSibs = (byKind.get(p.kind_base) ?? []).filter(s => s.id !== p.id)
    const siblings =
      groupSibs.length >= 2
        ? groupSibs
        : kindSibs.length >= 2
          ? kindSibs
          : profiles.filter(s => s.id !== p.id)

    for (const t of p.traits) {
      const bases = t.bases ?? []
      if (bases.length === 0 || siblings.length === 0) {
        t.distinct = 0.85
      } else {
        let shared = 0
        for (const sib of siblings) {
          const sibSet = traitBaseSets.get(sib.id)
          if (sibSet && bases.some(b => sibSet.has(b))) shared++
        }
        t.distinct = Number((1 - shared / siblings.length).toFixed(4))
      }
      t.weight = Number(((t.salience / 5) * t.distinct).toFixed(4))
    }

    // Sort traits by weight descending
    p.traits.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))

    // Base test: very familiar (>= 0.8) and not already a seated base in form.csv
    const item = itemById.get(p.id)
    const alreadyBase =
      Boolean(item?.is_base) ||
      vocab.byConcept.has(p.term.toLowerCase()) ||
      vocab.byConcept.has(p.term.toLowerCase().replace(/\s+/g, '_'))
    p.base_candidate = !alreadyBase && p.known >= 0.8
  }

  return profiles
}

function loadPilotItems(inputPath: string): PilotItem[] {
  const rows = readCsv<Record<string, string>>(inputPath)
  return rows.map(r => ({
    id: r.id,
    term: r.term,
    source: (r.source as PilotItem['source']) || 'custom',
    group: r.group || 'general',
    genus: r.genus || '',
    hint_kind: r.hint_kind || '',
    gloss: r.gloss || r.term,
    known: Number(r.known) || 0.7,
    is_base: r.is_base === 'yes' || r.is_base === 'true',
    v4_parts: r.v4_parts || '',
    holdout_chinese: r.holdout_chinese || '',
    holdout_literal: r.holdout_literal || '',
    holdout_bases: r.holdout_bases || '',
  }))
}

function main() {
  const domain = parseArg('--domain', 'pilot')
  const inputPath = parseArg('--input', path.join(PATHS.goldDir, 'pilot.csv'))
  const engine = (parseArg('--engine', 'claude') as LlmEngine) || 'claude'
  const model = parseArg('--model', engine === 'ollama' ? 'qwen3.5:9b' : 'sonnet')
  const limit = Number(parseArg('--limit', '0')) || 0
  const reweightOnly = hasFlag('--reweight-only')
  const commit = hasFlag('--commit')

  const vocab = loadVocab()
  const kinds = [...loadKinds().keys()]
  const askByWord = new Map(loadAskHard().map(a => [a.word.toLowerCase(), a]))
  const allItems = loadPilotItems(inputPath)
  const items = limit > 0 ? allItems.slice(0, limit) : allItems
  const itemById = new Map(allItems.map(i => [i.id, i]))

  const outDir = runDirFor(domain)
  const rawProfilePath = path.join(outDir, 'profile.jsonl')
  const weightedPath = path.join(outDir, 'profile-weighted.jsonl')
  const baseCandPath = path.join(outDir, 'base-candidates.csv')

  const existing = readJsonl<Profile>(rawProfilePath)
  const existingById = new Map(existing.map(p => [p.id, p]))
  const missing = items.filter(i => !existingById.has(i.id))

  console.log(`=== Stage 1: Profile (${domain}) ===`)
  console.log(`Input items:       ${items.length} (${inputPath})`)
  console.log(`Already profiled:  ${existingById.size}`)
  console.log(`Remaining to run:  ${reweightOnly ? 0 : missing.length}`)
  console.log(`Engine / model:    ${reweightOnly ? 'reweight-only' : `${engine} / ${model}`}`)

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to generate profiles and compute contrast weights.`)
    return
  }

  let newlyAdded = 0
  let failed = 0

  if (!reweightOnly) {
    for (let i = 0; i < missing.length; i++) {
      const item = missing[i]
      let profile: Profile | null = null

      if (engine === 'seed') {
        profile = buildSeedProfile(item, vocab, askByWord)
      } else {
        const prompt = buildProfilePrompt(item, kinds)
        for (let attempt = 0; attempt < 2 && !profile; attempt++) {
          try {
            const raw = callLlmText({
              engine,
              model,
              system: PROFILE_SYSTEM,
              prompt,
            })
            profile = parseLlmProfile(item, raw, engine, vocab)
          } catch (err) {
            if (attempt === 1) {
              console.error(`  [fail] ${item.id} (${item.term}): ${(err as Error).message}`)
            }
          }
        }
      }

      if (profile) {
        appendJsonl(rawProfilePath, profile)
        existingById.set(profile.id, profile)
        newlyAdded++
      } else {
        failed++
      }

      if ((i + 1) % 20 === 0 || i + 1 === missing.length) {
        console.log(`  progress: ${i + 1}/${missing.length} (added ${newlyAdded}, failed ${failed})`)
      }
    }
  }

  const activeProfiles = items
    .map(i => existingById.get(i.id))
    .filter((p): p is Profile => Boolean(p))

  const weighted = computeContrastWeights(activeProfiles, vocab, itemById)
  writeJsonl(weightedPath, weighted)

  const baseCandidates = weighted
    .filter(p => p.base_candidate)
    .sort((a, b) => b.known - a.known)
    .map(p => ({
      id: p.id,
      term: p.term,
      known: p.known.toFixed(2),
      kind_base: p.kind_base,
      gloss: p.gloss,
    }))
  writeCsv(baseCandPath, ['id', 'term', 'known', 'kind_base', 'gloss'], baseCandidates)

  console.log(`\nDone Stage 1:`)
  console.log(`  Weighted profiles: ${weighted.length} -> ${weightedPath}`)
  console.log(`  Base candidates:   ${baseCandidates.length} -> ${baseCandPath}`)
}

main()
