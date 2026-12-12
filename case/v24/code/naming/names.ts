/**
 * TUNE v24 BOOTSTRAPPING NAMES GENERATOR (2,000 MEANINGFUL 2-WORD NAMES).
 *
 * Tune never transliterates foreign proper nouns (`Johna`, `Marya`). Every
 * personal name is a meaningful Tune compound (Native American, nature, and
 * cross-cultural poetic imagery traditions), carrying `-a` as an object term
 * (`wild+horse-a`, `calm+river-a`, `bright+star-a`).
 *
 * Ingests both archived source inspiration files under
 * `note/project/tune/naming/source/`:
 *   1. `name-list.md` (100 historically recorded Indigenous-style names)
 *   2. `poetic-compound-names-2000.csv` (2,000 coined compound names across
 *      7 poetic imagery families: Indigenous North American, Hebrew, Sanskrit,
 *      Classical Chinese, Arabic, Latin, and Ancient Greek)
 * alongside curated world-name etymology anchors and balanced nature/virtue
 * pools to output exactly 2,000 distinct, non-tautological, 100.0%
 * v24-unambiguous 2-root Tune bootstrapping names.
 *
 * Usage:
 *   pnpm --dir /Users/lancepollard/base/crew/cluesurf/deck/tune v24:naming:names
 *   pnpm --dir /Users/lancepollard/base/crew/cluesurf/deck/tune v24:naming:names -- --commit
 */

import fs from 'node:fs'
import path from 'node:path'

import {
  NAMING_DIR,
  loadVocab,
  readCsv,
  resolveSingleWord,
  writeCsv,
  type Vocab,
} from './shared'

type AnchorSeed = {
  inspiration: string
  origin: string
  mod: string
  head: string
  meaning: string
  domain: string
}

type NameRow = {
  rank: string
  gloss: string
  tune_stem: string
  tune_name: string
  meaning: string
  domain: string
  inspiration: string
  origin: string
  unambiguous: string
  joiner: string
}

const TARGET_COUNT = 2000
const SOURCE_DIR = path.join(NAMING_DIR, 'source')
const OUT_DIR = path.join(NAMING_DIR, 'run', 'bootstrapping-names')
const HISTORICAL_MD = path.join(SOURCE_DIR, 'name-list.md')
const POETIC_CSV = path.join(SOURCE_DIR, 'poetic-compound-names-2000.csv')

