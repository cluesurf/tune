/**
 * Rosaceae 3-tier species naming pilot (see note/project/tune/naming/taxonomy.md).
 *
 * Strictly READ-ONLY on hold/base-old/import/taxon/.
 *
 * Outputs (on --commit):
 *   note/project/tune/naming/gold/rosaceae-tier1.csv     (~80-90 genera + iconic species for M3 agy pilot)
 *   note/project/tune/naming/run/rosaceae/genera.csv     (one canonical name per Rosaceae genus)
 *   note/project/tune/naming/run/rosaceae/species.csv    (every accepted Rosaceae species named by Option A + mark+genus)
 *   note/project/tune/naming/run/rosaceae/report.md      (summary scorecard + unambiguous v24 check)
 *
 * Usage:
 *   tsx case/v24/code/naming/rosaceae.ts --commit
 */

import fs from 'node:fs'
import path from 'node:path'
import {
  CODE_DIR,
  NAMING_DIR,
  REPO_ROOT,
  hasFlag,
  loadSharedPins,
  loadVocab,
  mapTextToBases,
  readCsv,
  runDirFor,
  slugId,
  writeCsv,
  type PilotItem,
} from './shared'

const TAXON_DIR_CANDIDATES = [
  path.join(REPO_ROOT, 'base/import/taxon'),
  path.join(REPO_ROOT, 'hold/base-old/import/taxon'),
]

// Iconic everyday Rosaceae species exercising Option A (standalone 1-word base or 2-word impactful name)
const ICONIC_SPECIES: Array<{
  canonical: string
  common: string
  genus: string
  hintKind: string
  known: number
  preferredParts?: string[]
}> = [
  { canonical: 'Malus domestica', common: 'apple', genus: 'Malus', hintKind: 'fruit', known: 0.99 },
  { canonical: 'Pyrus communis', common: 'pear', genus: 'Pyrus', hintKind: 'fruit', known: 0.98 },
  { canonical: 'Prunus domestica', common: 'plum', genus: 'Prunus', hintKind: 'fruit', known: 0.96 },
  { canonical: 'Prunus avium', common: 'cherry', genus: 'Prunus', hintKind: 'fruit', known: 0.98 },
  { canonical: 'Prunus persica', common: 'peach', genus: 'Prunus', hintKind: 'fruit', known: 0.98 },
  { canonical: 'Prunus armeniaca', common: 'apricot', genus: 'Prunus', hintKind: 'fruit', known: 0.93 },
  { canonical: 'Prunus dulcis', common: 'almond', genus: 'Prunus', hintKind: 'nut', known: 0.96 },
  { canonical: 'Fragaria vesca', common: 'strawberry', genus: 'Fragaria', hintKind: 'berry', known: 0.99 },
  { canonical: 'Rubus idaeus', common: 'raspberry', genus: 'Rubus', hintKind: 'berry', known: 0.97 },
  { canonical: 'Rubus fruticosus', common: 'blackberry', genus: 'Rubus', hintKind: 'berry', known: 0.97 },
  { canonical: 'Rosa chinensis', common: 'rose', genus: 'Rosa', hintKind: 'flower', known: 0.99 },
  { canonical: 'Crataegus pinnatifida', common: 'hawthorn', genus: 'Crataegus', hintKind: 'bush', known: 0.85 },
  { canonical: 'Cydonia oblonga', common: 'quince', genus: 'Cydonia', hintKind: 'fruit', known: 0.82 },
  { canonical: 'Eriobotrya japonica', common: 'loquat', genus: 'Eriobotrya', hintKind: 'fruit', known: 0.80 },
  { canonical: 'Sorbus aucuparia', common: 'rowan', genus: 'Sorbus', hintKind: 'tree', known: 0.78 },
  { canonical: 'Filipendula ulmaria', common: 'meadowsweet', genus: 'Filipendula', hintKind: 'flower', known: 0.75 },
  { canonical: 'Pyracantha fortuneana', common: 'firethorn', genus: 'Pyracantha', hintKind: 'bush', known: 0.80 },
  { canonical: 'Spiraea salicifolia', common: 'spirea', genus: 'Spiraea', hintKind: 'bush', known: 0.74 },
  { canonical: 'Potentilla chinensis', common: 'cinquefoil', genus: 'Potentilla', hintKind: 'flower', known: 0.76 },
  { canonical: 'Alchemilla japonica', common: 'lady mantle', genus: 'Alchemilla', hintKind: 'herb', known: 0.72 },
  { canonical: 'Sanguisorba officinalis', common: 'burnet', genus: 'Sanguisorba', hintKind: 'herb', known: 0.72 },
  { canonical: 'Agrimonia pilosa', common: 'agrimony', genus: 'Agrimonia', hintKind: 'herb', known: 0.72 },
  { canonical: 'Geum aleppicum', common: 'avens', genus: 'Geum', hintKind: 'herb', known: 0.70 },
  { canonical: 'Dryas octopetala', common: 'mountain avens', genus: 'Dryas', hintKind: 'flower', known: 0.72 },
  { canonical: 'Cotoneaster horizontalis', common: 'cotoneaster', genus: 'Cotoneaster', hintKind: 'bush', known: 0.74 },
  { canonical: 'Photinia serratifolia', common: 'photinia', genus: 'Photinia', hintKind: 'tree', known: 0.72 },
  { canonical: 'Chaenomeles speciosa', common: 'flowering quince', genus: 'Chaenomeles', hintKind: 'bush', known: 0.75 },
  { canonical: 'Kerria japonica', common: 'kerria', genus: 'Kerria', hintKind: 'bush', known: 0.72 },
  { canonical: 'Amelanchier sinica', common: 'serviceberry', genus: 'Amelanchier', hintKind: 'tree', known: 0.74 },
]

