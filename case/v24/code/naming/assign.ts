/**
 * Stage 4: Deterministic global assignment (shared pin locks + familiarity-first greedy
 * + swap-repair until convergence + Tune v24 surface spelling verification).
 *
 * Usage:
 *   tsx case/v24/code/naming/assign.ts --domain pilot --commit
 *   tsx case/v24/code/naming/assign.ts --domain pilot --ignore-pins --commit
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_WEIGHTS,
  hasFlag,
  loadBrysbaert,
  loadSharedPins,
  loadVocab,
  parseArg,
  readJsonl,
  runDirFor,
  writeCsv,
  type AssignedRecord,
  type Profile,
  type ScoreRecord,
  type ScoreWeights,
  type SharedPin,
} from './shared'

export interface SolveResult {
  assigned: AssignedRecord[]
  clashes: Array<{
    id: string
    term: string
    name: string
    tune_form: string
    avoids_id: string
    avoids_term: string
    avoids_name: string
  }>
  rounds: string[]
  totalWeightedScore: number
}

function buildTraitWeightMap(profile: Profile): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of profile.traits) {
    const w = t.weight ?? (t.salience / 5) * (t.distinct ?? 0.7)
    for (const b of t.bases ?? []) {
      const prev = map.get(b) ?? 0
      if (w > prev) map.set(b, w)
    }
  }
  return map
}

function profileOverlap(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0
  let num = 0
  let den = 0
  const keys = new Set([...a.keys(), ...b.keys()])
  for (const k of keys) {
    const av = a.get(k) ?? 0
    const bv = b.get(k) ?? 0
    num += Math.min(av, bv)
    den += Math.max(av, bv)
  }
  return den > 0 ? num / den : 0
}

function nameOverlap(a: string[], b: string[]): number {
  const sa = new Set(a)
  const sb = new Set(b)
  let inter = 0
  for (const x of sa) if (sb.has(x)) inter++
  const union = sa.size + sb.size - inter
  return union > 0 ? inter / union : 0
}

export function scoreCandidateDynamic(
  cand: ScoreRecord,
  profile: Profile,
  chosenById: Map<string, ScoreRecord>,
  traitMaps: Map<string, Map<string, number>>,
  weights: ScoreWeights,
  holdersByWord?: Map<string, Set<string>>,
): { total: number; reuse: number; misfit: number } {
  const myTraits = traitMaps.get(profile.id) ?? new Map<string, number>()
  const marks = cand.name.slice(0, -1)

  // Collect ONLY assigned items that share at least one word with cand.name (O(degree) instead of O(N))
  let neighborIds: Iterable<string>
  if (holdersByWord) {
    const set = new Set<string>()
    for (const w of cand.name) {
      const holders = holdersByWord.get(w)
      if (!holders) continue
      for (const oid of holders) {
        if (oid !== profile.id) set.add(oid)
      }
    }
    neighborIds = set
  } else {
    neighborIds = chosenById.keys()
  }

  // Dynamic reuse penalty (free family reuse when trait weight >= 0.5 and holders share the trait)
  let reuseSum = 0
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i]
    const myWeight = myTraits.get(m) ?? cand.trait_weights[i] ?? 0.35
    let unrelated = 0
    const markHolders = holdersByWord ? holdersByWord.get(m) : undefined
    const scanIds = markHolders ?? chosenById.keys()
    for (const otherId of scanIds) {
      if (otherId === profile.id) continue
      const otherCand = chosenById.get(otherId)
      if (!otherCand) continue
      const otherMarks = otherCand.name.slice(0, -1)
      if (!otherMarks.includes(m)) continue
      const otherTraits = traitMaps.get(otherId) ?? new Map<string, number>()
      const sharedRealTrait = myWeight >= 0.5 && (otherTraits.get(m) ?? 0) >= 0.45
      if (!sharedRealTrait) unrelated++
    }
    reuseSum += Math.min(1, unrelated * 0.22)
  }
  const reuse = marks.length > 0 ? reuseSum / marks.length : 0

  // Dynamic misfit: |name_overlap - profile_overlap| across assigned items sharing any word
  let misfitSum = 0
  let misfitCount = 0
  for (const otherId of neighborIds) {
    if (otherId === profile.id) continue
    const otherCand = chosenById.get(otherId)
    if (!otherCand) continue
    const nOv = nameOverlap(cand.name, otherCand.name)
    if (nOv === 0) continue
    const otherTraits = traitMaps.get(otherId) ?? new Map<string, number>()
    const pOv = profileOverlap(myTraits, otherTraits)
    misfitSum += Math.abs(nOv - pOv)
    misfitCount++
  }
  const misfit = misfitCount > 0 ? Math.min(1, misfitSum / misfitCount) : 0

  const total =
    weights.identify * cand.identify +
    weights.obvious * cand.obvious +
    weights.vivid * cand.vivid +
    weights.agree * cand.agree +
    (cand.kind_preferred ? weights.kindBonus : 0) -
    weights.length * cand.length -
    weights.reuse * reuse -
    weights.misfit * misfit

  return {
    total: Number(total.toFixed(4)),
    reuse: Number(reuse.toFixed(4)),
    misfit: Number(misfit.toFixed(4)),
  }
}

export function solveAssignment(
  profiles: Profile[],
  scoresById: Map<string, ScoreRecord[]>,
  sharedPins: Map<string, SharedPin>,
  weights: ScoreWeights,
  vocab: ReturnType<typeof loadVocab>,
  ignorePins = false,
): SolveResult {
  const brysbaert = loadBrysbaert()
  const profileById = new Map(profiles.map(p => [p.id, p]))
  const traitMaps = new Map(profiles.map(p => [p.id, buildTraitWeightMap(p)]))

  // Sort deterministically by familiarity descending (known, then SUBTLEX, then id)
  const ordered = [...profiles].sort((a, b) => {
    if (b.known !== a.known) return b.known - a.known
    const as = brysbaert.get(a.term.toLowerCase())?.subtlex ?? 0
    const bs = brysbaert.get(b.term.toLowerCase())?.subtlex ?? 0
    if (bs !== as) return bs - as
    return a.id.localeCompare(b.id)
  })

  const chosenById = new Map<string, ScoreRecord>()
  const keptById = new Map<string, ScoreRecord[]>()
  const usedNames = new Map<string, string>() // nameKey -> itemId
  const lockedIds = new Set<string>()
  const rounds: string[] = []
  const holdersByWord = new Map<string, Set<string>>()
  const indexItem = (id: string, words: string[]) => {
    for (const w of words) {
      let set = holdersByWord.get(w)
      if (!set) {
        set = new Set<string>()
        holdersByWord.set(w, set)
      }
      set.add(id)
    }
  }
  const unindexItem = (id: string, words: string[]) => {
    for (const w of words) holdersByWord.get(w)?.delete(id)
  }

  // Step 0: Lock shared hand-pinned compounds from deck/code/base/word/compound.csv
  if (!ignorePins) {
    for (const p of ordered) {
      const pin = sharedPins.get(p.term.toLowerCase())
      if (!pin) continue
      const key = pin.parts.join(' ')
      if (usedNames.has(key)) continue
      const rec: ScoreRecord = {
        id: p.id,
        term: p.term,
        name: pin.parts,
        pattern: 'pin',
        from: [`code_pin:${pin.category}`],
        identify: 1,
        obvious: 1,
        vivid: 0.85,
        agree: 1,
        kind_preferred: true,
        uses_filler: false,
        length: pin.parts.length >= 3 ? 1 : 0,
        base_score: 1,
        trait_weights: [1],
        llm_scored: false,
      }
      chosenById.set(p.id, rec)
      keptById.set(p.id, [rec])
      usedNames.set(key, p.id)
      indexItem(p.id, rec.name)
      lockedIds.add(p.id)
    }
  }
  rounds.push(`Lock pass: ${lockedIds.size} shared pins locked from deck/code/base/word/compound.csv`)

  // Pass 1: Greedy familiarity-first assignment
  let greedyAssigned = 0
  for (const p of ordered) {
    if (lockedIds.has(p.id)) continue
    const list = scoresById.get(p.id) ?? []
    if (list.length === 0) continue

    const ranked = list
      .map(c => ({
        c,
        dyn: scoreCandidateDynamic(c, p, chosenById, traitMaps, weights, holdersByWord),
      }))
      .sort((a, b) => b.dyn.total - a.dyn.total || a.c.name.join(' ').localeCompare(b.c.name.join(' ')))

    keptById.set(
      p.id,
      ranked.slice(0, 10).map(r => r.c),
    )

    const pick = ranked.find(r => !usedNames.has(r.c.name.join(' ')))
    if (pick) {
      chosenById.set(p.id, pick.c)
      usedNames.set(pick.c.name.join(' '), p.id)
      indexItem(p.id, pick.c.name)
      greedyAssigned++
    }
  }
  rounds.push(`Pass 1 (greedy): ${greedyAssigned} assigned, ${ordered.length - chosenById.size} unassigned`)

  // Pass 2: Repair rounds optimizing the EXACT global objective over all affected neighbors
  // (strict monotonic ascent guarantees convergence to 0 swaps with zero 2-cycles).
  const familiarityWeight = (id: string) => Math.max(0.25, profileById.get(id)?.known ?? 0.5)

  const subsetScore = (ids: Set<string>) => {
    let sum = 0
    for (const id of ids) {
      const p = profileById.get(id)
      const c = chosenById.get(id)
      if (!p || !c) continue
      sum +=
        familiarityWeight(id) *
        scoreCandidateDynamic(c, p, chosenById, traitMaps, weights, holdersByWord).total
    }
    return sum
  }

  for (let round = 1; round <= 20; round++) {
    let swaps = 0
    // Build contention map: items whose top-5 kept candidates share a name or mark
    const contendersByToken = new Map<string, string[]>()
    for (const p of ordered) {
      if (lockedIds.has(p.id) || !chosenById.has(p.id)) continue
      const kept = keptById.get(p.id) ?? []
      const tokens = new Set<string>()
      for (const c of kept.slice(0, 5)) {
        tokens.add(`N:${c.name.join(' ')}`)
        for (const m of c.name.slice(0, -1)) tokens.add(`M:${m}`)
      }
      for (const t of tokens) {
        const arr = contendersByToken.get(t) ?? []
        arr.push(p.id)
        contendersByToken.set(t, arr)
      }
    }

    const triedPairs = new Set<string>()
    for (const ids of contendersByToken.values()) {
      if (ids.length < 2) continue
      const slice = ids.slice(0, 12)
      for (let i = 0; i < slice.length; i++) {
        for (let j = i + 1; j < slice.length; j++) {
          const idA = slice[i]
          const idB = slice[j]
          const pairKey = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`
          if (triedPairs.has(pairKey)) continue
          triedPairs.add(pairKey)

          const origA = chosenById.get(idA)!
          const origB = chosenById.get(idB)!
          const origKeyA = origA.name.join(' ')
          const origKeyB = origB.name.join(' ')

          let bestGain = 1e-4
          let bestA = origA
          let bestB = origB

          const keptA = (keptById.get(idA) ?? [origA]).slice(0, 5)
          const keptB = (keptById.get(idB) ?? [origB]).slice(0, 5)

          for (const candA of keptA) {
            const keyA = candA.name.join(' ')
            const ownerA = usedNames.get(keyA)
            if (ownerA && ownerA !== idA && ownerA !== idB) continue

            for (const candB of keptB) {
              const keyB = candB.name.join(' ')
              if (keyA === keyB) continue
              const ownerB = usedNames.get(keyB)
              if (ownerB && ownerB !== idA && ownerB !== idB) continue
              if (keyA === origKeyA && keyB === origKeyB) continue

              // Collect EVERY item whose dynamic score can change from this swap
              const affected = new Set<string>([idA, idB])
              for (const w of [...origA.name, ...origB.name, ...candA.name, ...candB.name]) {
                for (const other of holdersByWord.get(w) ?? []) affected.add(other)
              }

              const before = subsetScore(affected)
              unindexItem(idA, origA.name)
              unindexItem(idB, origB.name)
              chosenById.set(idA, candA)
              chosenById.set(idB, candB)
              indexItem(idA, candA.name)
              indexItem(idB, candB.name)
              const after = subsetScore(affected)
              unindexItem(idA, candA.name)
              unindexItem(idB, candB.name)
              chosenById.set(idA, origA)
              chosenById.set(idB, origB)
              indexItem(idA, origA.name)
              indexItem(idB, origB.name)

              const gain = after - before
              if (gain > bestGain) {
                bestGain = gain
                bestA = candA
                bestB = candB
              }
            }
          }

          if (bestA !== origA || bestB !== origB) {
            unindexItem(idA, origA.name)
            unindexItem(idB, origB.name)
            usedNames.delete(origKeyA)
            usedNames.delete(origKeyB)

            chosenById.set(idA, bestA)
            chosenById.set(idB, bestB)
            usedNames.set(bestA.name.join(' '), idA)
            usedNames.set(bestB.name.join(' '), idB)
            indexItem(idA, bestA.name)
            indexItem(idB, bestB.name)
            swaps++
          }
        }
      }
    }

    rounds.push(`Pass 2 round ${round}: ${swaps} swap(s)`)
    if (swaps === 0) break
  }

  // Final metrics, Tune v24 surface verification, and 3-word clash report
  const assigned: AssignedRecord[] = []
  const clashes: SolveResult['clashes'] = []
  let totalWeightedScore = 0

  for (const p of ordered) {
    const c = chosenById.get(p.id)
    if (!c) continue
    const dyn = scoreCandidateDynamic(c, p, chosenById, traitMaps, weights, holdersByWord)
    const tune = vocab.spellTune(c.name)
    totalWeightedScore += familiarityWeight(p.id) * dyn.total

    assigned.push({
      id: p.id,
      term: p.term,
      name: c.name,
      tune_form: tune.form,
      tune_unambiguous: tune.unambiguous,
      score: dyn.total,
      identify: c.identify,
      obvious: c.obvious,
      vivid: c.vivid,
      agree: c.agree,
      length: c.length,
      reuse: dyn.reuse,
      misfit: dyn.misfit,
      pattern: c.pattern,
      from: c.from,
      locked_pin: lockedIds.has(p.id),
      uses_filler: c.uses_filler,
    })

    if (c.name.length >= 3) {
      // Find the highest-scoring 2-word candidate blocked by another item (or closest sibling)
      const kept = keptById.get(p.id) ?? []
      let avoidsId = ''
      let avoidsTerm = ''
      let avoidsName = ''
      for (const alt of kept) {
        if (alt.name.length === 2) {
          const holder = usedNames.get(alt.name.join(' '))
          if (holder && holder !== p.id) {
            avoidsId = holder
            avoidsTerm = profileById.get(holder)?.term ?? holder
            avoidsName = alt.name.join(' ')
            break
          }
        }
      }
      clashes.push({
        id: p.id,
        term: p.term,
        name: c.name.join(' '),
        tune_form: tune.form,
        avoids_id: avoidsId,
        avoids_term: avoidsTerm,
        avoids_name: avoidsName,
      })
    }
  }

  return {
    assigned,
    clashes,
    rounds,
    totalWeightedScore: Number(totalWeightedScore.toFixed(4)),
  }
}

function buildWantTable(
  demandRaw: Array<{ id: string; term: string; value: string; weight: number }>,
) {
  const byTrait = new Map<string, { terms: Set<string>; gain: number }>()
  for (const row of demandRaw) {
    const key = row.value.toLowerCase().trim()
    if (!key) continue
    const cur = byTrait.get(key) ?? { terms: new Set<string>(), gain: 0 }
    cur.terms.add(row.term)
    cur.gain += row.weight
    byTrait.set(key, cur)
  }

  return [...byTrait.entries()]
    .map(([trait, info]) => ({
      trait,
      count: String(info.terms.size),
      wanted_by: [...info.terms].slice(0, 8).join('; '),
      score_gain: info.gain.toFixed(2),
    }))
    .sort((a, b) => Number(b.score_gain) - Number(a.score_gain))
}

function main() {
  const domain = parseArg('--domain', 'pilot')
  const ignorePins = hasFlag('--ignore-pins')
  const commit = hasFlag('--commit')

  const vocab = loadVocab()
  const sharedPins = loadSharedPins(vocab)
  const outDir = runDirFor(domain)
  const profiles = readJsonl<Profile>(path.join(outDir, 'profile-weighted.jsonl'))
  const scores = readJsonl<ScoreRecord>(path.join(outDir, 'score.jsonl'))
  const demandRaw = readJsonl<{ id: string; term: string; value: string; weight: number }>(
    path.join(outDir, 'demand-raw.jsonl'),
  )

  const scoresById = new Map<string, ScoreRecord[]>()
  for (const s of scores) {
    const arr = scoresById.get(s.id) ?? []
    arr.push(s)
    scoresById.set(s.id, arr)
  }

  const res = solveAssignment(profiles, scoresById, sharedPins, DEFAULT_WEIGHTS, vocab, ignorePins)
  const wantRows = buildWantTable(demandRaw)

  const ambigCount = res.assigned.filter(a => !a.tune_unambiguous).length
  const threeWordCount = res.assigned.filter(a => a.name.length >= 3).length
  const fillerCount = res.assigned.filter(a => a.uses_filler).length

  console.log(`=== Stage 4: Assign (${domain}) ===`)
  for (const line of res.rounds) console.log(`  ${line}`)
  console.log(`Assigned total:        ${res.assigned.length}/${profiles.length}`)
  console.log(`Weighted total score:  ${res.totalWeightedScore}`)
  console.log(`3-word share:          ${threeWordCount}/${res.assigned.length} (${((100 * threeWordCount) / Math.max(1, res.assigned.length)).toFixed(1)}%)`)
  console.log(`Filler share:          ${fillerCount}/${res.assigned.length} (${((100 * fillerCount) / Math.max(1, res.assigned.length)).toFixed(1)}%)`)
  console.log(`Tune v24 unambiguous:  ${res.assigned.length - ambigCount}/${res.assigned.length} (${ambigCount} ambiguous)`)
  console.log(`Missing-base demands:  ${wantRows.length} unique traits`)

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to write name.csv, want.csv, clash.csv, and assign-log.txt.`)
    return
  }

  writeCsv(
    path.join(outDir, 'name.csv'),
    [
      'id',
      'term',
      'name',
      'tune_form',
      'tune_unambiguous',
      'score',
      'identify',
      'obvious',
      'vivid',
      'agree',
      'length',
      'reuse',
      'misfit',
      'pattern',
      'from',
      'locked_pin',
      'uses_filler',
    ],
    res.assigned.map(a => ({
      id: a.id,
      term: a.term,
      name: a.name.join(' '),
      tune_form: a.tune_form,
      tune_unambiguous: a.tune_unambiguous ? 'yes' : 'no',
      score: a.score.toFixed(4),
      identify: a.identify.toFixed(4),
      obvious: a.obvious.toFixed(4),
      vivid: a.vivid.toFixed(4),
      agree: a.agree.toFixed(4),
      length: String(a.length),
      reuse: a.reuse.toFixed(4),
      misfit: a.misfit.toFixed(4),
      pattern: a.pattern,
      from: a.from.join('; '),
      locked_pin: a.locked_pin ? 'yes' : 'no',
      uses_filler: a.uses_filler ? 'yes' : 'no',
    })),
  )

  writeCsv(path.join(outDir, 'want.csv'), ['trait', 'count', 'wanted_by', 'score_gain'], wantRows)
  writeCsv(
    path.join(outDir, 'clash.csv'),
    ['id', 'term', 'name', 'tune_form', 'avoids_id', 'avoids_term', 'avoids_name'],
    res.clashes,
  )
  fs.writeFileSync(path.join(outDir, 'assign-log.txt'), `${res.rounds.join('\n')}\n`, 'utf8')

  console.log(`\nWrote:`)
  console.log(`  ${path.join(outDir, 'name.csv')}`)
  console.log(`  ${path.join(outDir, 'want.csv')}`)
  console.log(`  ${path.join(outDir, 'clash.csv')}`)
  console.log(`  ${path.join(outDir, 'assign-log.txt')}`)
}

if (process.argv[1]?.endsWith('assign.ts')) {
  main()
}