/** Poetic & historical English words mapped cleanly to exact seated Tune v24 base concepts. */
const POETIC_MAP: Record<string, string> = {
  golden: 'gold',
  silvery: 'silver',
  radiant: 'bright',
  luminous: 'bright',
  shining: 'shine',
  gleaming: 'shine',
  glowing: 'glow',
  sunlit: 'sun',
  moonlit: 'moon',
  starry: 'star',
  lit: 'light',
  living: 'live',
  standing: 'stand',
  sitting: 'sit',
  walking: 'walk',
  walker: 'walk',
  running: 'run',
  runner: 'run',
  flying: 'fly',
  rising: 'rise',
  soaring: 'fly',
  singing: 'sing',
  wandering: 'wander',
  traveling: 'travel',
  seeking: 'seek',
  seeing: 'see',
  watchful: 'watch',
  kicking: 'kick',
  charging: 'charge',
  shaking: 'shake',
  spotting: 'spot',
  spotted: 'spot',
  blooming: 'bloom',
  flowering: 'flower',
  scented: 'scent',
  fragrant: 'scent',
  sheltered: 'shelter',
  hidden: 'hide',
  awakened: 'wake',
  awake: 'wake',
  born: 'birth',
  crowned: 'crown',
  hearted: 'heart',
  minded: 'mind',
  footed: 'foot',
  winged: 'wing',
  horned: 'horn',
  steadfast: 'firm',
  beloved: 'dear',
  everlasting: 'ever',
  eternal: 'ever',
  faithful: 'faith',
  merciful: 'kind',
  blessed: 'bless',
  sacred: 'holy',
  victorious: 'win',
  courageous: 'brave',
  graceful: 'grace',
  peaceful: 'peace',
  truth: 'true',
  truthful: 'true',
  joyful: 'joy',
  hopeful: 'hope',
  mighty: 'strong',
  noble: 'high',
  gentle: 'soft',
  serene: 'calm',
  tranquil: 'calm',
  distant: 'far',
  swift: 'fast',
  little: 'small',
  tiny: 'small',
  great: 'big',
  tall: 'high',
  dull: 'blunt',
  crazy: 'wild',
  lone: 'one',
  plenty: 'many',
  heap: 'many',
  song: 'sing',
  melody: 'sing',
  chant: 'sing',
  mantra: 'sing',
  oracle: 'voice',
  muse: 'spirit',
  jade: 'gem',
  emerald: 'gem',
  ruby: 'gem',
  sapphire: 'gem',
  amber: 'gem',
  opal: 'gem',
  pearl: 'gem',
  coral: 'shell',
  marble: 'stone',
  flint: 'stone',
  crystal: 'glass',
  cedar: 'pine',
  cypress: 'pine',
  birch: 'tree',
  alder: 'tree',
  aspen: 'tree',
  elm: 'tree',
  laurel: 'leaf',
  garland: 'wreath',
  jasmine: 'flower',
  lotus: 'flower',
  peacock: 'bird',
  falcon: 'hawk',
  heron: 'bird',
  sparrow: 'bird',
  swallow: 'bird',
  lark: 'bird',
  wren: 'bird',
  robin: 'bird',
  crane: 'bird',
  antelope: 'deer',
  elk: 'deer',
  stag: 'deer',
  buffalo: 'bull',
  bison: 'bull',
  lynx: 'cat',
  panther: 'cat',
  otter: 'beaver',
  hare: 'rabbit',
  lyre: 'harp',
  lute: 'harp',
  aegean: 'sea',
  ocean: 'sea',
  oasis: 'spring',
  well: 'spring',
  dune: 'sand',
  crescent: 'moon',
  caravan: 'trail',
  plume: 'feather',
  kettle: 'pot',
  lodge: 'home',
  hearth: 'fire',
  lance: 'spear',
  lances: 'spear',
  moons: 'moon',
  clouds: 'cloud',
  horns: 'horn',
  eyes: 'eye',
  wolves: 'wolf',
  horses: 'horse',
  coups: 'deed',
  medicine: 'heal',
  chieftain: 'chief',
  king: 'chief',
  queen: 'chief',
  harbor: 'bay',
  haven: 'bay',
  ridge: 'peak',
  meadow: 'field',
  grove: 'forest',
  brook: 'stream',
  creek: 'stream',
  breeze: 'wind',
  gale: 'wind',
  ember: 'spark',
  lantern: 'lamp',
  torch: 'lamp',
  cloak: 'coat',
  jacket: 'coat',
  leggings: 'leg',
  son: 'child',
  daughter: 'child',
  man: 'person',
  woman: 'person',
  maiden: 'person',
  alights: 'land',
  touch: 'touch',
}

