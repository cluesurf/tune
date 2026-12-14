/**
 * GIVE EVERY CHOSEN CONCEPT AN ACTUAL TUNE ROOT.
 *
 * Everything upstream works in English: which meanings are bases,
 * which are compounds, which 4,096 win a seat. None of it can be SAID
 * until a concept holds a form, and today only the 478 pins do.
 *
 * The rule is the shortness rule, and it is the whole of this file:
 *
 * ```text
 * a pin                   keeps the form v16 gave it, always
 * a short-list concept    gets a three sound root
 * everything else         gets the shortest root still free,
 *                         heaviest concept first
 * ```
 *
 * **Load is `head` before `uses`.** A word that a hundred other
 * concepts define themselves by is load bearing whatever its
 * frequency, and it is said inside every one of those definitions.
 * `person` heads 358 concepts and earns a three sound root on that
 * alone.
 *
 * Usage:
 *   pnpm --dir deck/tune v24:assign
 */

import { mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, resolve } from 'path'
import { fileURLToPath } from 'url'

import { inTuneOrder } from '../../v16/code/order'
import { approxCandidates, ipaToTune } from './echo'
import { ceiling, everyRoot } from './rule'

const here = dirname(fileURLToPath(import.meta.url))
const TERM = resolve(here, '../base/term')
const OUT = resolve(TERM, 'exploration')

mkdirSync(OUT, { recursive: true })

// ─── The concepts that won a seat ──────────────────────

type Seat = { term: string; uses: number; head: number; short: boolean }

const seat = new Map<string, Seat>()

const note = (term: string) => {
  const flat = term.trim().toLowerCase()
  if (!flat) return undefined
  let got = seat.get(flat)
  if (!got) {
    got = { term: flat, uses: 0, head: 0, short: false }
    seat.set(flat, got)
  }
  return got
}

/** Load figures and canonical base vocabulary come from `english.csv`. */
const load = new Map<string, [number, number]>()
for (const line of readFileSync(resolve(TERM, 'english.csv'), 'utf-8')
  .split('\n')
  .slice(1)) {
  const cut = line.split(',')
  const one = (cut[0] ?? '').trim().toLowerCase()
  if (!one) continue
  load.set(one, [Number(cut[2] ?? 0) || 0, Number(cut[3] ?? 0) || 0])
}

// When `english.csv` holds the canonical base set (<= 4,096 concepts,
// aligned 1-to-1 with Code), seat exactly those concepts rather than
// pulling extra rows from `choose-seated.csv`.
if (load.size <= 4096) {
  for (const [one, had] of load) {
    const got = note(one)
    if (!got) continue
    got.uses = had[0]
    got.head = had[1]
  }
} else {
  for (const line of readFileSync(resolve(OUT, 'choose-seated.csv'), 'utf-8')
    .split('\n')
    .slice(1)) {
    const one = (line.split(',')[0] ?? '').trim().toLowerCase()
    const got = note(one)
    if (!got) continue
    const had = load.get(one)
    if (had) {
      got.uses = had[0]
      got.head = had[1]
    }
  }
}

/**
 * The concepts already promised a short form, which is a fixed list.
 *
 * **READ THE `.txt`, NEVER THE `.csv`.** Both hold the same
 * concepts and only the `.txt` carries the `said as X` column, which
 * the pin loop below reads.
 */
for (const line of readFileSync(resolve(TERM, 'word-short.txt'), 'utf-8')
  .split('\n')
  .slice(1)) {
  const one = (line.trim().split(/\s{2,}/)[0] ?? '').trim().toLowerCase()
  if (!one) continue
  if (load.size <= 4096 && !seat.has(one)) {
    throw new Error(`word-short.txt concept not in english.csv: ${one}`)
  }
  const got = note(one)
  if (got) got.short = true
}

// ─── The pins, which never move ────────────────────────

const pinned = new Map<string, string>()
for (const line of readFileSync(resolve(TERM, 'pinned.csv'), 'utf-8')
  .split('\n')
  .slice(1)) {
  const cut = line.split(',')
  const concept = (cut[0] ?? '').trim().toLowerCase()
  const form = (cut[1] ?? '').trim()
  if (concept && form) {
    if (load.size <= 4096 && !seat.has(concept)) {
      throw new Error(`pinned.csv concept not in english.csv: ${concept}`)
    }
    pinned.set(concept, form)
    note(concept)
  }
}