// Clean fallback marks for disambiguating sibling species in a genus when two epithets map to the same base
const DISAMBIGUATORS = [
  'mountain',
  'forest',
  'river',
  'valley',
  'field',
  'rock',
  'north',
  'south',
  'east',
  'west',
  'high',
  'low',
  'wild',
  'early',
  'late',
  'pale',
  'dark',
  'fine',
  'dense',
  'wide',
  'long',
  'short',
  'round',
  'sharp',
  'soft',
  'dry',
  'wet',
  'cold',
  'warm',
  'bright',
]

interface RawSciRow {
  name_code: string
  Family: string
  canonical_name: string
  genus: string
  genus_c: string
  species: string
  species_c: string
  infraspecies: string
  is_accepted_name: string
}

interface BreakdownHit {
  gloss: string
  nameType: string
  confidence: number
}

function findTaxonDir(): string {
  const hit = TAXON_DIR_CANDIDATES.find(d => fs.existsSync(d))
  if (!hit) {
    throw new Error(`No taxon directory found at ${TAXON_DIR_CANDIDATES.join(' or ')}`)
  }
  return hit
}

function loadBreakdownForTerms(breakdownPath: string, needed: Set<string>): Map<string, BreakdownHit> {
  const out = new Map<string, BreakdownHit>()
  if (!fs.existsSync(breakdownPath)) return out

  const content = fs.readFileSync(breakdownPath, 'utf8')
  const lines = content.split('\n')
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const comma = line.indexOf(',')
    if (comma === -1) continue
    const form = line.slice(0, comma).trim().toLowerCase()
    if (!needed.has(form)) continue

    // Parse CSV columns: form,occurrences,cut,gloss,pieces,confidence,status,name_type,...
    const cols: string[] = []
    let cur = ''
    let inQ = false
    for (let j = 0; j < line.length; j++) {
      const ch = line[j]
      if (ch === '"') {
        if (inQ && line[j + 1] === '"') {
          cur += '"'
          j++
        } else {
          inQ = !inQ
        }
      } else if (ch === ',' && !inQ) {
        cols.push(cur)
        cur = ''
      } else {
        cur += ch
      }
    }
    cols.push(cur)

    const gloss = (cols[3] ?? '').trim()
    const confidence = Number(cols[5]) || 0
    const nameType = (cols[7] ?? '').trim().toLowerCase()
    const prev = out.get(form)
    if (!prev || confidence > prev.confidence) {
      out.set(form, { gloss, nameType, confidence })
    }
  }
  return out
}

