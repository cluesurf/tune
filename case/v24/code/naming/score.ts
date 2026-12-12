/**
 * Stage 3: Score every candidate on vivid, agree, length, and blind M3 guess tests
 * (identify lineup + obvious cold guess), caching LLM judgments append-only.
 *
 * Blind batching guarantee:
 * - Every batched prompt groups ONLY candidates from DIFFERENT items (never two
 *   candidates of the same item in one prompt, and ZERO profile text).
 * - Each identify run (1..runs) runs in its own independent shuffled blind call.
 *
 * Usage:
 *   tsx case/v24/code/naming/score.ts --domain pilot --engine claude --model sonnet --top 5 --batch 10 --concurrency 4 --commit
 *   tsx case/v24/code/naming/score.ts --domain pilot --engine ollama --model qwen3.5:9b --top 5 --batch 6 --concurrency 2 --commit
 *   tsx case/v24/code/naming/score.ts --domain smoke --skip-llm --commit
 */

import path from 'node:path'
import {
  DEFAULT_WEIGHTS,
  appendJsonl,
  callLlmTextAsync,
  extractJsonArray,
  fnv1a,
  hasFlag,
  loadBrysbaert,
  parseArg,
  readJsonl,
  runDirFor,
  runPool,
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

interface IdentifyTask {
  slot: string
  cacheKey: string
  itemId: string
  nameStr: string
  targetTerm: string
  lineup: string[]
}

interface ObviousTask {
  slot: string
  cacheKey: string
  itemId: string
  nameStr: string
  targetTerm: string
  siblingSet: Set<string>
}

function deterministicPrior(c: Candidate, vivid: number, agree: number): number {
  const tw =
    c.trait_weights.length > 0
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
  const pool =
    sameGroup.length >= 5
      ? sameGroup
      : sameKind.length >= 5
        ? sameKind
        : allProfiles.filter(p => p.id !== profile.id)
  const distractors = shuffleDeterministic(pool, `${profile.id}|lineup`)
    .slice(0, 14)
    .map(p => p.term)
  return [profile.term, ...distractors]
}

// Group tasks into batches where NO two tasks in a batch share the same itemId
function makeDisjointBatches<T extends { itemId: string }>(tasks: T[], batchSize: number): T[][] {
  const buckets: T[][] = []
  const bucketItems: Array<Set<string>> = []
  for (const task of tasks) {
    let placed = false
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i].length < batchSize && !bucketItems[i].has(task.itemId)) {
        buckets[i].push(task)
        bucketItems[i].add(task.itemId)
        placed = true
        break
      }
    }
    if (!placed) {
      buckets.push([task])
      bucketItems.push(new Set([task.itemId]))
    }
  }
  return buckets
}

async function runIdentifyBatch(
  engine: 'agy' | 'claude' | 'ollama',
  model: string,
  batch: IdentifyTask[],
  runs: number,
): Promise<Map<string, { score: number; detail: string }>> {
  const hitsBySlot = new Map<string, number>()
  const picksBySlot = new Map<string, string[]>()
  for (const t of batch) {
    hitsBySlot.set(t.slot, 0)
    picksBySlot.set(t.slot, [])
  }

  for (let r = 0; r < runs; r++) {
    const lines = batch
      .map((t, idx) => {
        const shuffled = shuffleDeterministic(t.lineup, `${t.nameStr}|${t.targetTerm}|run${r}|${idx}`)
        return `${idx + 1}. slot="${t.slot}" | compound="${t.nameStr}" | lineup=[${shuffled.join(', ')}]`
      })
      .join('\n')

    const prompt = `For each independent item below, a constructed language uses the given compound name. Pick the ONE exact item from its lineup that the compound names.
${lines}

Reply with ONLY a JSON array of ${batch.length} objects:
[{"slot": "...", "pick": "exact item from that row's lineup"}]`

    try {
      const raw = await callLlmTextAsync({
        engine,
        model,
        system:
          'You are a blind guesser testing whether each compound name clearly identifies one item from its lineup. Treat every row independently. Output JSON array only.',
        prompt,
        timeoutMs: 120_000,
      })
      const arr = extractJsonArray<{ slot?: string; pick?: string }>(raw) ?? []
      const pickMap = new Map(arr.map(x => [String(x.slot ?? ''), String(x.pick ?? '').toLowerCase().trim()]))

      for (const t of batch) {
        const pick = pickMap.get(t.slot) ?? ''
        picksBySlot.get(t.slot)!.push(pick || 'MISS')
        const targetNorm = t.targetTerm.toLowerCase().trim()
        if (pick.length >= 2 && (pick === targetNorm || pick.includes(targetNorm) || targetNorm.includes(pick))) {
          hitsBySlot.set(t.slot, (hitsBySlot.get(t.slot) ?? 0) + 1)
        }
      }
    } catch {
      for (const t of batch) {
        picksBySlot.get(t.slot)!.push('ERR')
      }
    }
  }

  const out = new Map<string, { score: number; detail: string }>()
  for (const t of batch) {
    out.set(t.slot, {
      score: Number(((hitsBySlot.get(t.slot) ?? 0) / runs).toFixed(4)),
      detail: (picksBySlot.get(t.slot) ?? []).join('|'),
    })
  }
  return out
}