/**
 * **`word-short.txt` CARRIES INTENDED FORMS AND NOTHING WAS READING
 * THEM.**
 *
 * Its `why` column is not only prose. For 24 words it names the form
 * outright:
 *
 * ```text
 * light   said   pair.weight   said as lait
 * beat    said                 said as bit
 * sight   said                 said as sait
 * ```
 *
 * Only 7 of those 24 were being honoured, and the other 17 got
 * whatever the load ranking handed out: `beat` came out `niz`,
 * `sight` came out `tef`, `push` came out `pax` against a stated
 * `pex`. The user has corrected several of these by hand more than
 * once, which is what a decision recorded in a file nobody reads
 * looks like from the outside.
 *
 * **A stated form is a pin.** It is read here, beside the pins, and
 * seated the same way.
 */
/**
 * **A FORM MAY BE CLAIMED ONCE, AND `pinned.csv` CLAIMS IT FIRST.**
 *
 * Guarding only against the same CONCEPT being pinned twice is not
 * enough, because the collision that actually happened was two
 * different concepts asking for one form out of two different hand
 * written files:
 *
 * ```text
 * pinned.csv       miss,min,111
 * word-short.txt   mean   said   said as min
 * ```
 *
 * Both were seated, so `mean` and `miss` came out of `form.csv` on
 * the same root: two of the 4,096 coordinates landing on one point,
 * which is the exact thing the base rule forbids. Nothing reported
 * it, because every check counted rows and the row counts were right.
 *
 * `pinned.csv` is the file that wins a disagreement, so the `said as`
 * note is refused and NAMED rather than dropped in silence.
 */
const claimed = new Map<string, string>()
for (const [concept, form] of pinned) claimed.set(form, concept)

let saidAs = 0
const refused: Array<[string, string, string]> = []
for (const line of readFileSync(resolve(TERM, 'word-short.txt'), 'utf-8')
  .split('\n')
  .slice(1)) {
  const got = line.match(/said as ([A-Za-z]+)/)
  if (!got) continue
  const concept = (line.trim().split(/\s{2,}/)[0] ?? '').trim().toLowerCase()
  if (!concept || pinned.has(concept)) continue
  const form = (got[1] ?? '').trim()
  const owner = claimed.get(form)
  if (owner && owner !== concept) {
    refused.push([concept, form, owner])
    continue
  }
  pinned.set(concept, form)
  claimed.set(form, concept)
  note(concept)
  saidAs++
}

if (refused.length) {
  process.stdout.write(
    `\n  A SAID-AS FORM ALREADY BELONGS TO A PIN, so it is refused\n` +
      refused
        .map(
          ([a, b, c]) =>
            `    ${a.padEnd(16)}wants ${b.padEnd(8)}held by ${c} in pinned.csv\n`,
        )
        .join(''),
  )
}

// ─── How every concept is said in English ──────────────

/**
 * CMUdict, ALREADY IN IPA, 118,000 WORDS.
 *
 * Read BEFORE the pool is built, because the pool depends on it: a
 * root the language wants to echo has to be seated before the
 * distance rule runs, the way a pin is.
 *
 * `base/export/language/english/cmu-pronunciations.jsonl` is CMUdict
 * run through `@cluesurf/talk` into IPA, one `{term, ipa}` per line.
 * The first pass read a 993 row curated file instead and echoed 91
 * roots: the bottleneck was never the sound rules, it was how few
 * words had a pronunciation at all.
 */
const sound = new Map<string, string>()

const cmuPaths = [
  resolve(
    here,
    '../../../../../base/export/language/english/cmu-pronunciations.jsonl',
  ),
  resolve(
    here,
    '../../../../../hold/base-old/export/language/english/cmu-pronunciations.jsonl',
  ),
]
for (const cmuPath of cmuPaths) {
  try {
    for (const line of readFileSync(cmuPath, 'utf-8').split('\n')) {
      if (!line.trim()) continue
      const one = JSON.parse(line) as { term?: string; ipa?: string }
      const english = (one.term ?? '').trim().toLowerCase()
      const said = (one.ipa ?? '').trim()
      // The first pronunciation of a word is the commonest, and a
      // dictionary lists its variants after it.
      if (english && said && !sound.has(english)) sound.set(english, said)
    }
    if (sound.size) break
  } catch {
    // Try next fallback path.
  }
}

