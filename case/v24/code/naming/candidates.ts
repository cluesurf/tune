/**
 * Stage 2: Deterministic candidate generator from weighted profiles and witnesses.
 *
 * Enforces:
 * - Every word is one of the 3,700 seated Tune v24 bases (form.csv)
 * - Kind is placed last; ~200 preferred concrete heads in kind.csv get preference,
 *   while genuine concrete base heads remain allowed as soft fallback
 * - Option A hybrid species rule by default (iconic species known >= 0.7 can carry
 *   standalone 2-word impactful names; lesser siblings use mark + genus). Pass
 *   --strict-genus to force mark + genus for all species.
 * - Strict Chinese holdout: held-out rows in gold/chinese.csv NEVER see their own
 *   Chinese literal parts as witnesses (unless --no-holdout is explicitly passed).
 * - Banned fillers only allowed when distinct >= 0.85 (sole separator from siblings).
 * - Gender-free agent rule: `person`, never `man`, unless item is inherently gendered.
 *
 * Usage:
 *   tsx case/v24/code/naming/candidates.ts --domain pilot --commit
 */

import path from 'node:path'
import {
  BANNED_FILLERS,
  GENDERED_AGENTS,
  PATHS,
  hasFlag,
  loadAskHard,
  loadChineseCompounds,
  loadKinds,
  loadSharedPins,
  loadVocab,
  mapTextToBases,
  parseArg,
  readCsv,
  readJsonl,
  runDirFor,
  writeJsonl,
  type Candidate,
  type Facet,
  type PatternKind,
  type Profile,
} from './shared'

interface WitnessPartSet {
  family: string
  source: string
  parts: string[]
}

const FACET_TO_PATTERN: Record<Facet, PatternKind> = {
  place: 'place',
  time: 'place',
  look: 'look',
  size: 'look',
  touch: 'look',
  sound: 'look',
  smell: 'look',
  taste: 'look',
  shape: 'part',
  part: 'part',
  likeness: 'likeness',
  behavior: 'behavior',
  use: 'use',
  effect: 'effect',
  story: 'story',
}

function loadHoldoutTerms(): Set<string> {
  const rows = readCsv<{ english: string; chinese: string }>(path.join(PATHS.goldDir, 'chinese.csv'))
  const set = new Set<string>()
  for (const r of rows) {
    if (r.english) set.add(r.english.trim().toLowerCase())
    if (r.chinese) set.add(r.chinese.trim())
  }
  return set
}

function buildWitnessIndex(
  vocab: ReturnType<typeof loadVocab>,
  holdoutTerms: Set<string>,
  enforceHoldout: boolean,
): Map<string, WitnessPartSet[]> {
  const index = new Map<string, WitnessPartSet[]>()
  const push = (key: string, entry: WitnessPartSet) => {
    const k = key.toLowerCase().trim()
    if (!k) return
    const list = index.get(k) ?? []
    list.push(entry)
    index.set(k, list)
  }

  // 1. Chinese witnesses (excluding held-out gold rows when enforceHoldout is true!)
  for (const row of loadChineseCompounds()) {
    const english = row.english
      .split(/[;/,]/)[0]
      .replace(/\([^)]*\)/g, '')
      .replace(/^to\s+/i, '')
      .trim()
      .toLowerCase()
    if (!english) continue
    if (enforceHoldout && (holdoutTerms.has(english) || holdoutTerms.has(row.chinese.trim()))) {
      continue
    }
    const segs = row.literal
      .split('+')
      .map(s => s.trim())
      .filter(Boolean)
    if (segs.length < 2 || segs.length > 3) continue
    const parts: string[] = []
    for (const seg of segs) {
      const { bases } = mapTextToBases(seg, vocab, false)
      if (bases.length > 0) parts.push(bases[0])
    }
    if (parts.length >= 2 && parts.length <= 3) {
      push(english, {
        family: 'sino_tibetan',
        source: `zh:${row.chinese}`,
        parts,
      })
    }
  }

  // 2. Hand-distilled ask-hard witnesses
  for (const row of loadAskHard()) {
    const segs = row.name
      .split('+')
      .map(s => s.trim())
      .filter(Boolean)
    const parts: string[] = []
    for (const seg of segs) {
      const { bases } = mapTextToBases(seg, vocab, false)
      if (bases.length > 0) parts.push(bases[0])
    }
    if (parts.length >= 2 && parts.length <= 3) {
      push(row.word, {
        family: 'hand_distilled',
        source: `ask:${row.word}`,
        parts,
      })
    }
  }

  // 3. Shared Code compounds (Indo-European / English curated compounds)
  for (const [key, pin] of loadSharedPins(vocab)) {
    push(key, {
      family: 'indo_european',
      source: `code:${pin.category}`,
      parts: pin.parts,
    })
  }

  return index
}

