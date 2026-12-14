/**
 * THE WORDS TUNE CAN KEEP THE SOUND OF.
 *
 * Some English words already ARE v17 roots once written in Tune's
 * letters, and those are the cheapest words the language will ever get:
 * a speaker meets one and already knows it.
 *
 * ```text
 * sound   saʊnd   saund    CDCC
 * light   laɪt    lait     CDC
 * dark    dɑːɹk   dark     CVCC
 * mind    maɪnd   maind    CDCC
 * find    faɪnd   faind    CDCC
 * ```
 *
 * **The diphthongs are why this works at all.** v17 carries `ai` and
 * `au`, and English monosyllables lean on them heavily, so `light`,
 * `mind`, `find`, `sound`, `time`, `round` and `house` all land on
 * `CDC` or `CDCC` without being bent.
 *
 * ## What is checked, and what is not
 *
 * Every candidate is put through the v17 rules and reported with what
 * happened to it, so a word that nearly works is visible rather than
 * silently missing:
 *
 * ```text
 * free       a legal root and nothing holds it
 * held       a legal root, taken by a concept already
 * crowded    legal, but a near neighbour has the seat
 * refused    the sound rules will not have it
 * ```
 *
 * `crowded` is the mild one: pinning a form seats it before the
 * distance rule thins the pool, so the neighbour gives way.
 *
 * **Nothing here is assigned.** It is a list of what could be taken,
 * for a person to take.
 *
 * ## The IPA is the source, and it covers a fraction
 *
 * `case/v2/base/data/english-ipa.csv` holds 993 pronunciations against
 * 3,805 concepts, so a word missing from this list may be perfectly
 * echoable and simply unpronounced in the source. The report says how
 * many concepts were even askable.
 *
 * Usage:
 *   pnpm --dir deck/tune v17:echo
 */

import { readFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

import { writeTable } from '../../../code/table'
import { readConcepts } from './english'

const here = dirname(fileURLToPath(import.meta.url))
const CASE = resolve(here, '../..')
const OUT = resolve(here, '../base/term')

// ─── IPA To Tune ────────────────────────────────────────

/**
 * IPA to Tune letters, longest match first.
 *
 * The order matters twice over. `aɪ` has to be read before `a`, or
 * `light` comes out `lat`. And `tʃ` before `t`, or `chair` loses its
 * affricate. The table is sorted by length at use, so entries can be
 * written in whatever order reads best.
 */
const SOUND: Record<string, string> = {
  /** the three diphthongs v24 carries (IPA + CMUdict glide spellings) */
  aɪ: 'ai',
  aj: 'ai',
  aʊ: 'au',
  aw: 'au',
  ɔɪ: 'oi',
  ɔj: 'oi',
  oj: 'oi',

  /** vowels, every length mark dropped (including CMUdict ej/ow/r-colored) */
  iː: 'i',
  ɪ: 'i',
  eɪ: 'e',
  ej: 'e',
  e: 'e',
  ɛ: 'e',
  æ: 'a',
  ɑː: 'a',
  ɑ: 'a',
  ʌ: 'a',
  ə: 'a',
  ɜː: 'e',
  ɜ: 'e',
  ɝ: 'er',
  ɚ: 'er',
  oʊ: 'o',
  əʊ: 'o',
  ow: 'o',
  ɔː: 'o',
  ɔ: 'o',
  ɒ: 'o',
  uː: 'u',
  ʊ: 'u',
  u: 'u',
  i: 'i',
  a: 'a',
  o: 'o',

  /** the affricates, which are two letters in Tune */
  tʃ: 'tx',
  dʒ: 'dj',

  /** the consonants that move */
  ʃ: 'x',
  ʒ: 'j',
  θ: 'c',
  ð: 'C',
  ŋ: 'q',
  ɹ: 'r',
  ɾ: 'r',
  ɡ: 'g',
  j: 'y',

  /** and the ones that do not */
  m: 'm',
  n: 'n',
  b: 'b',
  d: 'd',
  g: 'g',
  p: 'p',
  t: 't',
  k: 'k',
  h: 'h',
  s: 's',
  z: 'z',
  f: 'f',
  v: 'v',
  l: 'l',
  r: 'r',
  w: 'w',
  y: 'y',
}

const KEYS = Object.keys(SOUND).sort((a, b) => b.length - a.length)

/** Marks that carry no sound of their own. */
const SKIP = new Set(['ˈ', 'ˌ', 'ː', '.', '-', ' ', '͡', '̯'])

export function ipaToTune(ipa: string): string | null {
  let out = ''
  let at = 0
  while (at < ipa.length) {
    if (SKIP.has(ipa[at])) {
      at += 1
      continue
    }
    const hit = KEYS.find(key => ipa.startsWith(key, at))
    if (!hit) {
      return null
    }
    out += SOUND[hit]
    at += hit.length
  }
  return out
}

const VOWEL_RE = /(ai|au|oi|[ieaou])/g

const NEAR_VOWEL: Record<string, string[]> = {
  i: ['i', 'e', 'ai'],
  e: ['e', 'i', 'a'],
  a: ['a', 'o', 'e', 'au'],
  o: ['o', 'a', 'u', 'oi'],
  u: ['u', 'o', 'au'],
  ai: ['ai', 'a', 'i'],
  au: ['au', 'a', 'o', 'u'],
  oi: ['oi', 'o', 'i'],
}

const NEAR_CONS: Record<string, string[]> = {
  p: ['p', 'b', 'f'],
  b: ['b', 'p', 'v'],
  t: ['t', 'd', 'c'],
  d: ['d', 't', 'C'],
  k: ['k', 'g', 'q'],
  g: ['g', 'k'],
  f: ['f', 'v', 'p'],
  v: ['v', 'f', 'b'],
  s: ['s', 'z', 'x', 'c'],
  z: ['z', 's', 'j'],
  x: ['x', 's', 'tx'],
  j: ['j', 'z', 'dj'],
  m: ['m', 'n'],
  n: ['n', 'm', 'q'],
  q: ['q', 'n', 'k'],
  l: ['l', 'r'],
  r: ['r', 'l'],
  h: ['h', 'k'],
  w: ['w', 'v'],
  y: ['y', 'l'],
  c: ['c', 's', 't'],
  C: ['C', 'z', 'd'],
}

function ipaToRawTune(ipa: string): string {
  let out = ''
  let at = 0
  while (at < ipa.length) {
    if (SKIP.has(ipa[at])) {
      at += 1
      continue
    }
    const hit = KEYS.find(key => ipa.startsWith(key, at))
    if (!hit) {
      at += 1
      continue
    }
    out += SOUND[hit]
    at += hit.length
  }
  return out
}

function extractSyllables(
  raw: string,
): Array<{ on: string; nuc: string; co: string }> {
  const matches = [...raw.matchAll(VOWEL_RE)]
  if (!matches.length) return []
  const out: Array<{ on: string; nuc: string; co: string }> = []
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!
    const nuc = m[0]
    const vStart = m.index!
    const vEnd = vStart + nuc.length
    const prevEnd =
      i === 0 ? 0 : matches[i - 1]!.index! + matches[i - 1]![0].length
    const nextStart =
      i + 1 < matches.length ? matches[i + 1]!.index! : raw.length
    out.push({
      on: raw.slice(prevEnd, vStart),
      nuc,
      co: raw.slice(vEnd, nextStart),
    })
  }
  return out
}