/** The smaller curated list still wins where it disagrees. */
try {
  for (const line of readFileSync(
    resolve(here, '../../v2/base/data/english-ipa.csv'),
    'utf-8',
  )
    .split('\n')
    .slice(1)) {
    const cut = line.split(',')
    const english = (cut[0] ?? '').trim().toLowerCase()
    const said = (cut[1] ?? '').trim()
    if (english && said) sound.set(english, said)
  }
} catch {
  // Optional.
}

// ─── Every root the language can make ──────────────────

/**
 * THE POOL IS BUILT HERE, WITH THE ECHOES SEATED FIRST.
 *
 * `horn` is a legal root and was not a usable one: the distance rule
 * handed its seat to a neighbour, so the concept `horn` got `doj` and
 * the cheapest word in the language went unused.
 *
 * A pin avoids that by being seated BEFORE the rule thins the pool,
 * and an echo is worth exactly as much as a pin for the same reason:
 * a speaker who meets `horn` for horn has nothing to learn. So the
 * echoes are computed first and seated alongside the pins.
 */
/**
 * 3-LETTER (CVC) PRIORITY TIERS:
 * Prime 3-letter CVC slots are reserved strictly for:
 *   1. Actual Term language 4-letter keywords
 *   2. Esoteric/spiritual insight, Vibe Theory, and experiential concepts
 *   3. Base math operations and core programming primitives
 *   4. Heavy compound-building heads and `word-short.txt`
 * Low-load concrete nouns (like `peat`, `sodium`, `aluminum`, `gravel`) take
 * 4-letter+ English-sound approximations and never consume a 3-letter slot.
 */
const TERM_KEYWORDS = new Set([
  'back', 'base', 'bind', 'boot', 'call', 'case', 'code', 'deck', 'dock',
  'down', 'find', 'fork', 'form', 'fuse', 'halt', 'hash', 'have', 'head',
  'hold', 'hole', 'hook', 'host', 'kink', 'like', 'link', 'list', 'load',
  'loan', 'make', 'mark', 'mask', 'mesh', 'mill', 'mine', 'mint', 'miss',
  'must', 'name', 'next', 'note', 'open', 'read', 'role', 'rule', 'rune',
  'save', 'seat', 'send', 'show', 'sift', 'size', 'slot', 'stem', 'suit',
  'sure', 'take', 'task', 'term', 'test', 'text', 'tick', 'tree', 'turn',
  'view', 'wait', 'walk', 'wear', 'zone',
])

const ESOTERIC_EXPERIENTIAL = new Set([
  // Esoteric, spiritual, contemplative insight
  'abyss', 'altar', 'angel', 'ash', 'aura', 'awe', 'bell', 'birth', 'bless',
  'bliss', 'candle', 'chant', 'clear', 'curse', 'deep', 'demon', 'destiny',
  'echo', 'ember', 'essence', 'faith', 'fate', 'fear', 'flame', 'flute',
  'fortune', 'ghost', 'grace', 'grief', 'harmony', 'heal', 'heart', 'holy',
  'hope', 'incense', 'insight', 'joy', 'light', 'lotus', 'love', 'luck',
  'magic', 'meditate', 'miracle', 'mirror', 'mystery', 'myth', 'nectar',
  'oath', 'omen', 'oracle', 'portal', 'pray', 'prophecy', 'pure', 'ritual',
  'sacred', 'secret', 'shadow', 'shrine', 'sleep', 'spark', 'spell', 'spiral',
  'still', 'subtle', 'symbol', 'temple', 'trance', 'trust', 'veil', 'vision',
  'vital', 'vow', 'worship',
  // Vibe Theory, sensory, & inner experiential primitives
  'weave', 'feel', 'touch', 'taste', 'smell', 'hear', 'look', 'watch',
  'think', 'wish', 'hate', 'sad', 'anger', 'mood', 'pulse', 'glow', 'shine',
  'hum', 'ring', 'loud', 'warm', 'cool', 'hot', 'cold', 'heavy', 'sharp',
  'smooth', 'rough', 'soft', 'hard', 'sweet', 'sour', 'bitter', 'free',
  'raw', 'wild', 'gentle', 'kind',
])