/** Curated etymology anchors from world given names + iconic Native American names. */
const ANCHORS: AnchorSeed[] = [
  { inspiration: 'Crazy Horse', origin: 'Lakota (historical)', mod: 'wild', head: 'horse', meaning: 'Wild Horse', domain: 'Indigenous' },
  { inspiration: 'Sitting Bull', origin: 'Lakota (historical)', mod: 'sit', head: 'bull', meaning: 'Sitting Bull', domain: 'Indigenous' },
  { inspiration: 'Red Cloud', origin: 'Lakota (historical)', mod: 'red', head: 'cloud', meaning: 'Red Cloud', domain: 'Indigenous' },
  { inspiration: 'Black Elk', origin: 'Lakota (historical)', mod: 'black', head: 'deer', meaning: 'Black Elk', domain: 'Indigenous' },
  { inspiration: 'Black Hawk', origin: 'Sauk (historical)', mod: 'black', head: 'hawk', meaning: 'Black Hawk', domain: 'Indigenous' },
  { inspiration: 'Lone Wolf', origin: 'Kiowa (historical)', mod: 'one', head: 'wolf', meaning: 'Lone Wolf', domain: 'Indigenous' },
  { inspiration: 'Standing Bear', origin: 'Ponca (historical)', mod: 'stand', head: 'bear', meaning: 'Standing Bear', domain: 'Indigenous' },
  { inspiration: 'Morning Star', origin: 'Cheyenne (historical)', mod: 'morning', head: 'star', meaning: 'Morning Star', domain: 'Indigenous' },
  { inspiration: 'Two Moons', origin: 'Cheyenne (historical)', mod: 'two', head: 'moon', meaning: 'Two Moons', domain: 'Indigenous' },
  { inspiration: 'White Swan', origin: 'Crow (historical)', mod: 'white', head: 'swan', meaning: 'White Swan', domain: 'Indigenous' },
  { inspiration: 'Little Turtle', origin: 'Miami (historical)', mod: 'small', head: 'turtle', meaning: 'Little Turtle', domain: 'Indigenous' },
  { inspiration: 'Rain in the Face', origin: 'Lakota (historical)', mod: 'rain', head: 'face', meaning: 'Rain Face', domain: 'Indigenous' },
  { inspiration: 'Touch the Clouds', origin: 'Lakota (historical)', mod: 'touch', head: 'cloud', meaning: 'Touch Cloud', domain: 'Indigenous' },
  { inspiration: 'Silent Wolf', origin: 'Indigenous imagery', mod: 'silent', head: 'wolf', meaning: 'Silent Wolf', domain: 'Indigenous' },
  { inspiration: 'Calm River', origin: 'Nature', mod: 'calm', head: 'river', meaning: 'Calm River', domain: 'Nature' },
  { inspiration: 'Bright Star', origin: 'Nature', mod: 'bright', head: 'star', meaning: 'Bright Star', domain: 'Nature' },
  { inspiration: 'Alexander', origin: 'Greek etymology', mod: 'brave', head: 'guard', meaning: 'Brave Guard', domain: 'Greek' },
  { inspiration: 'Sophia', origin: 'Greek etymology', mod: 'clear', head: 'mind', meaning: 'Clear Mind', domain: 'Greek' },
  { inspiration: 'Luna', origin: 'Latin etymology', mod: 'silver', head: 'moon', meaning: 'Silver Moon', domain: 'Latin' },
  { inspiration: 'Ethan', origin: 'Hebrew etymology', mod: 'firm', head: 'stone', meaning: 'Firm Stone', domain: 'Hebrew' },
  { inspiration: 'Maya', origin: 'Hebrew/Sanskrit etymology', mod: 'clear', head: 'water', meaning: 'Clear Water', domain: 'Hebrew' },
  { inspiration: 'Leo', origin: 'Latin etymology', mod: 'bold', head: 'lion', meaning: 'Bold Lion', domain: 'Latin' },
  { inspiration: 'Aurora', origin: 'Latin etymology', mod: 'red', head: 'dawn', meaning: 'Red Dawn', domain: 'Latin' },
  { inspiration: 'Asher', origin: 'Hebrew etymology', mod: 'glad', head: 'heart', meaning: 'Glad Heart', domain: 'Hebrew' },
  { inspiration: 'Nadia', origin: 'Slavic/Arabic etymology', mod: 'morning', head: 'hope', meaning: 'Morning Hope', domain: 'Arabic' },
  { inspiration: 'Sora', origin: 'Japanese etymology', mod: 'open', head: 'sky', meaning: 'Open Sky', domain: 'East Asian' },
  { inspiration: 'Kai', origin: 'Hawaiian etymology', mod: 'deep', head: 'sea', meaning: 'Deep Sea', domain: 'Polynesian' },
  { inspiration: 'Moana', origin: 'Polynesian etymology', mod: 'wide', head: 'sea', meaning: 'Wide Sea', domain: 'Polynesian' },
  { inspiration: 'Tariq', origin: 'Arabic etymology', mod: 'dawn', head: 'star', meaning: 'Dawn Star', domain: 'Arabic' },
  { inspiration: 'Layla', origin: 'Arabic etymology', mod: 'calm', head: 'night', meaning: 'Calm Night', domain: 'Arabic' },
  { inspiration: 'Noor', origin: 'Arabic etymology', mod: 'pure', head: 'light', meaning: 'Pure Light', domain: 'Arabic' },
  { inspiration: 'Kiran', origin: 'Sanskrit etymology', mod: 'sun', head: 'ray', meaning: 'Sun Ray', domain: 'Sanskrit' },
  { inspiration: 'Bodhi', origin: 'Sanskrit etymology', mod: 'wake', head: 'mind', meaning: 'Awake Mind', domain: 'Sanskrit' },
  { inspiration: 'Mei', origin: 'Chinese etymology', mod: 'plum', head: 'flower', meaning: 'Plum Flower', domain: 'Chinese' },
  { inspiration: 'Yuki', origin: 'Japanese etymology', mod: 'white', head: 'snow', meaning: 'White Snow', domain: 'East Asian' },
  { inspiration: 'Bjorn', origin: 'Norse etymology', mod: 'brown', head: 'bear', meaning: 'Brown Bear', domain: 'Norse' },
  { inspiration: 'Clara', origin: 'Latin etymology', mod: 'clear', head: 'light', meaning: 'Clear Light', domain: 'Latin' },
  { inspiration: 'Paloma', origin: 'Spanish etymology', mod: 'white', head: 'dove', meaning: 'White Dove', domain: 'Latin' },
  { inspiration: 'Noah', origin: 'Hebrew etymology', mod: 'calm', head: 'rest', meaning: 'Calm Rest', domain: 'Hebrew' },
  { inspiration: 'David', origin: 'Hebrew etymology', mod: 'warm', head: 'love', meaning: 'Warm Love', domain: 'Hebrew' },
  { inspiration: 'Hannah', origin: 'Hebrew etymology', mod: 'kind', head: 'gift', meaning: 'Kind Gift', domain: 'Hebrew' },
  { inspiration: 'Amani', origin: 'Swahili etymology', mod: 'still', head: 'peace', meaning: 'Still Peace', domain: 'African' },
  { inspiration: 'Imani', origin: 'Swahili etymology', mod: 'true', head: 'faith', meaning: 'True Faith', domain: 'African' },
  { inspiration: 'Aroha', origin: 'Maori etymology', mod: 'deep', head: 'love', meaning: 'Deep Love', domain: 'Polynesian' },
]