/**
 * Ranked English-sound 1-syllable Tune approximations for a concept:
 *   tier 1  exact full-word IPA echo (`kold`, `blak`, `grin`, `smok`)
 *   tier 2  exact stressed or opening syllable (`gran`, `grav`, `klor`, `kitx`)
 *   tier 3  consonant-skeleton compression & metathesis (`pros`, `prim`, `slit`, `fros`, `plit`, `sond`, `laum`)
 *   tier 4  single-sound vowel or coda tweak (`haut`, `trauk`, `dreg`, `plon`)
 */
export function approxCandidates(
  concept: string,
  ipa: string | undefined,
  legal: Set<string>,
): Array<{ form: string; tier: number }> {
  const word = concept.split('_')[0] ?? concept
  const raw = ipa
    ? ipaToRawTune(ipa)
    : word
        .toLowerCase()
        .replace(/ch/g, 'tx')
        .replace(/sh/g, 'x')
        .replace(/th/g, 'c')
        .replace(/ng/g, 'q')
        .replace(/ph/g, 'f')
        .replace(/ck/g, 'k')
        .replace(/qu/g, 'kw')
        .replace(/c(?=[eiy])/g, 's')
        .replace(/c/g, 'k')
  if (!raw) return []

  const seen = new Set<string>()
  const out: Array<{ form: string; tier: number }> = []
  const add = (f: string, tier: number) => {
    if (!f || seen.has(f) || !legal.has(f)) return
    seen.add(f)
    out.push({ form: f, tier })
  }

  // Tier 1: exact full-word echo
  add(raw, 1)

  const syls = extractSyllables(raw)
  if (!syls.length) return out

  let stressIdx = 0
  if (ipa && ipa.includes('ˈ')) {
    const before = ipaToRawTune(ipa.split('ˈ')[0] ?? '')
    const bCount = [...before.matchAll(VOWEL_RE)].length
    if (bCount < syls.length) stressIdx = bCount
  }

  const targets =
    stressIdx > 0 ? [syls[stressIdx]!, syls[0]!] : [syls[0]!]

  // Tier 2: stressed or opening syllable clip
  for (const s of targets) {
    const onCands = [
      s.on,
      s.on.slice(-2),
      s.on.slice(-1),
      s.on.slice(0, 2),
      s.on.slice(0, 1),
    ].filter(Boolean)
    const coCands = [
      s.co,
      s.co.slice(0, 2),
      s.co.slice(0, 1),
      s.co.slice(-2),
      s.co.slice(-1),
    ].filter(Boolean)
    for (const o of onCands) {
      for (const c of coCands) {
        add(o + s.nuc + c, 2)
      }
    }
  }

  // Tier 3: consonant-skeleton compression across syllables + liquid metathesis
  if (syls.length >= 2) {
    const s0 = syls[0]!
    const s1 = syls[1]!
    if (s0.on && s0.co) {
      const midC = s0.co[0]!
      const endC = s1.co[0] ?? s0.co.slice(-1)
      add(s0.on + midC + s0.nuc + endC, 3)
      add(s0.on + midC + s1.nuc + endC, 3)
      add(s0.on + s0.nuc + midC + endC, 3)
      add(s0.on + s0.nuc + s1.co.slice(0, 2), 3)
      add(s0.on + s0.nuc + s1.co.slice(0, 1), 3)
      // Keep onset + vowel + nasal/liquid + second consonant (e.g. sodium -> sond, calcium -> kalk)
      if (s1.co) {
        add(s0.on + s0.nuc + 'n' + s0.co[0], 3)
        add(s0.on + s0.nuc + 'l' + s1.co[0], 3)
      }
    }
    // Vowel-initial words (e.g. aluminum -> lum/laum, island -> land, orange -> randj)
    if (!s0.on && s0.co) {
      add(s0.co.slice(-1) + s1.nuc + s1.co.slice(0, 2), 3)
      add(s0.co.slice(-1) + s1.nuc + s1.co.slice(0, 1), 3)
      add(s0.co.slice(0, 1) + s0.nuc + s1.co.slice(0, 1), 3)
      add(s0.co.slice(-1) + 'au' + s1.co.slice(0, 1), 3)
    }
  }
  // Liquid metathesis for banned il/ir/el/er/ul/ur (`silt -> slit`, `film -> flim`)
  if (
    syls[0] &&
    syls[0].co.length >= 2 &&
    (syls[0].co[0] === 'l' || syls[0].co[0] === 'r')
  ) {
    const s0 = syls[0]
    add(s0.on + s0.co[0] + s0.nuc + s0.co.slice(1), 3)
  }
  // Liquid-onset expansion for 3-letter concrete nouns (e.g. `peat -> plit`)
  if (syls[0] && syls[0].on.length === 1 && syls[0].co.length === 1) {
    const s0 = syls[0]
    add(s0.on + 'l' + s0.nuc + s0.co, 3)
    add(s0.on + 'r' + s0.nuc + s0.co, 3)
  }

  // Open-syllable closure for English words ending in a vowel (`blue -> blus/blud`, `gray -> gres/gred`, `show -> xov/xos`, `snow -> snos`)
  if (syls[0] && syls[0].on && !syls[0].co) {
    const s0 = syls[0]
    for (const endC of ['s', 'v', 'n', 'm', 'd', 'l', 'k', 'r', 'z', 't', 'f', 'g']) {
      add(s0.on + s0.nuc + endC, 3)
    }
  }
  // Common orthographic stop/cluster cues (`calcium -> kalk`, `phosphorus -> fosp/fost`)
  if (syls.length >= 2 && syls[0] && syls[0].on && syls[0].co) {
    const s0 = syls[0]
    if (s0.co.startsWith('l') && word.includes('c')) add(s0.on + s0.nuc + 'lk', 3)
    if (s0.co.startsWith('sf')) {
      add(s0.on + 'o' + 'sp', 3)
      add(s0.on + 'o' + 'st', 3)
      add(s0.on + s0.nuc + 'sp', 3)
      add(s0.on + s0.nuc + 'st', 3)
    }
  }

  // Tier 4: near-vowel / near-coda approximation
  for (const s of targets) {
    const o = s.on.slice(0, 2) || s.on
    const o1 = s.on.slice(0, 1)
    const c1 = s.co.slice(0, 1)
    const c2 = s.co.slice(0, 2)
    for (const v of NEAR_VOWEL[s.nuc] ?? [s.nuc]) {
      if (o && c2) add(o + v + c2, 4)
      if (o && c1) add(o + v + c1, 4)
      if (o1 && c2) add(o1 + v + c2, 4)
      if (o1 && c1) add(o1 + v + c1, 4)
      for (const nc of NEAR_CONS[c1] ?? []) {
        if (o && nc) add(o + v + nc, 4)
        if (o1 && nc) add(o1 + v + nc, 4)
      }
    }
  }

  return out
}

