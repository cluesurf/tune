/**
 * Stage 1: Build structured 14-facet profiles and compute contrast-set distinctness.
 *
 * Supports resumable append-only profiling with parallel workers and batching:
 *   tsx case/v24/code/naming/profile.ts --domain pilot --engine claude --model sonnet --batch 5 --concurrency 4 --commit
 *   tsx case/v24/code/naming/profile.ts --domain pilot --engine ollama --model qwen3.5:9b --batch 3 --concurrency 2 --commit
 *   tsx case/v24/code/naming/profile.ts --domain smoke --engine seed --limit 100 --commit
 *   tsx case/v24/code/naming/profile.ts --domain pilot --reweight-only --commit
 */

import path from 'node:path'
import {
  FACETS,
  PATHS,
  appendJsonl,
  callLlmTextAsync,
  extractJsonArray,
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
  runPool,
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
Reply with valid JSON and nothing else.`

interface RawProfileJson {
  id?: string
  gloss?: string
  kind?: string
  feeling?: string
  known?: number
  gendered?: boolean
  traits?: Array<{ facet?: string; value?: string; salience?: number }>
}

function buildBatchProfilePrompt(batch: PilotItem[], kindList: string[]): string {
  const sampleKinds = kindList.slice(0, 80).join(', ')
  const lines = batch
    .map(
      item =>
        `- id="${item.id}", term="${item.term}"${item.group === 'plant_v4' ? ' (a plant)' : ''}`,
    )
    .join('\n')

  return `Describe each of the ${batch.length} concepts below independently:
${lines}

Return ONLY a JSON array of ${batch.length} objects, each with this exact shape:
[
  {
    "id": "exact id from input",
    "gloss": "one short plain sentence of what it is",
    "kind": "single plain concrete category noun (prefer one from: ${sampleKinds}, or another simple concrete noun if none fits)",
    "feeling": "one short plain word for what it makes a person feel, or empty string",
    "known": 0.0 to 1.0,
    "gendered": true ONLY if inherently male or female, else false,
    "traits": [
      { "facet": one of [${FACETS.join(', ')}], "value": "1 to 3 concrete plain English words", "salience": 1 to 5 }
    ]
  }
]
Rules:
- Include 5 to 9 traits per item across multiple facets.
- Always check "likeness" (what it looks or acts like, e.g. "lion tooth", "sword leaf") and "story" (how people picture it, e.g. "shy", "turns to sun") separately from "look".
- Use concrete sensory words people can see, hear, touch, smell, taste, or feel. Avoid vague adjectives like small, big, good, strong, common.
- Do NOT include proper nouns or Latin words.`
}

function buildSingleProfilePrompt(item: PilotItem, kindList: string[]): string {
  const sampleKinds = kindList.slice(0, 80).join(', ')
  return `Describe the concept "${item.term}"${item.group === 'plant_v4' ? ' (a plant)' : ''}.
Return ONLY a JSON object with this exact shape:
{
  "id": "${item.id}",
  "gloss": "one short plain sentence of what it is",
  "kind": "single plain concrete category noun (prefer one from: ${sampleKinds}, or another simple concrete noun if none fits)",
  "feeling": "one short plain word for what it makes a person feel, or empty string",
  "known": 0.0 to 1.0,
  "gendered": true ONLY if inherently male or female, else false,
  "traits": [
    { "facet": one of [${FACETS.join(', ')}], "value": "1 to 3 concrete plain English words", "salience": 1 to 5 }
  ]
}
Rules:
- Include 5 to 9 traits across multiple facets.
- Always check "likeness" and "story" separately from "look".
- Use concrete sensory words. Avoid vague adjectives like small, big, good, strong, common.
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

function normalizeParsedProfile(
  item: PilotItem,
  obj: RawProfileJson | null,
  engine: LlmEngine,
  vocab: ReturnType<typeof loadVocab>,
): Profile | null {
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

    p.traits.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))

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

async function main() {
  const domain = parseArg('--domain', 'pilot')
  const inputPath = parseArg('--input', path.join(PATHS.goldDir, 'pilot.csv'))
  const engine = (parseArg('--engine', 'agy') as LlmEngine) || 'agy'
  const defaultModel =
    engine === 'agy' ? 'gemini-4-carbon-low' : engine === 'ollama' ? 'qwen3.5:9b' : 'sonnet'
  const model = parseArg('--model', defaultModel)
  const batchSize = Math.max(1, Number(parseArg('--batch', '5')) || 5)
  const concurrency = Math.max(1, Number(parseArg('--concurrency', '4')) || 4)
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
  console.log(
    `Engine / model:    ${reweightOnly ? 'reweight-only' : `${engine} / ${model} (batch=${batchSize}, concurrency=${concurrency})`}`,
  )

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to generate profiles and compute contrast weights.`)
    return
  }

  let newlyAdded = 0
  let failed = 0
  let doneCount = 0

  if (!reweightOnly && missing.length > 0) {
    if (engine === 'seed') {
      for (const item of missing) {
        const profile = buildSeedProfile(item, vocab, askByWord)
        appendJsonl(rawProfilePath, profile)
        existingById.set(profile.id, profile)
        newlyAdded++
      }
      console.log(`  progress: ${newlyAdded}/${missing.length} (seed mode)`)
    } else {
      const batches: PilotItem[][] = []
      for (let i = 0; i < missing.length; i += batchSize) {
        batches.push(missing.slice(i, i + batchSize))
      }

      await runPool(batches, concurrency, async batch => {
        const resolved = new Map<string, Profile>()

        if (batch.length > 1) {
          try {
            const raw = await callLlmTextAsync({
              engine,
              model,
              system: PROFILE_SYSTEM,
              prompt: buildBatchProfilePrompt(batch, kinds),
              timeoutMs: 150_000,
            })
            const arr = extractJsonArray<RawProfileJson>(raw)
            if (arr) {
              const byId = new Map(batch.map(b => [b.id, b]))
              for (const entry of arr) {
                const target = entry.id ? byId.get(entry.id) : undefined
                if (!target) continue
                const prof = normalizeParsedProfile(target, entry, engine, vocab)
                if (prof) resolved.set(target.id, prof)
              }
            }
          } catch (err) {
            console.error(`  [batch retry] ${(err as Error).message.slice(0, 140)}`)
          }
        }

        // Single-item fallback for anything missed in the batch
        for (const item of batch) {
          if (resolved.has(item.id)) continue
          try {
            const raw = await callLlmTextAsync({
              engine,
              model,
              system: PROFILE_SYSTEM,
              prompt: buildSingleProfilePrompt(item, kinds),
              timeoutMs: 90_000,
            })
            const obj = extractJsonObject<RawProfileJson>(raw)
            const prof = normalizeParsedProfile(item, obj, engine, vocab)
            if (prof) resolved.set(item.id, prof)
          } catch (err) {
            console.error(`  [fail] ${item.id} (${item.term}): ${(err as Error).message.slice(0, 140)}`)
          }
        }

        for (const item of batch) {
          const prof = resolved.get(item.id)
          if (prof) {
            appendJsonl(rawProfilePath, prof)
            existingById.set(prof.id, prof)
            newlyAdded++
          } else {
            failed++
          }
          doneCount++
        }

        console.log(`  progress: ${doneCount}/${missing.length} (added ${newlyAdded}, failed ${failed})`)
      })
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

main().catch(err => {
  console.error(err)
  process.exit(1)
})