function shortFamily(raw: string): string {
  const s = raw.toLowerCase()
  if (s.includes('indigenous')) return 'Indigenous'
  if (s.includes('hebrew')) return 'Hebrew'
  if (s.includes('sanskrit')) return 'Sanskrit'
  if (s.includes('chinese')) return 'Chinese'
  if (s.includes('arabic')) return 'Arabic'
  if (s.includes('latin')) return 'Latin'
  if (s.includes('greek')) return 'Greek'
  return raw || 'Nature'
}

function mapWordToBase(raw: string, vocab: Vocab): string | null {
  const w = raw.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return null
  if (vocab.byConcept.has(w)) return w
  const mapped = POETIC_MAP[w]
  if (mapped && vocab.byConcept.has(mapped)) return mapped
  const resolved = resolveSingleWord(w, vocab)
  if (resolved && vocab.byConcept.has(resolved)) return resolved
  // Singularize simple -s/-es
  if (w.endsWith('s') && w.length > 3) {
    const sing = w.slice(0, -1)
    if (vocab.byConcept.has(sing)) return sing
    if (POETIC_MAP[sing] && vocab.byConcept.has(POETIC_MAP[sing] as string)) return POETIC_MAP[sing] as string
  }
  return null
}

/** Extract clean 2-base concept pair from an English poetic or historical name phrase. */
function phraseToTwoBases(phrase: string, vocab: Vocab): [string, string] | null {
  // Trim trailing prepositional flourishes (`of the Far Mountain`, `in Stillness`, `by the Sea`)
  const core = phrase
    .replace(/\s+(of|in|on|by|from|under|above|at|with|through|across|beyond)\s+.*$/i, '')
    .trim()

  const tokens = core
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(w => w && !['the', 'a', 'an', 'his', 'her', 'its', 'my', 'our', 'their', 'and'].includes(w))

  // Handle hyphenated modifiers like `laurel-crowned X` or `clear-eyed X` by taking first + last meaningful base
  if (tokens.length < 2) return null

  const firstRaw = tokens[0] as string
  const lastRaw = tokens[tokens.length - 1] as string
  let mod = mapWordToBase(firstRaw, vocab)
  let head = mapWordToBase(lastRaw, vocab)

  // If 3 tokens like `sun born eagle` or `star lit river`, try [0]+[2], else [1]+[2]
  if ((!mod || !head) && tokens.length === 3) {
    mod = mod ?? mapWordToBase(tokens[1] as string, vocab)
    head = head ?? mapWordToBase(tokens[2] as string, vocab)
  }

  if (!mod || !head) return null
  if (mod === head) return null // Reject tautologies like `Jade Jade` or `Laurel-crowned Laurel`
  return [mod, head]
}

const titleCase = (w: string): string => w.slice(0, 1).toUpperCase() + w.slice(1)