const MATH_PROGRAMMING = new Set([
  // Base math operations & structures
  'add', 'subtract', 'multiply', 'divide', 'sum', 'ratio', 'angle', 'curve',
  'arc', 'circle', 'sphere', 'grid', 'plane', 'slope', 'prime', 'equal',
  'plus', 'minus', 'count', 'scale', 'range', 'bound', 'square', 'cube',
  'area', 'mass', 'half', 'average', 'factor', 'degree', 'radius', 'chord',
  'vector', 'matrix', 'tensor', 'set', 'pair', 'graph', 'norm', 'phase',
  'spin', 'shift', 'fold', 'slice', 'join', 'split', 'cut',
  // Core programming & logic primitives
  'loop', 'push', 'pop', 'pull', 'pass', 'pipe', 'pack', 'port', 'rank',
  'sort', 'skip', 'swap', 'sync', 'wrap', 'lock', 'seal', 'site', 'flag',
  'file', 'wire', 'string', 'array', 'stack', 'queue', 'cache', 'index',
  'query', 'parse', 'print', 'build', 'check', 'trace', 'trim', 'copy',
  'guard', 'catch', 'throw', 'yield', 'log', 'bug', 'fix', 'patch', 'diff',
  'branch', 'tag', 'scope', 'frame', 'layer', 'level', 'stage', 'mode',
  'law', 'proof', 'claim', 'fact', 'guess', 'clock', 'delay', 'speed',
  'cost', 'loss', 'noise', 'signal',
])

const cvcTierOf = (one: Seat): number => {
  if (TERM_KEYWORDS.has(one.term)) return 0
  if (ESOTERIC_EXPERIENTIAL.has(one.term)) return 1
  if (MATH_PROGRAMMING.has(one.term)) return 2
  if (one.short || one.head >= 8) return 3
  return 4
}

const legal = new Set(everyRoot().map(one => one.text))
const approxMap = new Map<string, Array<{ form: string; tier: number }>>()
for (const [concept] of seat) {
  if (pinned.has(concept)) continue
  const baseWord = concept.split('_')[0] ?? concept
  const said = sound.get(concept) ?? sound.get(baseWord)
  approxMap.set(concept, approxCandidates(concept, said, legal))
}

// Compute the exact set of concepts that earn a 3-letter CVC slot (top ~754 unpinned)
const unpinnedByCvcPriority = [...seat.values()]
  .filter(one => !pinned.has(one.term))
  .sort(
    (a, b) =>
      cvcTierOf(a) - cvcTierOf(b) ||
      Number(b.short) - Number(a.short) ||
      b.head * 200 + b.uses - (a.head * 200 + a.uses) ||
      a.term.localeCompare(b.term),
  )

const preCvcBudget = Math.max(
  0,
  1136 - [...pinned.values()].filter(f => f.length === 3).length,
)
const cvcEligible = new Set(
  unpinnedByCvcPriority.slice(0, preCvcBudget).map(one => one.term),
)

// Reserve top Tier 1–3 English approximations in `ceiling()`, respecting the 3-letter gate
const wantEcho = new Set<string>()
for (const one of unpinnedByCvcPriority) {
  const cands = approxMap.get(one.term) ?? []
  const wantLen = cvcEligible.has(one.term)
    ? (f: string) =>
        f.length === 3 ||
        (!TERM_KEYWORDS.has(one.term) && f.length === 4 && cands[0]?.tier === 1)
    : (f: string) => f.length >= 4 && (!one.short || f.length <= 4)
  let added = 0
  for (const c of cands) {
    if (c.tier <= 3 && wantLen(c.form)) {
      wantEcho.add(c.form)
      added++
      if (added >= 2) break
    }
  }
}