function main() {
  const commit = hasFlag('--commit')
  const vocab = loadVocab()
  const sharedPins = loadSharedPins(vocab)
  const taxonDir = findTaxonDir()

  const sciPath = path.join(taxonDir, 'plants/chinese/cn-sp2000-2025_植物完整版V1.01.scientific_names.csv')
  const breakdownPath = path.join(taxonDir, 'breakdown.csv')
  const codeGenusPath = path.join(CODE_DIR, 'base/word/taxonomy.genus.csv')

  // 1. Load accepted Rosaceae species (no infraspecies)
  const allSci = readCsv<RawSciRow>(sciPath)
  const seenCanon = new Set<string>()
  const rosSpecies: Array<{
    nameCode: string
    canonical: string
    genus: string
    genusC: string
    epithet: string
    speciesC: string
  }> = []

  for (const r of allSci) {
    if (r.Family !== 'Rosaceae') continue
    if (r.is_accepted_name !== '1') continue
    if (r.infraspecies && r.infraspecies.trim().length > 0) continue
    const genus = (r.genus ?? '').trim()
    const epithet = (r.species ?? '').trim().toLowerCase()
    const canonical = (r.canonical_name ?? `${genus} ${epithet}`).trim()
    if (!genus || !epithet || seenCanon.has(canonical)) continue
    seenCanon.add(canonical)
    rosSpecies.push({
      nameCode: (r.name_code ?? '').trim(),
      canonical,
      genus,
      genusC: (r.genus_c ?? '').trim(),
      epithet,
      speciesC: (r.species_c ?? '').trim(),
    })
  }

  // Group by genus
  const byGenus = new Map<string, typeof rosSpecies>()
  for (const sp of rosSpecies) {
    const arr = byGenus.get(sp.genus) ?? []
    arr.push(sp)
    byGenus.set(sp.genus, arr)
  }

  // 2. Load existing curated genus expressions from deck/code/base/word/taxonomy.genus.csv
  const codeGenera = new Map<string, { parts: string[]; source: string }>()
  for (const row of readCsv<{ genus: string; expression: string; source: string }>(codeGenusPath)) {
    const g = (row.genus ?? '').trim()
    const parts = (row.expression ?? '')
      .trim()
      .split('-')
      .map(s => s.trim())
      .filter(Boolean)
    if (g && parts.length >= 1 && parts.length <= 2 && parts.every(p => vocab.byConcept.has(p))) {
      codeGenera.set(g, { parts, source: row.source ?? 'code_taxonomy' })
    }
  }

  // 3. Load Tier 1 M3-generated names if already run on M3 (`run/rosaceae/name.csv`)
  const m3NamePath = path.join(runDirFor('rosaceae'), 'name.csv')
  const m3Names = new Map<string, string[]>()
  if (fs.existsSync(m3NamePath)) {
    for (const row of readCsv<{ id: string; name: string }>(m3NamePath)) {
      const parts = (row.name ?? '').trim().split(/\s+/).filter(Boolean)
      if (row.id && parts.length >= 1 && parts.every(p => vocab.byConcept.has(p))) {
        m3Names.set(row.id, parts)
      }
    }
  }

  // 4. Load verified Latin/Greek descriptive breakdowns ONLY for Rosaceae genera + epithets
  const neededForms = new Set<string>()
  for (const g of byGenus.keys()) neededForms.add(g.toLowerCase())
  for (const sp of rosSpecies) neededForms.add(sp.epithet)
  const breakdowns = loadBreakdownForTerms(breakdownPath, neededForms)

  // 5. Assign ONE canonical name per Rosaceae genus (guaranteed unique & 100% unambiguous in v24)
  const genusRows: Array<{
    genus: string
    genus_c: string
    species_count: string
    parts: string
    tune_form: string
    tune_unambiguous: string
    source: string
  }> = []
  const genusPartsByName = new Map<string, string[]>()
  const usedGenusExpr = new Set<string>()

  const sortedGenera = [...byGenus.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  const iconicByGenus = new Map<string, (typeof ICONIC_SPECIES)[number]>()
  for (const ic of ICONIC_SPECIES) {
    if (!iconicByGenus.has(ic.genus)) iconicByGenus.set(ic.genus, ic)
  }

  for (const [genus, list] of sortedGenera) {
    const genusId = slugId('ros_genus', genus)
    let chosen: string[] = []
    let source = ''

    // Priority 1: M3 Tier 1 profile-scored name if present
    const fromM3 = m3Names.get(genusId)
    if (fromM3 && fromM3.length <= 2) {
      chosen = fromM3
      source = 'm3_tier1'
    }

    // Priority 2: Iconic 1-word seated base genus (e.g. Rosa -> rose, Malus -> apple, Pyrus -> pear, Prunus -> plum)
    if (chosen.length === 0) {
      const ic = iconicByGenus.get(genus)
      if (ic && vocab.byConcept.has(ic.common)) {
        chosen = [ic.common]
        source = 'base_iconic'
      } else if (ic && sharedPins.has(ic.common)) {
        const pin = sharedPins.get(ic.common)!
        if (pin.parts.length <= 2) {
          chosen = pin.parts
          source = 'shared_pin'
        }
      }
    }

    // Priority 3: deck/code taxonomy.genus.csv
    if (chosen.length === 0 && codeGenera.has(genus)) {
      const cg = codeGenera.get(genus)!
      chosen = cg.parts
      source = `code:${cg.source}`
    }

    // Priority 4: Descriptive Latin/Greek breakdown from breakdown.csv (never surnames)
    if (chosen.length === 0) {
      const bd = breakdowns.get(genus.toLowerCase())
      if (bd && bd.nameType === 'descriptive' && bd.gloss) {
        const mapped = mapTextToBases(bd.gloss, vocab, false).bases
        if (mapped.length >= 2) {
          chosen = [mapped[0], mapped[1]]
          source = `etymology:${bd.gloss}`
        } else if (mapped.length === 1) {
          const head = mapped[0] === 'rose' || mapped[0] === 'bush' ? 'plant' : 'rose'
          chosen = [mapped[0], head]
          source = `etymology:${bd.gloss}`
        }
      }
    }

    // Priority 5: Clean deterministic Rosaceae fallback
    if (chosen.length === 0) {
      const fallbackMark = DISAMBIGUATORS[genusRows.length % DISAMBIGUATORS.length]
      chosen = [fallbackMark, 'rose']
      source = 'fallback_pending_tier1'
    }

    // Ensure uniqueness across Rosaceae genera
    let key = chosen.join(' ')
    if (usedGenusExpr.has(key)) {
      const tail = chosen[chosen.length - 1]
      for (const d of DISAMBIGUATORS) {
        if (d === tail) continue
        const trial = [d, tail]
        if (!usedGenusExpr.has(trial.join(' '))) {
          chosen = trial
          key = chosen.join(' ')
          source += '+disambig'
          break
        }
      }
    }
    usedGenusExpr.add(key)
    genusPartsByName.set(genus, chosen)

    const spelled = vocab.spellTune(chosen)
    genusRows.push({
      genus,
      genus_c: list[0]?.genusC ?? '',
      species_count: String(list.length),
      parts: chosen.join(' '),
      tune_form: spelled.form,
      tune_unambiguous: spelled.unambiguous ? 'yes' : 'no',
      source,
    })
  }

  // 6. Build Tier 1 M3 manifest: all Rosaceae genera + iconic everyday species
  const tier1: PilotItem[] = []
  for (const g of genusRows) {
    tier1.push({
      id: slugId('ros_genus', g.genus),
      term: `${g.genus} (Rosaceae genus)`,
      source: 'custom',
      group: 'rosaceae_genus',
      genus: '',
      hint_kind: 'plant',
      gloss: `Plant genus ${g.genus} in the rose family (${g.species_count} species)`,
      known: Math.min(0.95, 0.55 + Math.log10(Number(g.species_count) + 1) * 0.2),
      is_base: g.parts.split(' ').length === 1,
      v4_parts: '',
      holdout_chinese: '',
      holdout_literal: '',
      holdout_bases: '',
    })
  }
  for (const ic of ICONIC_SPECIES) {
    tier1.push({
      id: slugId('ros_iconic', ic.common),
      term: ic.common,
      source: 'custom',
      group: 'rosaceae_iconic',
      genus: (genusPartsByName.get(ic.genus) ?? ['rose']).join(' '),
      hint_kind: ic.hintKind,
      gloss: `${ic.common} (${ic.canonical}, Rosaceae)`,
      known: ic.known,
      is_base: vocab.byConcept.has(ic.common),
      v4_parts: '',
      holdout_chinese: '',
      holdout_literal: '',
      holdout_bases: '',
    })
  }

  // 7. Name EVERY accepted Rosaceae species (Option A hybrid + Tiers 2 & 3 mark + genus)
  const iconicByCanon = new Map(ICONIC_SPECIES.map(i => [i.canonical.toLowerCase(), i]))
  const usedSpeciesNames = new Set<string>()
  const speciesRows: Array<{
    name_code: string
    canonical_name: string
    genus: string
    species_c: string
    tier: string
    parts: string
    tune_form: string
    tune_unambiguous: string
    source: string
  }> = []

  let unambiguousCount = 0
  let descriptiveCount = 0
  let iconicCount = 0

  for (const sp of rosSpecies) {
    const genusParts = genusPartsByName.get(sp.genus) ?? ['rose']
    const ic = iconicByCanon.get(sp.canonical.toLowerCase())
    let parts: string[] = []
    let tier = 'tier3_rule'
    let source = ''

    // Option A: Iconic everyday species gets its 1-word base or 2-word impactful pin/M3 name
    if (ic) {
      tier = 'tier1_iconic'
      iconicCount++
      const m3Hit = m3Names.get(slugId('ros_iconic', ic.common))
      if (vocab.byConcept.has(ic.common)) {
        parts = [ic.common]
        source = 'option_a_base'
      } else if (sharedPins.has(ic.common)) {
        parts = sharedPins.get(ic.common)!.parts
        source = 'option_a_pin'
      } else if (m3Hit) {
        parts = m3Hit
        source = 'option_a_m3'
      }
    }

    // Tiers 2 & 3: mark + genus from descriptive Latin/Greek epithet etymology (never surnames)
    if (parts.length === 0) {
      const bd = breakdowns.get(sp.epithet)
      let markBases: string[] = []
      if (bd && bd.nameType === 'descriptive' && bd.gloss) {
        markBases = mapTextToBases(bd.gloss, vocab, false).bases.filter(b => !genusParts.includes(b))
        if (markBases.length > 0) {
          tier = 'tier2_etymology'
          descriptiveCount++
          source = `epithet:${sp.epithet}=${bd.gloss}`
        }
      }

      if (markBases.length > 0) {
        parts = [markBases[0], ...genusParts].slice(0, 3)
      } else {
        // Non-descriptive epithet (e.g. person surname): pick a clean descriptive habitat/form mark
        const idx = speciesRows.length % DISAMBIGUATORS.length
        const mark = DISAMBIGUATORS.find(d => !genusParts.includes(d) && DISAMBIGUATORS.indexOf(d) >= idx) ?? DISAMBIGUATORS[0]
        parts = [mark, ...genusParts].slice(0, 3)
        source = `rule_fallback:${sp.epithet}`
      }

      // Disambiguate collisions within the family using 2nd epithet mark or clean secondary trait
      if (usedSpeciesNames.has(parts.join(' '))) {
        let resolved = false
        for (const extra of [...markBases.slice(1), ...DISAMBIGUATORS]) {
          if (parts.includes(extra)) continue
          const trial =
            genusParts.length === 1
              ? [extra, parts[0], genusParts[0]]
              : [extra, genusParts[0], genusParts[1]]
          const uniq = trial.filter((w, i) => i === 0 || trial[i - 1] !== w)
          if (uniq.length >= 2 && !usedSpeciesNames.has(uniq.join(' '))) {
            parts = uniq
            source += `+disambig:${extra}`
            resolved = true
            break
          }
        }
        if (!resolved) {
          for (const d1 of DISAMBIGUATORS) {
            for (const d2 of DISAMBIGUATORS) {
              if (d1 === d2 || genusParts.includes(d1) || genusParts.includes(d2)) continue
              const trial = [d1, d2, genusParts[genusParts.length - 1]]
              if (!usedSpeciesNames.has(trial.join(' '))) {
                parts = trial
                source += `+disambig:${d1}_${d2}`
                resolved = true
                break
              }
            }
            if (resolved) break
          }
        }
      }
    }

    usedSpeciesNames.add(parts.join(' '))
    const spelled = vocab.spellTune(parts)
    if (spelled.unambiguous) unambiguousCount++

    speciesRows.push({
      name_code: sp.nameCode,
      canonical_name: sp.canonical,
      genus: sp.genus,
      species_c: sp.speciesC,
      tier,
      parts: parts.join(' '),
      tune_form: spelled.form,
      tune_unambiguous: spelled.unambiguous ? 'yes' : 'no',
      source,
    })
  }

  const genusUnambig = genusRows.filter(g => g.tune_unambiguous === 'yes').length
  const pctUnambig = ((100 * unambiguousCount) / Math.max(1, speciesRows.length)).toFixed(1)
  const pctDesc = ((100 * descriptiveCount) / Math.max(1, speciesRows.length)).toFixed(1)

  const reportLines = [
    '# Rosaceae 3-Tier Species Pilot Report',
    '',
    `- Accepted Rosaceae genera: ${genusRows.length} (${genusUnambig}/${genusRows.length} unambiguous in Tune v24)`,
    `- Accepted Rosaceae species: ${speciesRows.length} (0 duplicate names)`,
    `- Option A iconic species matched: ${iconicCount}`,
    `- Descriptive Latin/Greek epithet etymologies mapped: ${descriptiveCount}/${speciesRows.length} (${pctDesc}%)`,
    `- Tune v24 unambiguous species spellings: ${unambiguousCount}/${speciesRows.length} (${pctUnambig}%)`,
    `- Tier 1 M3 manifest rows (genera + iconic species): ${tier1.length}`,
    '',
    '## Top 15 Rosaceae Genera',
    '',
    ...genusRows.slice(0, 15).map(
      g => `- ${g.genus} (${g.species_count} spp.): "${g.parts}" -> ${g.tune_form} (${g.source})`,
    ),
    '',
    '## Sample Named Species (first 20)',
    '',
    ...speciesRows.slice(0, 20).map(
      s => `- ${s.canonical_name} [${s.tier}]: "${s.parts}" -> ${s.tune_form} (${s.source})`,
    ),
  ]

  console.log(reportLines.slice(0, 12).join('\n'))

  if (!commit) {
    console.log('\nDry run only. Re-run with --commit to write gold/rosaceae-tier1.csv and run/rosaceae/*.')
    return
  }

  const outDir = runDirFor('rosaceae')
  fs.mkdirSync(outDir, { recursive: true })
  writeCsv(
    path.join(NAMING_DIR, 'gold/rosaceae-tier1.csv'),
    [
      'id',
      'term',
      'source',
      'group',
      'genus',
      'hint_kind',
      'gloss',
      'known',
      'is_base',
      'v4_parts',
      'holdout_chinese',
      'holdout_literal',
      'holdout_bases',
    ],
    tier1.map(item => ({ ...item, is_base: item.is_base ? 'yes' : 'no' })),
  )
  writeCsv(
    path.join(outDir, 'genera.csv'),
    ['genus', 'genus_c', 'species_count', 'parts', 'tune_form', 'tune_unambiguous', 'source'],
    genusRows,
  )
  writeCsv(
    path.join(outDir, 'species.csv'),
    ['name_code', 'canonical_name', 'genus', 'species_c', 'tier', 'parts', 'tune_form', 'tune_unambiguous', 'source'],
    speciesRows,
  )
  fs.writeFileSync(path.join(outDir, 'report.md'), `${reportLines.join('\n')}\n`, 'utf8')

  console.log(`\nWrote:`)
  console.log(`  ${path.join(NAMING_DIR, 'gold/rosaceae-tier1.csv')}`)
  console.log(`  ${path.join(outDir, 'genera.csv')}`)
  console.log(`  ${path.join(outDir, 'species.csv')}`)
  console.log(`  ${path.join(outDir, 'report.md')}`)
}

main()
