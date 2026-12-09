/**
 * Stage 3: Score every candidate on vivid, agree, length, and blind M3 guess tests
 * (identify lineup + obvious cold guess), caching LLM judgments append-only.
 *
 * Usage:
 *   tsx case/v24/code/naming/score.ts --domain pilot --engine claude --model sonnet --top 8 --commit
 *   tsx case/v24/code/naming/score.ts --domain pilot --engine ollama --model qwen3.5:9b --top 8 --commit
 *   tsx case/v24/code/naming/score.ts --domain smoke --skip-llm --commit
 */

import path from 'node:path'
import {
  DEFAULT_WEIGHTS,
  appendJsonl,
  callLlmText,
  extractJsonObject,
  fnv1a,
  hasFlag,
  loadBrysbaert,
  parseArg,
  readJsonl,
  runDirFor,
  vividnessOfBase,
  writeJsonl,
  type Candidate,
  type Profile,
  type ScoreRecord,
} from './shared'

interface GuessCacheEntry {
  key: string
  mode: 'identify' | 'obvious'
  id: string
  name: string
  score: number
  detail: string
}

function deterministicPrior(c: Candidate, vivid: number, agree: number): number {
  const tw = c.trait_weights.length > 0
    ? c.trait_weights.reduce((s, x) => s + x, 0) / c.trait_weights.length
    : 0.45
  const lenPen = c.name.length === 3 ? DEFAULT_WEIGHTS.length : 0
  const kindBonus = c.kind_preferred ? DEFAULT_WEIGHTS.kindBonus : 0
  const fillerPen = c.uses_filler ? 0.25 : 0
  return Number((tw * 0.45 + vivid * 0.25 + agree * 0.25 + kindBonus - lenPen - fillerPen).toFixed(4))
}