const roots: Array<string> = ceiling(
  everyRoot(),
  new Set(pinned.values()),
  wantEcho,
).kept.map(one => one.text)

const taken = new Set(pinned.values())

/**
 * SHORTEST FIRST, THEN SPREAD ACROSS THE OPENING SOUND.
 */
const free: Array<string> = []
{
  const byLength = new Map<number, Map<string, Array<string>>>()
  for (const one of roots) {
    if (taken.has(one)) continue
    const size = byLength.get(one.length) ?? new Map<string, Array<string>>()
    const head = one[0]
    const held = size.get(head) ?? []
    held.push(one)
    size.set(head, held)
    byLength.set(one.length, size)
  }
  for (const size of [...byLength.keys()].sort((a, b) => a - b)) {
    const heads = byLength.get(size) as Map<string, Array<string>>
    for (const held of heads.values()) held.sort(inTuneOrder)
    const order = [...heads.keys()].sort()
    let left = true
    for (let turn = 0; left; turn++) {
      left = false
      for (const head of order) {
        const held = heads.get(head) as Array<string>
        if (turn >= held.length) continue
        free.push(held[turn])
        left = true
      }
    }
  }
}

// ─── Hand them out ─────────────────────────────────────

const gave = new Map<string, string>()
for (const [concept, form] of pinned) gave.set(concept, form)

const canEcho = new Set(free)
const echoedAs = new Set<string>()
const approxAs = new Set<string>()
let echoed = 0
let approximated = 0

const free3Count = free.filter(f => f.length === 3).length
const cvcWinners = unpinnedByCvcPriority.slice(0, free3Count)
const cvcWinnerSet = new Set(cvcWinners.map(one => one.term))

// Pass 1: Assign 3-letter CVC slots strictly to `cvcWinners` (Tiers 1..3 English approx first)
for (const tier of [1, 2, 3]) {
  for (const one of cvcWinners) {
    if (gave.has(one.term)) continue
    const cands = (approxMap.get(one.term) ?? []).filter(
      c => c.tier === tier && c.form.length === 3 && canEcho.has(c.form),
    )
    if (!cands.length) continue
    const pick = cands[0]!
    gave.set(one.term, pick.form)
    canEcho.delete(pick.form)
    if (tier === 1) {
      echoedAs.add(one.term)
      echoed++
    } else {
      approxAs.add(one.term)
      approximated++
    }
  }
}

// Non-Term `cvcWinners` with an EXACT Tier-1 4-letter echo (`cold=kold`, `flame=flem`, `spark=spark`, `spell=spel`) keep it rather than taking an unrelated CVC
for (const one of cvcWinners) {
  if (gave.has(one.term) || TERM_KEYWORDS.has(one.term)) continue
  const exact4 = (approxMap.get(one.term) ?? []).find(
    c => c.tier === 1 && c.form.length === 4 && canEcho.has(c.form),
  )
  if (!exact4) continue
  gave.set(one.term, exact4.form)
  canEcho.delete(exact4.form)
  echoedAs.add(one.term)
  echoed++
}

// Tier-4 3-letter near matches for remaining `cvcWinners`
for (const one of cvcWinners) {
  if (gave.has(one.term)) continue
  const cands = (approxMap.get(one.term) ?? []).filter(
    c => c.tier === 4 && c.form.length === 3 && canEcho.has(c.form),
  )
  if (!cands.length) continue
  const pick = cands[0]!
  gave.set(one.term, pick.form)
  canEcho.delete(pick.form)
  approxAs.add(one.term)
  approximated++
}

// Remaining 3-letter CVC slots go to remaining `cvcWinners` (and next highest-load concepts) round-robin
const remCvc = free.filter(f => f.length === 3 && canEcho.has(f))
let cvcAt = 0
for (const one of unpinnedByCvcPriority) {
  if (gave.has(one.term)) continue
  if (cvcAt >= remCvc.length) break
  const form = remCvc[cvcAt++]!
  gave.set(one.term, form)
  canEcho.delete(form)
}

// Pass 2: Assign 4-letter+ English-sound approximations (Tiers 1..4) to all remaining concepts
const restOrder = [...seat.values()]
  .filter(one => !gave.has(one.term))
  .sort(
    (a, b) =>
      Number(b.short) - Number(a.short) ||
      b.head * 200 + b.uses - (a.head * 200 + a.uses) ||
      a.term.localeCompare(b.term),
  )

