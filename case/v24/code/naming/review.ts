/**
 * Stage 5: Format 20-row hand review pages for Lance to pin, edit, or mark `base`.
 *
 * Usage:
 *   tsx case/v24/code/naming/review.ts --domain pilot --page 1 --size 20 --commit
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  hasFlag,
  loadVocab,
  parseArg,
  readCsv,
  readJsonl,
  runDirFor,
  type Profile,
  type ScoreRecord,
} from './shared'

function main() {
  const domain = parseArg('--domain', 'pilot')
  const page = Math.max(1, Number(parseArg('--page', '1')) || 1)
  const size = Math.max(1, Number(parseArg('--size', '20')) || 20)
  const commit = hasFlag('--commit')

  const vocab = loadVocab()
  const outDir = runDirFor(domain)
  const profiles = readJsonl<Profile>(path.join(outDir, 'profile-weighted.jsonl'))
  const scores = readJsonl<ScoreRecord>(path.join(outDir, 'score.jsonl'))
  const assigned = readCsv<Record<string, string>>(path.join(outDir, 'name.csv'))

  const profileById = new Map(profiles.map(p => [p.id, p]))
  const scoresById = new Map<string, ScoreRecord[]>()
  for (const s of scores) {
    const arr = scoresById.get(s.id) ?? []
    arr.push(s)
    scoresById.set(s.id, arr)
  }

  // Sort assigned items by familiarity descending so high-impact rows are reviewed first
  const sorted = [...assigned].sort((a, b) => {
    const ak = profileById.get(a.id)?.known ?? 0
    const bk = profileById.get(b.id)?.known ?? 0
    return bk - ak
  })

  const start = (page - 1) * size
  const slice = sorted.slice(start, start + size)

  const blocks: string[] = [
    `# Tune Naming Review Queue: ${domain} (page ${page}, rows ${start + 1}-${start + slice.length} of ${sorted.length})`,
    `# Verdict: candidate number (1-3), a hand-written compound name, or "base" to send to the base queue.`,
    '',
  ]

  for (const row of slice) {
    const p = profileById.get(row.id)
    const cands = [...(scoresById.get(row.id) ?? [])].sort((a, b) => b.base_score - a.base_score)

    // Ensure the winning assigned name appears as candidate 1
    const top3: Array<{ name: string; tune: string; score: string; id: string; ob: string }> = [
      {
        name: row.name,
        tune: row.tune_form,
        score: Number(row.score).toFixed(2),
        id: Number(row.identify).toFixed(2),
        ob: Number(row.obvious).toFixed(2),
      },
    ]
    for (const c of cands) {
      if (top3.length >= 3) break
      const nameStr = c.name.join(' ')
      if (top3.some(t => t.name === nameStr)) continue
      const tune = vocab.spellTune(c.name).form
      top3.push({
        name: nameStr,
        tune,
        score: c.base_score.toFixed(2),
        id: c.identify.toFixed(2),
        ob: c.obvious.toFixed(2),
      })
    }

    const traitsStr = (p?.traits ?? [])
      .slice(0, 4)
      .map(t => `${t.value} ${t.salience}/${(t.distinct ?? 0).toFixed(2)}`)
      .join(', ')

    blocks.push(`${row.term} (${row.id})`.padEnd(48) + `known ${(p?.known ?? 0).toFixed(2)}`)
    blocks.push(`  gloss    ${p?.gloss ?? row.term}`)
    blocks.push(`  traits   ${traitsStr || '(none)'}`)
    blocks.push(`  from     ${row.from}`)
    top3.forEach((c, idx) => {
      blocks.push(
        `  ${idx + 1}  ${c.name.padEnd(22)} [${c.tune.padEnd(14)}]  score ${c.score}  identify ${c.id}  obvious ${c.ob}`,
      )
    })
    blocks.push(`  verdict: ___`)
    blocks.push('')
  }

  const text = `${blocks.join('\n')}\n`
  console.log(text.split('\n').slice(0, 32).join('\n'))

  if (!commit) {
    console.log(`Dry run only. Re-run with --commit to write review-${String(page).padStart(3, '0')}.txt.`)
    return
  }

  const outPath = path.join(outDir, `review-${String(page).padStart(3, '0')}.txt`)
  fs.writeFileSync(outPath, text, 'utf8')
  console.log(`Wrote review page (${slice.length} rows) -> ${outPath}`)
}

main()