function shuffleDeterministic<T>(arr: T[], seed: string): T[] {
  const copy = [...arr]
  let h = fnv1a(seed)
  for (let i = copy.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    const j = h % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function buildLineup(profile: Profile, allProfiles: Profile[]): string[] {
  const sameGroup = allProfiles.filter(p => p.id !== profile.id && p.group === profile.group)
  const sameKind = allProfiles.filter(p => p.id !== profile.id && p.kind_base === profile.kind_base)
  const pool = sameGroup.length >= 5 ? sameGroup : sameKind.length >= 5 ? sameKind : allProfiles.filter(p => p.id !== profile.id)
  const distractors = shuffleDeterministic(pool, `${profile.id}|lineup`)
    .slice(0, 14)
    .map(p => p.term)
  return [profile.term, ...distractors]
}

function runIdentifyBlind(
  engine: 'claude' | 'ollama',
  model: string,
  candidateWords: string,
  targetTerm: string,
  lineup: string[],
  runs = 3,
): { score: number; detail: string } {
  let hits = 0
  const picks: string[] = []
  const targetNorm = targetTerm.toLowerCase().trim()

  for (let r = 0; r < runs; r++) {
    const shuffled = shuffleDeterministic(lineup, `${candidateWords}|${targetTerm}|run${r}`)
    const prompt = `A constructed language uses the compound name "${candidateWords}".
Which ONE item from this list does "${candidateWords}" name?
List: ${shuffled.join(', ')}

Reply with ONLY a JSON object: {"pick": "exact item from list"}`
    try {
      const raw = callLlmText({
        engine,
        model,
        system: 'You are a blind guesser testing whether a compound name clearly identifies an item from a lineup. Output JSON only.',
        prompt,
        timeoutMs: 45_000,
      })
      const parsed = extractJsonObject<{ pick?: string }>(raw)
      const pick = String(parsed?.pick ?? '').toLowerCase().trim()
      picks.push(pick)
      if (pick === targetNorm || pick.includes(targetNorm) || targetNorm.includes(pick)) {
        if (pick.length >= 2) hits++
      }
    } catch {
      picks.push('ERR')
    }
  }

  return {
    score: Number((hits / runs).toFixed(4)),
    detail: picks.join('|'),
  }
}

function runObviousBlind(
  engine: 'claude' | 'ollama',
  model: string,
  candidateWords: string,
  targetTerm: string,
  siblingTerms: Set<string>,
): { score: number; detail: string } {
  const prompt = `A constructed language uses the compound name "${candidateWords}" for a single everyday thing or concept.
Without any other hint, what are your top 3 guesses for what "${candidateWords}" means in plain English?

Reply with ONLY a JSON object: {"guesses": ["best guess", "second guess", "third guess"]}`
  try {
    const raw = callLlmText({
      engine,
      model,
      system: 'You are a blind cold guesser testing whether a compound name is immediately obvious. Output JSON only.',
      prompt,
      timeoutMs: 45_000,
    })
    const parsed = extractJsonObject<{ guesses?: string[] }>(raw)
    const guesses = (parsed?.guesses ?? []).slice(0, 3).map(g => String(g).toLowerCase().trim())
    const targetNorm = targetTerm.toLowerCase().trim()
    const matchesTarget = (g: string) =>
      g === targetNorm || g.replace(/\s+/g, '') === targetNorm.replace(/\s+/g, '')

    let score = 0
    if (guesses[0] && matchesTarget(guesses[0])) score = 1.0
    else if (guesses.slice(1, 3).some(matchesTarget)) score = 0.6
    else if (guesses.some(g => siblingTerms.has(g))) score = 0.3

    return { score, detail: guesses.join(' / ') }
  } catch {
    return { score: 0, detail: 'ERR' }
  }
}

function main() {
  const domain = parseArg('--domain', 'pilot')
  const engine = parseArg('--engine', 'claude') as 'claude' | 'ollama'
  const model = parseArg('--model', engine === 'ollama' ? 'qwen3.5:9b' : 'sonnet')
  const topK = Number(parseArg('--top', '8')) || 8
  const skipLlm = hasFlag('--skip-llm')
  const commit = hasFlag('--commit')

  const brysbaert = loadBrysbaert()
  const outDir = runDirFor(domain)
  const profiles = readJsonl<Profile>(path.join(outDir, 'profile-weighted.jsonl'))
  const candidates = readJsonl<Candidate>(path.join(outDir, 'candidate.jsonl'))
  const cachePath = path.join(outDir, 'guess-cache.jsonl')
  const scorePath = path.join(outDir, 'score.jsonl')

  const profileById = new Map(profiles.map(p => [p.id, p]))
  const candsById = new Map<string, Candidate[]>()
  for (const c of candidates) {
    const list = candsById.get(c.id) ?? []
    list.push(c)
    candsById.set(c.id, list)
  }

  const cacheEntries = readJsonl<GuessCacheEntry>(cachePath)
  const cacheByKey = new Map(cacheEntries.map(e => [e.key, e]))

  // Count how many witness families exist per item overall
  const totalFamiliesById = new Map<string, Set<string>>()
  for (const c of candidates) {
    const set = totalFamiliesById.get(c.id) ?? new Set<string>()
    for (const fam of c.witness_families) set.add(fam)
    totalFamiliesById.set(c.id, set)
  }

  let llmCallsNeeded = 0
  for (const [id, list] of candsById) {
    const p = profileById.get(id)
    if (!p) continue
    const ranked = [...list].sort((a, b) => {
      const av =
        a.name.slice(0, -1).reduce((s, m) => s + vividnessOfBase(m, brysbaert), 0) /
        Math.max(1, a.name.length - 1)
      const bv =
        b.name.slice(0, -1).reduce((s, m) => s + vividnessOfBase(m, brysbaert), 0) /
        Math.max(1, b.name.length - 1)
      const totalFam = Math.max(1, totalFamiliesById.get(id)?.size ?? 0)
      const aa = a.witness_families.length / totalFam
      const ba = b.witness_families.length / totalFam
      return deterministicPrior(b, bv, ba) - deterministicPrior(a, av, aa)
    })
    for (const c of ranked.slice(0, topK)) {
      const nameStr = c.name.join(' ')
      const idKey = `id:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`
      const obKey = `ob:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`
      if (!cacheByKey.has(idKey)) llmCallsNeeded++
      if (!cacheByKey.has(obKey)) llmCallsNeeded++
    }
  }

  console.log(`=== Stage 3: Score (${domain}) ===`)
  console.log(`Items / candidates:  ${candsById.size} / ${candidates.length}`)
  console.log(`Brysbaert entries:   ${brysbaert.size}`)
  console.log(`Guess cache hits:    ${cacheByKey.size}`)
  console.log(`Mode:                ${skipLlm ? 'deterministic only (--skip-llm)' : `blind ${engine}/${model} (top ${topK}/item, ~${llmCallsNeeded} new calls)`}`)

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to compute and write score.jsonl.`)
    return
  }

  const scoredAll: ScoreRecord[] = []
  let processedItems = 0
  let llmExecuted = 0

  for (const [id, list] of candsById) {
    const profile = profileById.get(id)
    if (!profile) continue

    const totalFamCount = totalFamiliesById.get(id)?.size ?? 0
    const lineup = buildLineup(profile, profiles)
    const siblingSet = new Set(lineup.slice(1).map(s => s.toLowerCase()))

    // Compute deterministic terms for all candidates first
    const pre = list.map(c => {
      const marks = c.name.slice(0, -1)
      const vivid = Number(
        (marks.reduce((s, m) => s + vividnessOfBase(m, brysbaert), 0) / Math.max(1, marks.length)).toFixed(4),
      )
      const agree =
        totalFamCount > 0
          ? Number((c.witness_families.length / totalFamCount).toFixed(4))
          : 0
      const prior = deterministicPrior(c, vivid, agree)
      return { c, vivid, agree, prior }
    })

    pre.sort((a, b) => b.prior - a.prior)

    for (let idx = 0; idx < pre.length; idx++) {
      const { c, vivid, agree } = pre[idx]
      const nameStr = c.name.join(' ')
      const length = c.name.length >= 3 ? 1 : 0

      // Deterministic proxy when --skip-llm or outside top-K
      const twMean =
        c.trait_weights.length > 0
          ? c.trait_weights.reduce((s, x) => s + x, 0) / c.trait_weights.length
          : 0.45
      let identify = Number(Math.min(0.95, twMean * 0.8 + (c.uses_filler ? -0.25 : 0.15)).toFixed(4))
      let obvious = Number(Math.min(0.9, vivid * 0.45 + agree * 0.45 + (c.pattern === 'likeness' ? 0.15 : 0)).toFixed(4))
      let llmScored = false

      if (!skipLlm && idx < topK) {
        const idKey = `id:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`
        const obKey = `ob:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`

        let idEntry = cacheByKey.get(idKey)
        if (!idEntry) {
          const got = runIdentifyBlind(engine, model, nameStr, profile.term, lineup, 3)
          idEntry = { key: idKey, mode: 'identify', id, name: nameStr, score: got.score, detail: got.detail }
          appendJsonl(cachePath, idEntry)
          cacheByKey.set(idKey, idEntry)
          llmExecuted++
        }

        let obEntry = cacheByKey.get(obKey)
        if (!obEntry) {
          const got = runObviousBlind(engine, model, nameStr, profile.term, siblingSet)
          obEntry = { key: obKey, mode: 'obvious', id, name: nameStr, score: got.score, detail: got.detail }
          appendJsonl(cachePath, obEntry)
          cacheByKey.set(obKey, obEntry)
          llmExecuted++
        }

        identify = idEntry.score
        obvious = obEntry.score
        llmScored = true
      }

      const baseScore = Number(
        (
          DEFAULT_WEIGHTS.identify * identify +
          DEFAULT_WEIGHTS.obvious * obvious +
          DEFAULT_WEIGHTS.vivid * vivid +
          DEFAULT_WEIGHTS.agree * agree +
          (c.kind_preferred ? DEFAULT_WEIGHTS.kindBonus : 0) -
          DEFAULT_WEIGHTS.length * length
        ).toFixed(4),
      )

      scoredAll.push({
        id,
        term: c.term,
        name: c.name,
        pattern: c.pattern,
        from: c.from,
        identify,
        obvious,
        vivid,
        agree,
        kind_preferred: c.kind_preferred,
        uses_filler: c.uses_filler,
        length,
        base_score: baseScore,
        trait_weights: c.trait_weights,
        llm_scored: llmScored,
      })
    }

    processedItems++
    if (!skipLlm && (processedItems % 10 === 0 || processedItems === candsById.size)) {
      console.log(`  scored items: ${processedItems}/${candsById.size} (new LLM calls: ${llmExecuted})`)
    }
  }

  writeJsonl(scorePath, scoredAll)
  console.log(`\nWrote ${scoredAll.length} scored candidates -> ${scorePath}`)
}

main()
