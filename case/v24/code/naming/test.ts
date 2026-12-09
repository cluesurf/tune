/**
 * Stage 6: Pilot scorecard, v4 plants before/after comparison, Chinese held-out
 * picture-match evaluation, and zero-LLM weight sweep on cached scores.
 *
 * Usage:
 *   tsx case/v24/code/naming/test.ts --domain pilot --commit
 *   tsx case/v24/code/naming/test.ts --domain pilot --sweep --commit
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_WEIGHTS,
  PATHS,
  hasFlag,
  loadSharedPins,
  loadVocab,
  parseArg,
  readCsv,
  readJsonl,
  runDirFor,
  type Profile,
  type ScoreRecord,
  type ScoreWeights,
} from './shared'
import { solveAssignment } from './assign'

interface NameRow {
  id: string
  term: string
  name: string
  tune_form: string
  tune_unambiguous: string
  score: string
  identify: string
  obvious: string
  vivid: string
  agree: string
  length: string
  reuse: string
  misfit: string
  pattern: string
  from: string
  locked_pin: string
  uses_filler: string
}

function mean(nums: number[]): number {
  if (nums.length === 0) return 0
  return nums.reduce((s, x) => s + x, 0) / nums.length
}

function evaluateMetrics(
  rows: NameRow[],
  chineseGoldById: Map<string, { chinese: string; literal: string; literal_bases: string }>,
) {
  const n = Math.max(1, rows.length)
  const identifyRate = mean(rows.map(r => Number(r.identify) || 0))
  const obviousRate = mean(rows.map(r => Number(r.obvious) || 0))
  const vividMean = mean(rows.map(r => Number(r.vivid) || 0))
  const misfitMean = mean(rows.map(r => Number(r.misfit) || 0))
  const threeWordShare = rows.filter(r => r.name.trim().split(/\s+/).length >= 3).length / n
  const fillerShare = rows.filter(r => r.uses_filler === 'yes').length / n
  const unambiguousShare = rows.filter(r => r.tune_unambiguous === 'yes').length / n

  // Chinese held-out picture match (lexical/mark overlap without ever seeing Chinese witnesses)
  let zhTotal = 0
  let zhExact = 0
  let zhMarkOverlap = 0
  for (const r of rows) {
    const gold = chineseGoldById.get(r.id)
    if (!gold) continue
    zhTotal++
    const gotParts = r.name.trim().split(/\s+/)
    const goldParts = gold.literal_bases.trim().split(/\s+/)
    if (gotParts.join(' ') === goldParts.join(' ')) zhExact++
    const gotSet = new Set(gotParts)
    const overlap = goldParts.some(p => gotSet.has(p))
    if (overlap) zhMarkOverlap++
  }

  return {
    count: rows.length,
    identifyRate,
    obviousRate,
    vividMean,
    misfitMean,
    threeWordShare,
    fillerShare,
    unambiguousShare,
    zhTotal,
    zhExactRate: zhTotal > 0 ? zhExact / zhTotal : 0,
    zhMarkOverlapRate: zhTotal > 0 ? zhMarkOverlap / zhTotal : 0,
  }
}

function runWeightSweep(domain: string) {
  const vocab = loadVocab()
  const sharedPins = loadSharedPins(vocab)
  const outDir = runDirFor(domain)
  const profiles = readJsonl<Profile>(path.join(outDir, 'profile-weighted.jsonl'))
  const scores = readJsonl<ScoreRecord>(path.join(outDir, 'score.jsonl'))
  const scoresById = new Map<string, ScoreRecord[]>()
  for (const s of scores) {
    const arr = scoresById.get(s.id) ?? []
    arr.push(s)
    scoresById.set(s.id, arr)
  }

  const grid: Array<{ label: string; w: ScoreWeights }> = [
    { label: 'default', w: { ...DEFAULT_WEIGHTS } },
    { label: 'obvious-heavy', w: { ...DEFAULT_WEIGHTS, obvious: 0.42, identify: 0.30, length: 0.25 } },
    { label: 'identify-heavy', w: { ...DEFAULT_WEIGHTS, identify: 0.45, obvious: 0.25, length: 0.18 } },
    { label: 'short-strict', w: { ...DEFAULT_WEIGHTS, length: 0.32, reuse: 0.20, misfit: 0.20 } },
    { label: 'vivid-agree', w: { ...DEFAULT_WEIGHTS, vivid: 0.25, agree: 0.25, length: 0.22 } },
  ]

  console.log(`\n=== Weight Sweep (zero-LLM on cached score.jsonl) ===`)
  for (const entry of grid) {
    const res = solveAssignment(profiles, scoresById, sharedPins, entry.w, vocab, false)
    const n = Math.max(1, res.assigned.length)
    const idRate = mean(res.assigned.map(a => a.identify))
    const obRate = mean(res.assigned.map(a => a.obvious))
    const three = res.assigned.filter(a => a.name.length >= 3).length / n
    const misfit = mean(res.assigned.map(a => a.misfit))
    const objective = idRate * 0.4 + obRate * 0.4 - three * 0.2 - misfit * 0.2
    console.log(
      `  ${entry.label.padEnd(15)} obj=${objective.toFixed(3)} id=${idRate.toFixed(3)} ob=${obRate.toFixed(3)} 3w=${(three * 100).toFixed(1)}% misfit=${misfit.toFixed(3)}`,
    )
  }
}

function main() {
  const domain = parseArg('--domain', 'pilot')
  const sweep = hasFlag('--sweep')
  const commit = hasFlag('--commit')

  const outDir = runDirFor(domain)
  const namePath = path.join(outDir, 'name.csv')
  const rows = readCsv<NameRow>(namePath)
  const plantsGold = readCsv<{
    id: string
    term: string
    v4_parts: string
    is_base_v24: string
  }>(path.join(PATHS.goldDir, 'plants-v4.csv'))
  const chineseGold = readCsv<{
    id: string
    chinese: string
    literal: string
    literal_bases: string
  }>(path.join(PATHS.goldDir, 'chinese.csv'))

  const chineseGoldById = new Map(chineseGold.map(c => [c.id, c]))
  const assignedById = new Map(rows.map(r => [r.id, r]))
  const m = evaluateMetrics(rows, chineseGoldById)

  const check = (pass: boolean) => (pass ? 'PASS' : 'MISS')

  const lines: string[] = [
    `# Naming Pilot Report (${domain})`,
    '',
    '## Scorecard',
    '',
    `- Items assigned: ${m.count}`,
    `- identify rate: ${m.identifyRate.toFixed(3)} (target > 0.900) [${check(m.identifyRate > 0.9)}]`,
    `- obvious rate: ${m.obviousRate.toFixed(3)} (target > 0.600) [${check(m.obviousRate > 0.6)}]`,
    `- three-word share: ${(m.threeWordShare * 100).toFixed(1)}% (target < 15.0%) [${check(m.threeWordShare < 0.15)}]`,
    `- filler share: ${(m.fillerShare * 100).toFixed(1)}% (target < 2.0%) [${check(m.fillerShare < 0.02)}]`,
    `- Tune v24 unambiguous spelling: ${(m.unambiguousShare * 100).toFixed(1)}% (target 100.0%) [${check(m.unambiguousShare === 1)}]`,
    `- vivid mean: ${m.vividMean.toFixed(3)}`,
    `- misfit mean: ${m.misfitMean.toFixed(3)}`,
    `- Chinese held-out (${m.zhTotal} rows): exact=${(m.zhExactRate * 100).toFixed(1)}%, shared-picture-part=${(m.zhMarkOverlapRate * 100).toFixed(1)}%`,
    '',
    '## v4 Plants Before vs After',
    '',
  ]

  for (const p of plantsGold) {
    const hit = assignedById.get(p.id)
    if (p.is_base_v24 === 'yes') {
      lines.push(`- ${p.term}: v4 "${p.v4_parts}" -> v24 BASE (1-word root)`)
    } else if (hit) {
      lines.push(
        `- ${p.term}: v4 "${p.v4_parts}" -> v24 "${hit.name}" (${hit.tune_form}, score ${hit.score}, id ${hit.identify}, ob ${hit.obvious})`,
      )
    } else {
      lines.push(`- ${p.term}: v4 "${p.v4_parts}" -> not in this run`)
    }
  }

  console.log(lines.slice(0, 22).join('\n'))
  if (plantsGold.length > 0) {
    console.log(`\nSample v4 plant upgrades (first 12):`)
    for (const l of lines.slice(17, 29)) console.log(l)
  }

  if (sweep) runWeightSweep(domain)

  if (commit) {
    const reportPath = path.join(outDir, 'report.md')
    fs.writeFileSync(reportPath, `${lines.join('\n')}\n`, 'utf8')
    console.log(`\nWrote full report -> ${reportPath}`)
  }
}

main()