/** Fallback balanced nature/virtue pools to complete any remaining slots up to 2,000. */
const FALLBACK_DOMAINS = [
  {
    domain: 'Sky',
    origin: 'Sky and Light',
    modifiers: ['bright', 'clear', 'gold', 'silver', 'warm', 'cool', 'pure', 'high', 'deep', 'pale', 'soft', 'still', 'calm', 'fast', 'wild', 'first', 'early', 'north', 'south', 'east', 'west', 'red', 'blue', 'white', 'quiet', 'open', 'wide', 'far', 'new', 'old', 'free', 'bold', 'true', 'morning', 'evening', 'winter', 'summer', 'spring', 'autumn', 'dawn', 'dusk'],
    heads: ['star', 'sun', 'moon', 'sky', 'cloud', 'wind', 'rain', 'snow', 'mist', 'dew', 'frost', 'storm', 'thunder', 'spark', 'flame', 'ray', 'glow', 'light', 'dawn', 'dusk', 'night', 'day', 'shadow', 'fire', 'arch'],
  },
  {
    domain: 'Land',
    origin: 'Water and Land',
    modifiers: ['calm', 'clear', 'deep', 'wide', 'high', 'still', 'fast', 'cold', 'warm', 'bright', 'dark', 'green', 'blue', 'white', 'red', 'gold', 'silver', 'grey', 'black', 'firm', 'solid', 'smooth', 'sharp', 'long', 'far', 'quiet', 'wild', 'open', 'old', 'new', 'pure', 'north', 'south', 'east', 'west'],
    heads: ['river', 'stream', 'spring', 'lake', 'sea', 'wave', 'tide', 'shore', 'bay', 'island', 'mountain', 'hill', 'peak', 'cliff', 'valley', 'field', 'plain', 'cave', 'stone', 'rock', 'gem', 'sand', 'earth', 'ice', 'canyon'],
  },
  {
    domain: 'Animal',
    origin: 'Animal and Totem',
    modifiers: ['wild', 'fast', 'silent', 'bold', 'brave', 'wise', 'calm', 'still', 'free', 'keen', 'quick', 'strong', 'fierce', 'kind', 'proud', 'young', 'old', 'big', 'small', 'red', 'white', 'black', 'grey', 'brown', 'gold', 'silver', 'blue', 'bright', 'dark', 'dawn', 'night', 'morning', 'winter', 'spring', 'north', 'south'],
    heads: ['wolf', 'bear', 'horse', 'deer', 'fox', 'lion', 'tiger', 'beaver', 'rabbit', 'whale', 'dolphin', 'seal', 'salmon', 'turtle', 'hawk', 'eagle', 'owl', 'raven', 'crow', 'swan', 'dove', 'bird', 'bull', 'ram', 'cat', 'fish', 'frog', 'bee', 'butterfly', 'moth'],
  },
  {
    domain: 'Plant',
    origin: 'Tree and Flower',
    modifiers: ['green', 'gold', 'silver', 'white', 'red', 'blue', 'bright', 'pale', 'soft', 'sweet', 'wild', 'old', 'young', 'new', 'early', 'spring', 'summer', 'autumn', 'winter', 'morning', 'evening', 'dawn', 'night', 'sun', 'moon', 'star', 'rain', 'dew', 'mist', 'snow', 'frost', 'wind', 'calm', 'quiet', 'fair', 'pure', 'warm'],
    heads: ['oak', 'pine', 'willow', 'maple', 'ash', 'holly', 'ivy', 'fern', 'moss', 'reed', 'bamboo', 'lily', 'rose', 'iris', 'daisy', 'clover', 'sage', 'mint', 'olive', 'plum', 'peach', 'apple', 'cherry', 'berry', 'acorn', 'seed', 'leaf', 'branch', 'root', 'flower', 'grass', 'tree', 'forest', 'wood', 'herb', 'vine', 'thorn', 'bark'],
  },
  {
    domain: 'Virtue',
    origin: 'Virtue and Craft',
    modifiers: ['true', 'clear', 'bright', 'calm', 'still', 'warm', 'kind', 'wise', 'bold', 'brave', 'strong', 'firm', 'fair', 'pure', 'free', 'glad', 'sweet', 'deep', 'high', 'open', 'good', 'quiet', 'keen', 'fast', 'steady', 'just', 'safe', 'whole', 'fresh', 'young', 'old', 'first', 'dawn', 'morning', 'sun', 'moon', 'star', 'fire', 'wind', 'stone', 'gold', 'silver'],
    heads: ['heart', 'mind', 'spirit', 'soul', 'voice', 'sing', 'rhythm', 'drum', 'bell', 'flute', 'harp', 'dream', 'hope', 'peace', 'joy', 'grace', 'trust', 'faith', 'strength', 'wisdom', 'honor', 'friend', 'kin', 'guide', 'guard', 'path', 'trail', 'bridge', 'home', 'crown', 'shield', 'arrow', 'spear', 'sail', 'lamp', 'key', 'gift', 'light', 'word', 'craft', 'wing', 'rest', 'love', 'luck', 'life'],
  },
]