// ─── The v17 Pool ───────────────────────────────────────

const shapeFiles = [
  'cvc',
  'cvcc',
  'cdc',
  'cdcc',
  'ccvc',
  'ccvcc',
  'ccdc',
  'ccdcc',
]
const SHAPE_OF = new Map<string, string>()
for (const shape of shapeFiles) {
  for (const line of readFileSync(
    resolve(OUT, `legal/${shape}.txt`),
    'utf-8',
  ).split('\n')) {
    const form = line.trim()
    if (form) {
      SHAPE_OF.set(form, shape.toUpperCase())
    }
  }
}

const usable = new Set(
  readFileSync(resolve(OUT, 'usable/all.txt'), 'utf-8')
    .split('\n')
    .map(one => one.trim())
    .filter(Boolean),
)

const holder = new Map<string, string>()
for (const line of readFileSync(resolve(OUT, 'pinned.csv'), 'utf-8')
  .split('\n')
  .slice(1)) {
  const cut = line.split(',')
  if (cut[1]?.trim()) {
    holder.set(cut[1].trim(), cut[0].trim())
  }
}

// ─── Run ────────────────────────────────────────────────

const ipa = new Map<string, string>()
for (const line of readFileSync(
  resolve(CASE, 'v2/base/data/english-ipa.csv'),
  'utf-8',
)
  .split('\n')
  .slice(1)) {
  const cut = line.split(',')
  const english = (cut[0] ?? '').trim()
  const said = (cut[1] ?? '').trim()
  if (english && said && !ipa.has(english)) {
    ipa.set(english, said)
  }
}