function isLegalName(parts: string[], vocab: ReturnType<typeof loadVocab>, gendered: boolean): boolean {
  if (parts.length < 2 || parts.length > 3) return false
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (!vocab.byConcept.has(p)) return false
    if (!gendered && GENDERED_AGENTS.has(p)) return false
    if (i > 0 && parts[i] === parts[i - 1]) return false
  }
  if (new Set(parts).size < 2) return false
  return true
}

function generateForProfile(
  profile: Profile,
  vocab: ReturnType<typeof loadVocab>,
  kinds: ReturnType<typeof loadKinds>,
  witnesses: WitnessPartSet[],
  strictGenus: boolean,
): { candidates: Candidate[]; demand: Array<{ id: string; term: string; value: string; weight: number }> } {
  const byKey = new Map<string, Candidate>()

  const primaryKind = vocab.byConcept.has(profile.kind_base) ? profile.kind_base : 'thing'
  const candidateKinds: string[] = [primaryKind]

  // If primary kind is a plant subtype, also consider clean plant-family heads from kind.csv
  if (profile.group === 'plant_v4') {
    for (const k of ['flower', 'grass', 'herb', 'leaf', 'root', 'grain', 'seed', 'vine', 'tree', 'plant']) {
      if (vocab.byConcept.has(k) && !candidateKinds.includes(k)) {
        // Only add alternate kind if mentioned in gloss/traits or as clean fallback
        const mentioned =
          profile.gloss.toLowerCase().includes(k) ||
          profile.traits.some(t => (t.bases ?? []).includes(k))
        if (mentioned) candidateKinds.push(k)
      }
    }
  }

  // Map witness marks by language family for agree tracking
  const familiesByMark = new Map<string, Set<string>>()
  const allWitnessFamilies = new Set<string>()
  for (const w of witnesses) {
    allWitnessFamilies.add(w.family)
    for (const part of w.parts) {
      const set = familiesByMark.get(part) ?? new Set<string>()
      set.add(w.family)
      familiesByMark.set(part, set)
    }
  }

  const addCandidate = (
    parts: string[],
    pattern: PatternKind,
    from: string[],
    traitWeights: number[],
    allowFiller: boolean,
  ) => {
    if (!isLegalName(parts, vocab, profile.gendered)) return
    const marks = parts.slice(0, -1)
    const usesFiller = marks.some(m => BANNED_FILLERS.has(m))
    if (usesFiller && !allowFiller) return

    const head = parts[parts.length - 1]
    const kindPreferred = kinds.has(head) || pattern === 'likeness'
    const key = parts.join(' ')

    const witnessFamilies = new Set<string>()
    for (const m of marks) {
      for (const fam of familiesByMark.get(m) ?? []) witnessFamilies.add(fam)
    }

    const existing = byKey.get(key)
    if (existing) {
      for (const f of from) if (!existing.from.includes(f)) existing.from.push(f)
      for (const fam of witnessFamilies) {
        if (!existing.witness_families.includes(fam)) existing.witness_families.push(fam)
      }
      if (traitWeights.length > 0 && (existing.trait_weights[0] ?? 0) < (traitWeights[0] ?? 0)) {
        existing.trait_weights = traitWeights
      }
      return
    }

    byKey.set(key, {
      id: profile.id,
      term: profile.term,
      name: parts,
      pattern,
      from: [...new Set(from)],
      kind_preferred: kindPreferred,
      uses_filler: usesFiller,
      trait_weights: traitWeights,
      witness_families: [...witnessFamilies],
    })
  }

  // Collect usable traits with mapped bases
  const scoredTraits = profile.traits
    .filter(t => (t.bases ?? []).length > 0)
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0))

  // Option A hybrid species rule:
  // If genus is set and (strictGenus || known < 0.7), generate mark + genus first
  const genusParts = profile.genus
    ? mapTextToBases(profile.genus, vocab, profile.gendered).bases
    : []
  const preferGenus = genusParts.length > 0 && (strictGenus || profile.known < 0.7)

  if (genusParts.length > 0) {
    for (const t of scoredTraits.slice(0, 8)) {
      const w = t.weight ?? 0.5
      const allowFiller = (t.distinct ?? 0) >= 0.85
      for (const b of (t.bases ?? []).slice(0, 2)) {
        if (genusParts.includes(b)) continue
        const seq = [b, ...genusParts].slice(0, 3)
        addCandidate(seq, 'genus', [`trait:${t.facet}:${t.value}`, `genus:${profile.genus}`], [w], allowFiller)
      }
    }
  }

  // Unless strictGenus is active for a genus-bearing species, emit full 2-word and 3-word trait candidates
  if (!(strictGenus && genusParts.length > 0)) {
    // 1. Two-word: mark + kind, and standalone 2-word likeness (kind-drop)
    for (const t of scoredTraits.slice(0, 12)) {
      const bases = t.bases ?? []
      const w = t.weight ?? 0.5
      const allowFiller = (t.distinct ?? 0) >= 0.85
      const pattern = FACET_TO_PATTERN[t.facet] ?? 'look'

      // Standalone 2-word likeness (e.g. lion tooth, cat tail) or 3-word likeness + kind
      // Require a noun/kind head on standalone 2-word likenesses so adjectives never land in the head slot.
      if ((t.facet === 'likeness' || t.facet === 'story' || t.facet === 'behavior') && bases.length >= 2) {
        const pairs: Array<[string, string]> = [[bases[0], bases[1]]]
        if (bases.length >= 3) pairs.push([bases[1], bases[2]])
        for (const [b0, b1] of pairs) {
          const headMeta = vocab.byConcept.get(b1)
          const validHead =
            kinds.has(b1) ||
            (headMeta != null && headMeta.role !== 'adjective' && headMeta.role !== 'verb')
          if (validHead) {
            addCandidate([b0, b1], pattern, [`trait:${t.facet}:${t.value}`], [w, w], allowFiller)
          }
          for (const kind of candidateKinds.slice(0, 2)) {
            if (b0 !== kind && b1 !== kind) {
              addCandidate([b0, b1, kind], pattern, [`trait:${t.facet}:${t.value}`], [w, w], allowFiller)
            }
          }
        }
      }

      for (const b of bases.slice(0, 2)) {
        for (const kind of candidateKinds.slice(0, 3)) {
          if (b === kind) continue
          addCandidate([b, kind], pattern, [`trait:${t.facet}:${t.value}`], [w], allowFiller)
        }
      }
    }

    // 2. Three-word: top two distinct traits + kind (never filler + filler)
    const topDistinct = scoredTraits.filter(t => (t.weight ?? 0) >= 0.35).slice(0, 6)
    for (let i = 0; i < topDistinct.length; i++) {
      for (let j = i + 1; j < topDistinct.length; j++) {
        const a = topDistinct[i]
        const b = topDistinct[j]
        if (a.facet === b.facet) continue
        const baseA = a.bases?.[0]
        const baseB = b.bases?.[0]
        if (!baseA || !baseB || baseA === baseB) continue
        if (BANNED_FILLERS.has(baseA) || BANNED_FILLERS.has(baseB)) continue
        const kind = candidateKinds[0]
        if (baseA === kind || baseB === kind) continue
        addCandidate(
          [baseA, baseB, kind],
          FACET_TO_PATTERN[a.facet] ?? 'look',
          [`trait:${a.facet}:${a.value}`, `trait:${b.facet}:${b.value}`],
          [a.weight ?? 0.5, b.weight ?? 0.5],
          false,
        )
      }
    }

    // 3. Feeling + heart/state for affective concepts
    if (profile.feeling) {
      const feelBases = mapTextToBases(profile.feeling, vocab, profile.gendered).bases
      for (const fb of feelBases.slice(0, 1)) {
        for (const kind of [candidateKinds[0], 'heart']) {
          if (vocab.byConcept.has(kind) && fb !== kind) {
            addCandidate([fb, kind], 'story', [`feeling:${profile.feeling}`], [0.6], false)
          }
        }
      }
    }
  }

  // 4. Witness candidates (non-held-out)
  for (const w of witnesses) {
    addCandidate(w.parts, 'witness', [w.source], [0.7], true)
    // Also combine witness mark with our primary kind
    if (w.parts.length >= 2 && w.parts[0] !== primaryKind) {
      addCandidate([w.parts[0], primaryKind], 'witness', [w.source], [0.65], false)
    }
  }

  // 5. English literal words of the term itself (non-proper, e.g. "sunflower" -> sun flower, "cattail" -> cat tail)
  const termMapped = mapTextToBases(profile.term, vocab, profile.gendered).bases
  if (termMapped.length >= 2 && termMapped.length <= 3) {
    addCandidate(termMapped, 'story', [`term:${profile.term}`], [0.75], false)
  } else if (termMapped.length === 1 && termMapped[0] !== primaryKind) {
    addCandidate([termMapped[0], primaryKind], 'story', [`term:${profile.term}`], [0.65], false)
  }

  // Fallback if an item ended up with zero candidates (ensure every item has at least 1 valid candidate)
  if (byKey.size === 0) {
    for (const t of scoredTraits) {
      const b = t.bases?.[0]
      if (b && b !== primaryKind) {
        addCandidate([b, primaryKind], 'look', [`fallback:${t.value}`], [t.weight ?? 0.3], true)
        break
      }
    }
  }

  // Cap at 120 best-prioritized candidates per item
  let candidates = [...byKey.values()]
  candidates.sort((a, b) => {
    // Prefer genus candidates if preferGenus is true
    if (preferGenus && (a.pattern === 'genus') !== (b.pattern === 'genus')) {
      return a.pattern === 'genus' ? -1 : 1
    }
    const aScore =
      (a.trait_weights[0] ?? 0.4) +
      (a.kind_preferred ? 0.1 : 0) +
      (a.name.length === 2 ? 0.15 : 0) +
      a.witness_families.length * 0.15 -
      (a.uses_filler ? 0.25 : 0)
    const bScore =
      (b.trait_weights[0] ?? 0.4) +
      (b.kind_preferred ? 0.1 : 0) +
      (b.name.length === 2 ? 0.15 : 0) +
      b.witness_families.length * 0.15 -
      (b.uses_filler ? 0.25 : 0)
    return bScore - aScore
  })
  candidates = candidates.slice(0, 120)

  const demand = (profile.unmapped_traits ?? [])
    .filter(u => u.weight >= 0.4)
    .map(u => ({
      id: profile.id,
      term: profile.term,
      value: u.value,
      weight: u.weight,
    }))

  return { candidates, demand }
}