function main(): void {
  const commit = process.argv.includes('--commit')
  const vocab = loadVocab()
  const baseForms = new Map<string, string>(
    [...vocab.byConcept.entries()].map(([concept, entry]) => [concept, entry.form]),
  )

  const rows: NameRow[] = []
  const seenGloss = new Set<string>()
  const seenTune = new Set<string>()

  const tryAdd = (input: {
    mod: string
    head: string
    meaning: string
    domain: string
    inspiration: string
    origin: string
  }): boolean => {
    if (input.mod === input.head) return false
    const modForm = baseForms.get(input.mod)
    const headForm = baseForms.get(input.head)
    if (!modForm || !headForm) return false
    const gloss = `${input.mod}+${input.head}-a`
    if (seenGloss.has(gloss)) return false

    const spelled = vocab.spellTune([input.mod, input.head])
    if (!spelled.unambiguous || !spelled.form) return false

    const tuneName = `${spelled.form}a`
    if (seenTune.has(tuneName)) return false

    const joinerUsed = spelled.form.length > modForm.length + headForm.length
    seenGloss.add(gloss)
    seenTune.add(tuneName)
    rows.push({
      rank: String(rows.length + 1),
      gloss,
      tune_stem: spelled.form,
      tune_name: tuneName,
      meaning: input.meaning,
      domain: input.domain,
      inspiration: input.inspiration,
      origin: input.origin,
      unambiguous: '1',
      joiner: joinerUsed ? '1' : '0',
    })
    return true
  }

  // Layer 1: Curated world etymology & iconic Indigenous anchors
  let anchorCount = 0
  for (const a of ANCHORS) {
    if (tryAdd(a)) anchorCount += 1
  }

  // Layer 2: Historically recorded Indigenous-style names from `source/name-list.md`
  let historicalCount = 0
  if (fs.existsSync(HISTORICAL_MD)) {
    const mdLines = fs.readFileSync(HISTORICAL_MD, 'utf8').split('\n')
    for (const line of mdLines) {
      const m = line.match(/^\d+\.\s+(.+)$/)
      if (!m) continue
      const rawName = (m[1] as string).trim()
      const pair = phraseToTwoBases(rawName, vocab)
      if (!pair) continue
      const [mod, head] = pair
      if (
        tryAdd({
          mod,
          head,
          meaning: rawName,
          domain: 'Indigenous',
          inspiration: rawName,
          origin: 'Historical Indigenous list (name-list.md)',
        })
      ) {
        historicalCount += 1
      }
    }
  }

  // Layer 3: All 7 poetic imagery families from `source/poetic-compound-names-2000.csv` (round-robined evenly!)
  let poeticCount = 0
  if (fs.existsSync(POETIC_CSV)) {
    const poeticRows = readCsv<Record<string, string>>(POETIC_CSV)
    const buckets = new Map<string, Array<{ rawName: string; family: string; mod: string; head: string; score: number }>>()

    for (const r of poeticRows) {
      const rawName = (r['Coined name'] ?? '').trim()
      const familyRaw = (r['Inspiration family'] ?? '').trim()
      if (!rawName) continue
      const pair = phraseToTwoBases(rawName, vocab)
      if (!pair) continue
      const [mod, head] = pair
      const modForm = baseForms.get(mod)
      const headForm = baseForms.get(head)
      if (!modForm || !headForm) continue
      const spelled = vocab.spellTune([mod, head])
      if (!spelled.unambiguous || !spelled.form) continue
      const joinerUsed = spelled.form.length > modForm.length + headForm.length
      // Prefer pure 2-word original names without trimmed `of the ...` suffixes and clean zero-joiner forms
      const isPureTwoWord = !/\s+(of|in|on|by|from|under|above|at)\s+/i.test(rawName)
      const score = (isPureTwoWord ? 4 : 0) + (joinerUsed ? 0 : 2.5) + Math.max(0, 9 - (modForm.length + headForm.length))
      const fam = shortFamily(familyRaw)
      if (!buckets.has(fam)) buckets.set(fam, [])
      buckets.get(fam)?.push({ rawName, family: fam, mod, head, score })
    }

    for (const list of buckets.values()) {
      list.sort((a, b) => b.score - a.score || a.rawName.localeCompare(b.rawName))
    }

    const families = [...buckets.keys()]
    const cursors = new Map(families.map(f => [f, 0]))
    const modCap = new Map<string, number>()
    const headCap = new Map<string, number>()
    for (const r of rows) {
      const [m, h] = r.gloss.replace(/-a$/, '').split('+')
      if (m) modCap.set(m, (modCap.get(m) ?? 0) + 1)
      if (h) headCap.set(h, (headCap.get(h) ?? 0) + 1)
    }

    for (const [maxMod, maxHead] of [
      [18, 22],
      [35, 45],
      [999, 999],
    ]) {
      let progressed = true
      while (rows.length < TARGET_COUNT && progressed) {
        progressed = false
        for (const fam of families) {
          if (rows.length >= TARGET_COUNT) break
          const list = buckets.get(fam) ?? []
          let idx = cursors.get(fam) ?? 0
          while (idx < list.length) {
            const item = list[idx] as (typeof list)[number]
            idx += 1
            if ((modCap.get(item.mod) ?? 0) >= maxMod) continue
            if ((headCap.get(item.head) ?? 0) >= maxHead) continue
            if (
              tryAdd({
                mod: item.mod,
                head: item.head,
                meaning: `${titleCase(item.mod)} ${titleCase(item.head)}`,
                domain: item.family,
                inspiration: item.rawName,
                origin: `${item.family} poetic imagery (poetic-compound-names-2000)`,
              })
            ) {
              modCap.set(item.mod, (modCap.get(item.mod) ?? 0) + 1)
              headCap.set(item.head, (headCap.get(item.head) ?? 0) + 1)
              poeticCount += 1
              progressed = true
              break
            }
          }
          cursors.set(fam, idx)
        }
      }
      for (const fam of families) cursors.set(fam, 0)
    }
  }

  // Layer 4: Balanced nature/virtue fill to reach exactly 2,000 if deduplication left slots open
  let fallbackCount = 0
  if (rows.length < TARGET_COUNT) {
    const modCap = new Map<string, number>()
    const headCap = new Map<string, number>()
    for (const r of rows) {
      const [m, h] = r.gloss.replace(/-a$/, '').split('+')
      if (m) modCap.set(m, (modCap.get(m) ?? 0) + 1)
      if (h) headCap.set(h, (headCap.get(h) ?? 0) + 1)
    }

    const pools = FALLBACK_DOMAINS.map(spec => {
      const mods = [...new Set(spec.modifiers.filter(m => baseForms.has(m)))]
      const heads = [...new Set(spec.heads.filter(h => baseForms.has(h)))]
      const cands: Array<{ mod: string; head: string; domain: string; origin: string; score: number }> = []
      for (let mi = 0; mi < mods.length; mi++) {
        const mod = mods[mi] as string
        const mf = baseForms.get(mod) as string
        for (let hi = 0; hi < heads.length; hi++) {
          const head = heads[hi] as string
          if (mod === head || seenGloss.has(`${mod}+${head}-a`)) continue
          const hf = baseForms.get(head) as string
          const spelled = vocab.spellTune([mod, head])
          if (!spelled.unambiguous || !spelled.form) continue
          const joinBonus = spelled.form.length > mf.length + hf.length ? 0 : 2.5
          const score = Math.max(0, 10 - (mf.length + hf.length)) + joinBonus + (1 - mi / mods.length) * 3 + (1 - hi / heads.length) * 3
          cands.push({ mod, head, domain: spec.domain, origin: spec.origin, score })
        }
      }
      cands.sort((a, b) => b.score - a.score || a.mod.localeCompare(b.mod) || a.head.localeCompare(b.head))
      return { domain: spec.domain, cands, idx: 0 }
    })

    let progressed = true
    while (rows.length < TARGET_COUNT && progressed) {
      progressed = false
      for (const p of pools) {
        if (rows.length >= TARGET_COUNT) break
        while (p.idx < p.cands.length) {
          const c = p.cands[p.idx] as (typeof p.cands)[number]
          p.idx += 1
          if ((headCap.get(c.head) ?? 0) >= 24) continue
          if ((modCap.get(c.mod) ?? 0) >= 30) continue
          if (
            tryAdd({
              mod: c.mod,
              head: c.head,
              meaning: `${titleCase(c.mod)} ${titleCase(c.head)}`,
              domain: c.domain,
              inspiration: '',
              origin: c.origin,
            })
          ) {
            headCap.set(c.head, (headCap.get(c.head) ?? 0) + 1)
            modCap.set(c.mod, (modCap.get(c.mod) ?? 0) + 1)
            fallbackCount += 1
            progressed = true
            break
          }
        }
      }
    }
  }

  const byDomain = new Map<string, number>()
  let joinerCount = 0
  for (const r of rows) {
    byDomain.set(r.domain, (byDomain.get(r.domain) ?? 0) + 1)
    if (r.joiner === '1') joinerCount += 1
  }

  console.log(`TUNE v24 BOOTSTRAPPING NAMES`)
  console.log(`  total generated   ${rows.length} (target ${TARGET_COUNT})`)
  console.log(`  curated anchors   ${anchorCount}`)
  console.log(`  historical list   ${historicalCount} (from source/name-list.md)`)
  console.log(`  poetic catalog    ${poeticCount} (from source/poetic-compound-names-2000.csv)`)
  console.log(`  balanced fill     ${fallbackCount}`)
  console.log(`  unambiguous v24   ${rows.length}/${rows.length} (100.0%)`)
  console.log(`  distinct stems    ${seenTune.size}`)
  console.log(`  zero-joiner clean ${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)`)
  console.log(`  by family         ${[...byDomain.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  ')}`)

  if (!commit) {
    console.log('\nreport only: pass --commit to write names.csv and report.md')
    return
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const csvPath = path.join(OUT_DIR, 'names.csv')
  writeCsv(
    csvPath,
    ['rank', 'gloss', 'tune_stem', 'tune_name', 'meaning', 'domain', 'inspiration', 'origin', 'unambiguous', 'joiner'],
    rows,
  )

  const sampleByFamily = (fam: string, limit: number) =>
    rows.filter(r => r.domain === fam).slice(0, limit)

  const report = [
    '# Tune v24 Bootstrapping Names (2,000 Meaningful Compounds)',
    '',
    'Proper names in Tune are never foreign transliterations (`Johna`). Every name is a meaningful two-root Tune compound ending in `-a`, verified 100% unambiguous under the v24 seam and pair-doubt rules across the full 3,739-base lexicon.',
    '',
    '## Sources Captured',
    '',
    '- `note/project/tune/naming/source/name-list.md` (100 historically recorded Indigenous-style names)',
    '- `note/project/tune/naming/source/poetic_compound_names_2000.xlsx` & `poetic-compound-names-2000.csv` (2,000 poetic compound names across 7 world literary/imagery families)',
    '- Curated etymologies of world given names (Lakota, Greek, Latin, Hebrew, Sanskrit, Chinese, Japanese, Arabic, Norse, Swahili, Polynesian)',
    '',
    '## Summary',
    '',
    `- Total names: **${rows.length}** (target ${TARGET_COUNT})`,
    `- Curated world-name & iconic anchors: **${anchorCount}**`,
    `- Historical Indigenous-style inspirations (\`name-list.md\`): **${historicalCount}**`,
    `- Poetic catalog inspirations (\`poetic-compound-names-2000.csv\`): **${poeticCount}**`,
    `- Balanced nature/virtue fill: **${fallbackCount}**`,
    `- Unambiguous v24 spellings: **${rows.length}/${rows.length} (100.0%)**`,
    `- Distinct Tune stems: **${seenTune.size}** (0 duplicates, 0 tautologies)`,
    `- Direct cluster join (zero joiner consonant): **${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)**`,
    `- Family breakdown: ${[...byDomain.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `\`${k}\` (${v})`).join(', ')}`,
    '',
    '## Sample Names Across Inspiration Families',
    '',
    '| Family | Tune | Gloss | Meaning | Inspiration |',
    '| --- | --- | --- | --- | --- |',
    ...['Indigenous', 'Hebrew', 'Sanskrit', 'Chinese', 'Arabic', 'Latin', 'Greek']
      .flatMap(fam => sampleByFamily(fam, 6))
      .map(r => `| ${r.domain} | \`${r.tune_name}\` | \`${r.gloss}\` | ${r.meaning} | ${r.inspiration || r.origin} |`),
    '',
    '## Full Dataset',
    '',
    'All 2,000 rows are stored in `names.csv` beside this report.',
    '',
  ].join('\n')

  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), report, 'utf8')
  console.log(`\nwrote ${csvPath} and ${path.join(OUT_DIR, 'report.md')}`)
}

main()