async function runObviousBatch(
  engine: 'agy' | 'claude' | 'ollama',
  model: string,
  batch: ObviousTask[],
): Promise<Map<string, { score: number; detail: string }>> {
  const lines = batch
    .map((t, idx) => `${idx + 1}. slot="${t.slot}" | compound="${t.nameStr}"`)
    .join('\n')

  const prompt = `For each independent constructed-language compound name below, write your top 3 cold plain-English guesses for the everyday thing or concept it names (no hints).
${lines}

Reply with ONLY a JSON array of ${batch.length} objects:
[{"slot": "...", "guesses": ["best guess", "second guess", "third guess"]}]`

  const out = new Map<string, { score: number; detail: string }>()
  try {
    const raw = await callLlmTextAsync({
      engine,
      model,
      system:
        'You are a blind cold guesser testing whether each compound name is immediately obvious on its own. Treat every row independently. Output JSON array only.',
      prompt,
      timeoutMs: 120_000,
    })
    const arr = extractJsonArray<{ slot?: string; guesses?: string[] }>(raw) ?? []
    const guessMap = new Map(
      arr.map(x => [
        String(x.slot ?? ''),
        (x.guesses ?? []).slice(0, 3).map(g => String(g).toLowerCase().trim()),
      ]),
    )

    for (const t of batch) {
      const guesses = guessMap.get(t.slot) ?? []
      const targetNorm = t.targetTerm.toLowerCase().trim()
      const matchesTarget = (g: string) =>
        g === targetNorm || g.replace(/\s+/g, '') === targetNorm.replace(/\s+/g, '')

      let score = 0
      if (guesses[0] && matchesTarget(guesses[0])) score = 1.0
      else if (guesses.slice(1, 3).some(matchesTarget)) score = 0.6
      else if (guesses.some(g => t.siblingSet.has(g))) score = 0.3

      out.set(t.slot, { score, detail: guesses.join(' / ') })
    }
  } catch {
    for (const t of batch) {
      out.set(t.slot, { score: 0, detail: 'ERR' })
    }
  }
  return out
}