function main() {
  const domain = parseArg('--domain', 'pilot')
  const strictGenus = hasFlag('--strict-genus')
  const enforceHoldout = !hasFlag('--no-holdout')
  const commit = hasFlag('--commit')

  const vocab = loadVocab()
  const kinds = loadKinds()
  const holdoutTerms = loadHoldoutTerms()
  const witnessIndex = buildWitnessIndex(vocab, holdoutTerms, enforceHoldout)

  const outDir = runDirFor(domain)
  const weightedPath = path.join(outDir, 'profile-weighted.jsonl')
  const candPath = path.join(outDir, 'candidate.jsonl')
  const demandPath = path.join(outDir, 'demand-raw.jsonl')

  const profiles = readJsonl<Profile>(weightedPath)
  const allCandidates: Candidate[] = []
  const allDemand: Array<{ id: string; term: string; value: string; weight: number }> = []
  let zeroCount = 0

  for (const p of profiles) {
    const witnesses = witnessIndex.get(p.term.toLowerCase()) ?? []
    const { candidates, demand } = generateForProfile(p, vocab, kinds, witnesses, strictGenus)
    if (candidates.length === 0) zeroCount++
    allCandidates.push(...candidates)
    allDemand.push(...demand)
  }

  const avg = profiles.length > 0 ? (allCandidates.length / profiles.length).toFixed(1) : '0.0'

  console.log(`=== Stage 2: Candidates (${domain}) ===`)
  console.log(`Profiles loaded:       ${profiles.length}`)
  console.log(`Preferred kind heads:  ${kinds.size}`)
  console.log(`Species mode:          ${strictGenus ? 'Option B (--strict-genus)' : 'Option A (hybrid iconic 2-word + mark+genus)'}`)
  console.log(`Chinese holdout guard: ${enforceHoldout ? `ON (${holdoutTerms.size} held-out keys excluded)` : 'OFF'}`)
  console.log(`Total candidates:      ${allCandidates.length} (avg ${avg}/item, ${zeroCount} items with 0)`)
  console.log(`Unmapped trait demand: ${allDemand.length} records`)

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to write candidate.jsonl and demand-raw.jsonl.`)
    return
  }

  writeJsonl(candPath, allCandidates)
  writeJsonl(demandPath, allDemand)
  console.log(`\nWrote:`)
  console.log(`  ${candPath}`)
  console.log(`  ${demandPath}`)
}

main()