const concepts = readConcepts()
const asked = concepts.filter(one => ipa.has(one.english))

type Row = {
  english: string
  ipa: string
  form: string
  shape: string
  state: string
  uses: number
  head: number
}

const rows: Array<Row> = []
for (const one of asked) {
  const said = ipa.get(one.english) ?? ''
  const form = ipaToTune(said)
  if (!form) {
    continue
  }
  const shape = SHAPE_OF.get(form)
  const taken = holder.get(form)
  const state = !shape
    ? 'refused'
    : taken
      ? `held by ${taken}`
      : usable.has(form)
        ? 'free'
        : 'crowded'
  rows.push({
    english: one.english,
    ipa: said,
    form,
    shape: shape ?? '',
    state,
    uses: one.uses,
    head: one.head,
  })
}

/** The ones worth having first: a real root, and nobody on it. */
const RANK: Record<string, number> = { free: 0, crowded: 1 }
rows.sort(
  (a, b) =>
    (RANK[a.state] ?? (a.state.startsWith('held') ? 2 : 3)) -
      (RANK[b.state] ?? (b.state.startsWith('held') ? 2 : 3)) ||
    b.head * 4 + b.uses - (a.head * 4 + a.uses),
)

writeTable(OUT, 'echo', {
  head: ['english', 'ipa', 'form', 'shape', 'state', 'uses', 'head'],
  rows: rows.map(one => [
    one.english,
    one.ipa,
    one.form,
    one.shape,
    one.state,
    String(one.uses),
    String(one.head),
  ]),
})

const per = new Map<string, number>()
for (const one of rows) {
  const key = one.state.startsWith('held') ? 'held' : one.state
  per.set(key, (per.get(key) ?? 0) + 1)
}
const byShape = new Map<string, number>()
for (const one of rows) {
  if (one.state === 'free' || one.state === 'crowded') {
    byShape.set(one.shape, (byShape.get(one.shape) ?? 0) + 1)
  }
}

process.stdout.write(
  'WORDS TUNE CAN KEEP THE SOUND OF\n\n' +
    `  concepts          ${concepts.length}\n` +
    `  with a written ipa${String(asked.length).padStart(6)}\n` +
    `  read into tune    ${String(rows.length).padStart(6)}\n\n` +
    [...per]
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => `  ${String(n).padStart(6)}  ${name}\n`)
      .join('') +
    '\n  by shape, of the ones that are roots\n' +
    [...byShape]
      .sort((a, b) => b[1] - a[1])
      .map(([name, n]) => `  ${String(n).padStart(6)}  ${name}\n`)
      .join('') +
    `\n  wrote ${OUT}/echo.csv and echo.txt\n`,
)