async function main() {
  const domain = parseArg('--domain', 'pilot')
  const engine = parseArg('--engine', 'agy') as 'agy' | 'claude' | 'ollama'
  const defaultModel =
    engine === 'agy' ? 'gemini-4-carbon-low' : engine === 'ollama' ? 'qwen3.5:9b' : 'sonnet'
  const model = parseArg('--model', defaultModel)
  const topK = Math.max(1, Number(parseArg('--top', '5')) || 5)
  const batchSize = Math.max(1, Number(parseArg('--batch', '10')) || 10)
  const concurrency = Math.max(1, Number(parseArg('--concurrency', '4')) || 4)
  const runs = Math.max(1, Number(parseArg('--runs', '3')) || 3)
  const skipLlm = hasFlag('--skip-llm')
  const cacheOnly = hasFlag('--cache-only')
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

  const totalFamiliesById = new Map<string, Set<string>>()
  for (const c of candidates) {
    const set = totalFamiliesById.get(c.id) ?? new Set<string>()
    for (const fam of c.witness_families) set.add(fam)
    totalFamiliesById.set(c.id, set)
  }

  // Pre-compute deterministic scores & collect uncached blind LLM tasks
  const preById = new Map<
    string,
    Array<{ c: Candidate; vivid: number; agree: number; prior: number; idKey: string; obKey: string }>
  >()
  const identifyTasks: IdentifyTask[] = []
  const obviousTasks: ObviousTask[] = []

  for (const [id, list] of candsById) {
    const profile = profileById.get(id)
    if (!profile) continue
    const totalFamCount = totalFamiliesById.get(id)?.size ?? 0
    const lineup = buildLineup(profile, profiles)
    const siblingSet = new Set(lineup.slice(1).map(s => s.toLowerCase()))

    const pre = list
      .map(c => {
        const marks = c.name.slice(0, -1)
        const vivid = Number(
          (marks.reduce((s, m) => s + vividnessOfBase(m, brysbaert), 0) / Math.max(1, marks.length)).toFixed(4),
        )
        const agree =
          totalFamCount > 0 ? Number((c.witness_families.length / totalFamCount).toFixed(4)) : 0
        const prior = deterministicPrior(c, vivid, agree)
        const nameStr = c.name.join(' ')
        const idKey = `id:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`
        const obKey = `ob:${fnv1a(`${engine}|${model}|${id}|${nameStr}`)}`
        return { c, vivid, agree, prior, idKey, obKey }
      })
      .sort((a, b) => b.prior - a.prior)

    preById.set(id, pre)

    if (!skipLlm && !cacheOnly) {
      for (const row of pre.slice(0, topK)) {
        const nameStr = row.c.name.join(' ')
        if (!cacheByKey.has(row.idKey)) {
          identifyTasks.push({
            slot: `s${identifyTasks.length}`,
            cacheKey: row.idKey,
            itemId: id,
            nameStr,
            targetTerm: profile.term,
            lineup,
          })
        }
        if (!cacheByKey.has(row.obKey)) {
          obviousTasks.push({
            slot: `o${obviousTasks.length}`,
            cacheKey: row.obKey,
            itemId: id,
            nameStr,
            targetTerm: profile.term,
            siblingSet,
          })
        }
      }
    }
  }

  const idBatches = makeDisjointBatches(identifyTasks, batchSize)
  const obBatches = makeDisjointBatches(obviousTasks, batchSize)

  console.log(`=== Stage 3: Score (${domain}) ===`)
  console.log(`Items / candidates:  ${candsById.size} / ${candidates.length}`)
  console.log(`Brysbaert entries:   ${brysbaert.size}`)
  console.log(`Guess cache hits:    ${cacheByKey.size}`)
  console.log(
    `Mode:                ${
      skipLlm
        ? 'deterministic only (--skip-llm)'
        : cacheOnly
          ? `cache-only (--cache-only, reusing ${cacheByKey.size} cached blind guesses)`
          : `blind ${engine}/${model} (top=${topK}, batch=${batchSize}, concurrency=${concurrency}, runs=${runs})`
    }`,
  )
  if (!skipLlm && !cacheOnly) {
    console.log(
      `Pending blind calls: ${identifyTasks.length} identify (${idBatches.length} batches x ${runs} runs) + ${obviousTasks.length} obvious (${obBatches.length} batches)`,
    )
  }

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to compute and write score.jsonl.`)
    return
  }

  if (!skipLlm && obBatches.length > 0) {
    let obDone = 0
    await runPool(obBatches, concurrency, async batch => {
      const res = await runObviousBatch(engine, model, batch)
      for (const t of batch) {
        const got = res.get(t.slot) ?? { score: 0, detail: 'MISS' }
        const entry: GuessCacheEntry = {
          key: t.cacheKey,
          mode: 'obvious',
          id: t.itemId,
          name: t.nameStr,
          score: got.score,
          detail: got.detail,
        }
        appendJsonl(cachePath, entry)
        cacheByKey.set(entry.key, entry)
      }
      obDone++
      if (obDone % 5 === 0 || obDone === obBatches.length) {
        console.log(`  obvious batches:  ${obDone}/${obBatches.length}`)
      }
    })
  }

  if (!skipLlm && idBatches.length > 0) {
    let idDone = 0
    await runPool(idBatches, concurrency, async batch => {
      const res = await runIdentifyBatch(engine, model, batch, runs)
      for (const t of batch) {
        const got = res.get(t.slot) ?? { score: 0, detail: 'MISS' }
        const entry: GuessCacheEntry = {
          key: t.cacheKey,
          mode: 'identify',
          id: t.itemId,
          name: t.nameStr,
          score: got.score,
          detail: got.detail,
        }
        appendJsonl(cachePath, entry)
        cacheByKey.set(entry.key, entry)
      }
      idDone++
      if (idDone % 5 === 0 || idDone === idBatches.length) {
        console.log(`  identify batches: ${idDone}/${idBatches.length}`)
      }
    })
  }

  const scoredAll: ScoreRecord[] = []
  for (const [id, pre] of preById) {
    for (let idx = 0; idx < pre.length; idx++) {
      const { c, vivid, agree, idKey, obKey } = pre[idx]
      const length = c.name.length >= 3 ? 1 : 0

      const twMean =
        c.trait_weights.length > 0
          ? c.trait_weights.reduce((s, x) => s + x, 0) / c.trait_weights.length
          : 0.45
      let identify = Number(Math.min(0.95, twMean * 0.8 + (c.uses_filler ? -0.25 : 0.15)).toFixed(4))
      let obvious = Number(
        Math.min(0.9, vivid * 0.45 + agree * 0.45 + (c.pattern === 'likeness' ? 0.15 : 0)).toFixed(4),
      )
      let llmScored = false

      const idEntry = cacheByKey.get(idKey)
      const obEntry = cacheByKey.get(obKey)
      if (!skipLlm && idEntry && obEntry) {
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
  }

  writeJsonl(scorePath, scoredAll)
  console.log(`\nWrote ${scoredAll.length} scored candidates -> ${scorePath}`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