for (const tier of [1, 2, 3, 4]) {
  for (const one of restOrder) {
    if (gave.has(one.term)) continue
    const cands = (approxMap.get(one.term) ?? [])
      .filter(
        c =>
          c.tier === tier &&
          c.form.length >= 4 &&
          (!one.short || c.form.length <= 4) &&
          (tier === 1 || c.form.length <= 4) &&
          canEcho.has(c.form),
      )
      .sort((a, b) => a.form.length - b.form.length)
    if (!cands.length) continue
    const pick = cands[0]!
    gave.set(one.term, pick.form)
    canEcho.delete(pick.form)
    if (tier === 1) {
      echoedAs.add(one.term)
      echoed++
    } else {
      approxAs.add(one.term)
      approximated++
    }
  }
}

// Pass 3: Remaining concepts take remaining 4+ letter roots round-robin
const missed: Array<string> = []
const dealt: Array<string> = []
for (const one of free) if (canEcho.has(one)) dealt.push(one)

let at = 0
for (const one of restOrder) {
  if (gave.has(one.term)) continue
  if (at >= dealt.length) {
    missed.push(one.term)
    continue
  }
  gave.set(one.term, dealt[at++]!)
}

// ─── Write it ──────────────────────────────────────────

const why = (concept: string) =>
  pinned.has(concept)
    ? 'pinned'
    : echoedAs.has(concept)
      ? 'echoes the english'
      : approxAs.has(concept)
        ? 'approximates the english'
        : seat.get(concept)?.short
          ? 'holds a short form'
          : cvcWinnerSet.has(concept)
            ? 'core 3-letter'
            : 'by load'

const rows = [...gave.entries()].sort((a, b) => {
  const x = seat.get(a[0])
  const y = seat.get(b[0])
  return (
    a[1].length - b[1].length ||
    (y?.head ?? 0) - (x?.head ?? 0) ||
    a[0].localeCompare(b[0])
  )
})

writeFileSync(
  resolve(TERM, 'form.csv'),
  'concept,form,sounds,why,uses,head\n' +
    rows
      .map(([concept, form]) => {
        const one = seat.get(concept)
        return [
          concept,
          form,
          form.length,
          why(concept),
          one?.uses ?? 0,
          one?.head ?? 0,
        ].join(',')
      })
      .join('\n') +
    '\n',
)

const per = new Map<number, number>()
for (const [, form] of gave) per.set(form.length, (per.get(form.length) ?? 0) + 1)

process.stdout.write(
  `EVERY CONCEPT, GIVEN A FORM\n\n` +
    `  concepts        ${seat.size.toLocaleString()}\n` +
    `    pinned        ${pinned.size.toLocaleString()}\n` +
    `    short listed  ${[...seat.values()].filter(one => one.short).length}\n` +
    `  roots free      ${free.length.toLocaleString()}\n` +
    `  echo the english${String(echoed).padStart(6)}\n` +
    `  approx english  ${String(approximated).padStart(6)}\n` +
    `  given a form    ${gave.size.toLocaleString()}\n` +
    (missed.length ? `  NO ROOT LEFT    ${missed.length}\n` : '') +
    `\n  BY LENGTH\n\n` +
    [...per]
      .sort((a, b) => a[0] - b[0])
      .map(
        ([n, count]) =>
          `  ${n} sounds   ${count.toLocaleString().padStart(6)}\n`,
      )
      .join('') +
    `\n  THE TWENTY HEAVIEST\n\n` +
    rows
      .filter(one => !pinned.has(one[0]))
      .sort((a, b) => (seat.get(b[0])?.head ?? 0) - (seat.get(a[0])?.head ?? 0))
      .slice(0, 20)
      .map(
        ([concept, form]) =>
          `  ${form.padEnd(10)}${concept.padEnd(20)}` +
          `${String(seat.get(concept)?.head ?? 0).padStart(5)} head\n`,
      )
      .join('') +
    `\n  wrote ${TERM}/form.csv\n`,
)
