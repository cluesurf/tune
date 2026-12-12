/**
 * TUNE v24 BOOTSTRAPPING NAMES GENERATOR (2,000 MEANINGFUL 2-WORD NAMES).
 *
 * Tune never transliterates foreign proper nouns (`Johna`, `Marya`). Every
 * personal name is a meaningful Tune compound (Native American, nature, and
 * cross-cultural poetic imagery traditions), carrying `-a` as an object term
 * (`wild+horse-a`, `calm+river-a`, `bright+star-a`).
 *
 * Ingests all archived source files under `note/project/tune/naming/source/`
 * in strict authority order (real attested names first, coined imagery last):
 *   1. `real-names-2000.csv` (2,000 real, source-attested personal names across
 *      66 languages and traditions with literal etymologies)
 *   2. `name-list.md` (100 historically recorded Indigenous-style names)
 *   3. Curated world-name etymology anchors
 *   4. `poetic-compound-names-2000.csv` (2,000 coined compound inspirations
 *      across 7 poetic imagery families, tagged `coined_poetic`)
 *
 * Writes both:
 *   - `real-names-tune.csv`: Tune v24 translations of all mappable real
 *     source-attested names (both 2-root compounds and 1-root real names)
 *   - `names.csv` & `report.md`: 2,000 distinct, non-tautological, 100.0%
 *     v24-unambiguous 2-root Tune bootstrapping names with explicit `source_kind`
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
  source_kind: string
  inspiration: string
  origin: string
  unambiguous: string
  joiner: string
}

type RealNameRow = {
  source_rank: string
  attested_name: string
  language: string
  literal_gloss: string
  tune_roots: string
  gloss: string
  tune_stem: string
  tune_name: string
  unambiguous: string
  joiner: string
  source_url: string
}

const TARGET_COUNT = 2000
const SOURCE_DIR = path.join(NAMING_DIR, 'source')
const OUT_DIR = path.join(NAMING_DIR, 'run', 'bootstrapping-names')
const REAL_CSV = path.join(SOURCE_DIR, 'real-names-2000.csv')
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
  // Real attested world-name etymology roots
  live: 'life',
  gracious: 'kind',
  graced: 'grace',
  lord: 'chief',
  ruler: 'chief',
  prince: 'chief',
  princess: 'chief',
  lady: 'chief',
  royal: 'chief',
  yahweh: 'god',
  deity: 'god',
  goddess: 'god',
  divine: 'god',
  victory: 'win',
  victor: 'win',
  gift: 'give',
  given: 'give',
  beautiful: 'fair',
  beauty: 'fair',
  handsome: 'fair',
  famous: 'fame',
  glory: 'bright',
  glorious: 'bright',
  servant: 'serve',
  exalted: 'high',
  descendant: 'child',
  offspring: 'child',
  elf: 'spirit',
  clearing: 'field',
  lea: 'field',
  moor: 'field',
  woodland: 'forest',
  riches: 'rich',
  wealth: 'rich',
  wealthy: 'rich',
  strength: 'strong',
  powerful: 'strong',
  defender: 'guard',
  protector: 'guard',
  protection: 'guard',
  guardian: 'guard',
  warrior: 'fight',
  fighter: 'fight',
  advice: 'wise',
  counsel: 'wise',
  wisdom: 'wise',
  enclosure: 'fort',
  fortress: 'fort',
  stronghold: 'fort',
  settlement: 'town',
  village: 'town',
  immortal: 'ever',
  messenger: 'send',
  farmer: 'farm',
  cauldron: 'pot',
  chaste: 'pure',
  helper: 'help',
  gazelle: 'deer',
  roe: 'deer',
  fawn: 'deer',
  ewe: 'sheep',
  daring: 'bold',
  fortunate: 'luck',
  lucky: 'luck',
  condor: 'bird',
  ptarmigan: 'bird',
  hen: 'bird',
  jaguar: 'cat',
  leader: 'lead',
  salvation: 'save',
  savior: 'save',
  pleasantness: 'sweet',
  pleasant: 'sweet',
  haired: 'hair',
  swimming: 'swim',
  raiding: 'raid',
  remembered: 'mind',
  lover: 'love',
  loving: 'love',
  devoted: 'true',
  mankind: 'person',
  people: 'person',
  men: 'person',
  humans: 'person',
  human: 'person',
  blossom: 'flower',
  lily: 'flower',
  wreath: 'leaf',
  oakwood: 'oak',
  brooklet: 'stream',
  mountainous: 'mountain',
  brightly: 'bright',
  swiftly: 'fast',
  sweetly: 'sweet',
  first: 'one',
  playful: 'play',
  protect: 'guard',
  protects: 'guard',
  protected: 'guard',
  defend: 'guard',
  defends: 'guard',
  clever: 'wise',
  understand: 'know',
}

/** Solid English compound glosses that unpack directly into two Tune v24 bases. */
const COMPOUND_WORD_SPLITS: Record<string, [string, string]> = {
  snowflake: ['snow', 'flake'],
  cornstalk: ['corn', 'stalk'],
  bowstring: ['bow', 'string'],
  sunshine: ['sun', 'shine'],
  sunbeam: ['sun', 'ray'],
  sunflower: ['sun', 'flower'],
  moonlight: ['moon', 'light'],
  starlight: ['star', 'light'],
  daybreak: ['day', 'break'],
  waterfall: ['water', 'fall'],
  wildflower: ['wild', 'flower'],
  songbird: ['sing', 'bird'],
  warhorse: ['battle', 'horse'],
  homestead: ['home', 'place'],
  nobleman: ['high', 'person'],
  horseman: ['horse', 'person'],
  woodland: ['forest', 'land'],
  cowberry: ['red', 'berry'],
  lingonberry: ['red', 'berry'],
  blackbird: ['black', 'bird'],
  bluebird: ['blue', 'bird'],
  firefly: ['fire', 'fly'],
  thunderbolt: ['thunder', 'bolt'],
  peacemaker: ['peace', 'make'],
  godsend: ['god', 'send'],
  almighty: ['all', 'strong'],
  evergreen: ['ever', 'green'],
  firstborn: ['one', 'birth'],
  newborn: ['new', 'birth'],
  seafarer: ['sea', 'travel'],
  wayfarer: ['way', 'travel'],
  shepherd: ['sheep', 'guard'],
  blacksmith: ['iron', 'make'],
  goldsmith: ['gold', 'make'],
  sunlight: ['sun', 'light'],
  firelight: ['fire', 'light'],
  raindrop: ['rain', 'drop'],
  dewdrop: ['dew', 'drop'],
  springtime: ['spring', 'time'],
  nightfall: ['night', 'fall'],
  daylight: ['day', 'light'],
  hillside: ['hill', 'side'],
  riverside: ['river', 'side'],
  seashore: ['sea', 'shore'],
}

const GLOSS_STOP = new Set([
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'for', 'from', 'by', 'with',
  'and', 'or', 'is', 'are', 'be', 'was', 'were', 'has', 'have', 'had', 'shall',
  'will', 'may', 'can', 'could', 'would', 'should', 'who', 'that', 'which', 'as',
  'he', 'she', 'it', 'they', 'his', 'her', 'its', 'my', 'our', 'their', 'him',
  'them', 'this', 'these', 'those', 'into', 'away', 'out', 'about', 'through',
  'along', 'over', 'under', 'just', 'there', 'here', 'very', 'much', 'like',
  'kind', 'type', 'sort', 'one', 'ones', 'someone', 'something', 'pertaining',
  'belonging', 'related', 'derived', 'forming', 'inhabitant', 'literally',
  'diminutive', 'feminine', 'masculine', 'ess', 'suffix', 'prefix',
])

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

/**
 * Parse a real source-attested literal gloss into either a genuine 2-root
 * compound (`{ kind: 'two', mod, head }`) or a 1-root concept (`{ kind: 'one', base }`).
 *
 * Semicolons (`eagle; power`, `battle; wolf`, `sacred; name`) represent distinct
 * etymological components; commas (`hawk, falcon`) represent alternative glosses
 * for a single component and are NEVER joined into a compound.
 */
function parseRealGloss(
  rawGloss: string,
  vocab: Vocab,
): { kind: 'two'; mod: string; head: string } | { kind: 'one'; base: string } | null {
  const cleaned = rawGloss.replace(/\([^)]*\)/g, ' ').replace(/["'`]/g, '').trim()
  if (!cleaned) return null

  const firstMappedIn = (fragment: string): string | null => {
    const primary = (fragment.split(',')[0] ?? '').trim()
    const words = primary.toLowerCase().match(/[a-z]+/g) ?? []
    for (const w of words) {
      if (GLOSS_STOP.has(w) || w.length < 2) continue
      const mapped = mapWordToBase(w, vocab)
      if (mapped) return mapped
    }
    return null
  }

  // Helper for a single clause (no semicolons)
  const parseClause = (clause: string): { kind: 'two'; mod: string; head: string } | { kind: 'one'; base: string } | null => {
    const primary = ((clause.split(',')[0] ?? '').split(/\s+or\s+/i)[0] ?? '').trim()
    if (!primary) return null

    // 1. Check `A of (the) B` -> Tune head-final [B, A] (`eagle of the sun` -> `sun+eagle`, `father of light` -> `light+father`)
    const ofMatch = primary.match(/^(.+?)\s+of\s+(?:the\s+)?(.+)$/i)
    if (ofMatch) {
      const a = firstMappedIn(ofMatch[1] as string)
      const b = firstMappedIn(ofMatch[2] as string)
      if (a && b && a !== b) return { kind: 'two', mod: b, head: a }
    }

    // 2. Check `devoted to X` / `beloved by X` / `gift from X` -> [X, pred]
    const prepMatch = primary.match(/^(.+?)\s+(?:to|from|by)\s+(?:the\s+)?(.+)$/i)
    if (prepMatch) {
      const a = firstMappedIn(prepMatch[1] as string)
      const b = firstMappedIn(prepMatch[2] as string)
      if (a && b && a !== b) return { kind: 'two', mod: b, head: a }
    }

    const rawWords = primary.toLowerCase().match(/[a-z]+/g) ?? []
    // 3. Check solid English compounds (`snowflake`, `cornstalk`, `bowstring`)
    for (const w of rawWords) {
      const split = COMPOUND_WORD_SPLITS[w]
      if (split && vocab.byConcept.has(split[0]) && vocab.byConcept.has(split[1])) {
        return { kind: 'two', mod: split[0], head: split[1] }
      }
    }

    // 4. Map meaningful tokens inside the single clause
    const mapped: string[] = []
    for (const w of rawWords) {
      if (GLOSS_STOP.has(w) || w.length < 2) continue
      const b = mapWordToBase(w, vocab)
      if (b && !mapped.includes(b)) mapped.push(b)
    }

    if (mapped.length >= 2) {
      return { kind: 'two', mod: mapped[0] as string, head: mapped[mapped.length - 1] as string }
    }
    if (mapped.length === 1) {
      return { kind: 'one', base: mapped[0] as string }
    }
    return null
  }

  const semiParts = cleaned
    .split(';')
    .map(s => s.trim())
    .filter(s => s && !/^-[a-z]+$/i.test(s) && !/^(diminutive|feminine|masculine|suffix|prefix)/i.test(s))

  // First try the leading clause if it's already a complete 2-root phrase (e.g. `father of light; father; light`)
  if (semiParts.length > 0) {
    const firstParsed = parseClause(semiParts[0] as string)
    if (firstParsed?.kind === 'two') return firstParsed
  }

  // Otherwise combine distinct etymological components across semicolon parts (`eagle; power`, `battle; wolf`, `sacred; name`)
  if (semiParts.length >= 2) {
    const parts: string[] = []
    for (const seg of semiParts) {
      const b = firstMappedIn(seg)
      if (b && !parts.includes(b)) parts.push(b)
    }
    if (parts.length >= 2) {
      return { kind: 'two', mod: parts[0] as string, head: parts[1] as string }
    }
  }

  // Fallback: single-clause parse across first non-affix segment
  for (const seg of semiParts) {
    const parsed = parseClause(seg)
    if (parsed) return parsed
  }

  return null
}

function realFamily(lang: string): string {
  const s = lang.toLowerCase()
  if (s.includes('latin') || s.includes('italian') || s.includes('spanish') || s.includes('french') || s.includes('portuguese') || s.includes('romanian')) return 'Latin'
  if (s.includes('greek')) return 'Greek'
  if (s.includes('hebrew') || s.includes('aramaic')) return 'Hebrew'
  if (s.includes('arabic') || s.includes('persian') || s.includes('turkish')) return 'Arabic'
  if (s.includes('sanskrit') || s.includes('hindi') || s.includes('pali')) return 'Sanskrit'
  if (s.includes('chinese') || s.includes('japanese') || s.includes('korean')) return 'East Asian'
  if (s.includes('english') || s.includes('german') || s.includes('norse') || s.includes('dutch') || s.includes('swedish') || s.includes('danish') || s.includes('norwegian')) return 'Germanic'
  if (s.includes('irish') || s.includes('gaelic') || s.includes('welsh') || s.includes('breton') || s.includes('celtic') || s.includes('cornish')) return 'Celtic'
  if (s.includes('slav') || s.includes('russian') || s.includes('polish') || s.includes('czech') || s.includes('serb') || s.includes('croat') || s.includes('bulgar')) return 'Slavic'
  if (s.includes('hawaiian') || s.includes('maori') || s.includes('samoan') || s.includes('polynesian')) return 'Polynesian'
  if (
    s.includes('ojibwe') || s.includes('cherokee') || s.includes('cheyenne') || s.includes('cree') ||
    s.includes('navajo') || s.includes('sioux') || s.includes('lakota') || s.includes('dakota') ||
    s.includes('apache') || s.includes('comanche') || s.includes('shawnee') || s.includes('siksika') ||
    s.includes('nahuatl') || s.includes('quechua') || s.includes('mapuche') || s.includes('greenlandic') ||
    s.includes('inuit') || s.includes('tupi') || s.includes('mayan') || s.includes('hopi') ||
    s.includes('choctaw') || s.includes('iroquois') || s.includes('mohawk') || s.includes('algonquin') ||
    s.includes('arapaho') || s.includes('crow') || s.includes('pawnee') || s.includes('zuni') ||
    s.includes('guarani') || s.includes('aymara') || s.includes('indigenous') || s.includes('native') ||
    s.includes('oneida') || s.includes('powhatan') || s.includes('seneca') || s.includes('osage') ||
    s.includes('seminole') || s.includes('chippewa') || s.includes('lenape') || s.includes('delaware') ||
    s.includes('mohican') || s.includes('onondaga') || s.includes('cayuga') || s.includes('huron') ||
    s.includes('kiowa') || s.includes('shoshone') || s.includes('paiute') || s.includes('tlingit') ||
    s.includes('haida') || s.includes('yupik') || s.includes('taíno') || s.includes('taino')
  ) return 'Indigenous'
  return lang || 'World'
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
  const realMappedRows: RealNameRow[] = []
  const seenGloss = new Set<string>()
  const seenTune = new Set<string>()

  const tryAdd = (input: {
    mod: string
    head: string
    meaning: string
    domain: string
    source_kind: string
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
      source_kind: input.source_kind,
      inspiration: input.inspiration,
      origin: input.origin,
      unambiguous: '1',
      joiner: joinerUsed ? '1' : '0',
    })
    return true
  }

  // Layer 1: Real source-attested personal names from `source/real-names-2000.csv`
  let realTotalInCsv = 0
  let realTwoRootMapped = 0
  let realOneRootMapped = 0
  let realSeededCount = 0
  if (fs.existsSync(REAL_CSV)) {
    const rawReal = readCsv<Record<string, string>>(REAL_CSV)
    realTotalInCsv = rawReal.length
    const realBuckets = new Map<
      string,
      Array<{
        attestedName: string
        language: string
        family: string
        literalGloss: string
        mod: string
        head: string
        score: number
      }>
    >()

    for (const r of rawReal) {
      const sourceRank = (r['#'] ?? '').trim()
      const attestedName = (r['Name (attested form)'] ?? '').trim()
      const language = (r['Language / tradition'] ?? '').trim()
      const literalGloss = (r['Literal gloss from source'] ?? '').trim()
      const sourceUrl = (r['Source URL'] ?? '').trim()
      if (!attestedName || !literalGloss) continue

      const parsed = parseRealGloss(literalGloss, vocab)
      if (!parsed) continue

      if (parsed.kind === 'two') {
        const modForm = baseForms.get(parsed.mod)
        const headForm = baseForms.get(parsed.head)
        if (!modForm || !headForm) continue
        const spelled = vocab.spellTune([parsed.mod, parsed.head])
        if (!spelled.unambiguous || !spelled.form) continue
        const joinerUsed = spelled.form.length > modForm.length + headForm.length
        realTwoRootMapped += 1
        realMappedRows.push({
          source_rank: sourceRank,
          attested_name: attestedName,
          language,
          literal_gloss: literalGloss,
          tune_roots: '2',
          gloss: `${parsed.mod}+${parsed.head}-a`,
          tune_stem: spelled.form,
          tune_name: `${spelled.form}a`,
          unambiguous: '1',
          joiner: joinerUsed ? '1' : '0',
          source_url: sourceUrl,
        })
        const fam = realFamily(language)
        const score = (joinerUsed ? 0 : 2.5) + Math.max(0, 9 - (modForm.length + headForm.length))
        if (!realBuckets.has(fam)) realBuckets.set(fam, [])
        realBuckets.get(fam)?.push({
          attestedName,
          language,
          family: fam,
          literalGloss,
          mod: parsed.mod,
          head: parsed.head,
          score,
        })
      } else {
        const form = baseForms.get(parsed.base)
        if (!form) continue
        realOneRootMapped += 1
        realMappedRows.push({
          source_rank: sourceRank,
          attested_name: attestedName,
          language,
          literal_gloss: literalGloss,
          tune_roots: '1',
          gloss: `${parsed.base}-a`,
          tune_stem: form,
          tune_name: `${form}a`,
          unambiguous: '1',
          joiner: '0',
          source_url: sourceUrl,
        })
      }
    }

    // Round-robin real attested 2-root names across language families so Indigenous & world traditions lead evenly
    for (const list of realBuckets.values()) {
      list.sort((a, b) => b.score - a.score || a.attestedName.localeCompare(b.attestedName))
    }
    const families = ['Indigenous', ...[...realBuckets.keys()].filter(f => f !== 'Indigenous').sort()]
    const cursors = new Map(families.map(f => [f, 0]))
    let progressed = true
    while (rows.length < TARGET_COUNT && progressed) {
      progressed = false
      for (const fam of families) {
        if (rows.length >= TARGET_COUNT) break
        const list = realBuckets.get(fam) ?? []
        let idx = cursors.get(fam) ?? 0
        while (idx < list.length) {
          const item = list[idx] as (typeof list)[number]
          idx += 1
          if (
            tryAdd({
              mod: item.mod,
              head: item.head,
              meaning: `${titleCase(item.mod)} ${titleCase(item.head)}`,
              domain: item.family,
              source_kind: 'real_attested',
              inspiration: `${item.attestedName} (${item.language}: ${item.literalGloss})`,
              origin: `${item.language} (real-names-2000.csv)`,
            })
          ) {
            realSeededCount += 1
            progressed = true
            break
          }
        }
        cursors.set(fam, idx)
      }
    }
  }

  // Layer 2: Curated world etymology & iconic Indigenous anchors
  let anchorCount = 0
  for (const a of ANCHORS) {
    if (tryAdd({ ...a, source_kind: a.origin.includes('historical') ? 'historical_indigenous' : 'curated_etymology' })) {
      anchorCount += 1
    }
  }

  // Layer 3: Historically recorded Indigenous-style names from `source/name-list.md`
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
          source_kind: 'historical_indigenous',
          inspiration: rawName,
          origin: 'Historical Indigenous list (name-list.md)',
        })
      ) {
        historicalCount += 1
      }
    }
  }

  // Layer 4: Coined poetic imagery families from `source/poetic-compound-names-2000.csv` (round-robined evenly, explicitly tagged `coined_poetic`)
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
                source_kind: 'coined_poetic',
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

  // Layer 5: Balanced nature/virtue fill to reach exactly 2,000 if deduplication left slots open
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
              source_kind: 'balanced_fill',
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
  console.log(`  real names source ${realMappedRows.length}/${realTotalInCsv} mapped (${realTwoRootMapped} 2-root compounds, ${realOneRootMapped} 1-root names)`)
  console.log(`  total generated   ${rows.length} (target ${TARGET_COUNT})`)
  console.log(`  real attested     ${realSeededCount} (distinct 2-root compounds from source/real-names-2000.csv)`)
  console.log(`  curated anchors   ${anchorCount}`)
  console.log(`  historical list   ${historicalCount} (from source/name-list.md)`)
  console.log(`  coined poetic     ${poeticCount} (from source/poetic-compound-names-2000.csv)`)
  console.log(`  balanced fill     ${fallbackCount}`)
  console.log(`  unambiguous v24   ${rows.length}/${rows.length} (100.0%)`)
  console.log(`  distinct stems    ${seenTune.size}`)
  console.log(`  zero-joiner clean ${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)`)
  console.log(`  by family         ${[...byDomain.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join('  ')}`)

  if (!commit) {
    console.log('\nreport only: pass --commit to write real-names-tune.csv, names.csv, and report.md')
    return
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const realOutPath = path.join(OUT_DIR, 'real-names-tune.csv')
  writeCsv(
    realOutPath,
    ['source_rank', 'attested_name', 'language', 'literal_gloss', 'tune_roots', 'gloss', 'tune_stem', 'tune_name', 'unambiguous', 'joiner', 'source_url'],
    realMappedRows,
  )

  const csvPath = path.join(OUT_DIR, 'names.csv')
  writeCsv(
    csvPath,
    ['rank', 'gloss', 'tune_stem', 'tune_name', 'meaning', 'domain', 'source_kind', 'inspiration', 'origin', 'unambiguous', 'joiner'],
    rows,
  )

  const sampleReal = rows.filter(r => r.source_kind === 'real_attested').slice(0, 30)
  const sampleOneRoot = realMappedRows.filter(r => r.tune_roots === '1').slice(0, 15)

  const report = [
    '# Tune v24 Bootstrapping Names',
    '',
    'Proper names in Tune are never foreign transliterations (`Johna`). Every name translates the meaning directly into Tune v24 roots ending in `-a`, verified 100% unambiguous under the v24 seam and pair-doubt rules across the full 3,739-base lexicon.',
    '',
    '## Sources Captured (Authority Order)',
    '',
    '1. **Real source-attested names:** `note/project/tune/naming/source/real_names_2000_with_literal_meanings.xlsx` & `real-names-2000.csv` (2,000 real attested personal names across 66 languages and traditions, including 194 North and South American Indigenous entries from Behind the Name and 1,806 entries from Wiktionary / NameForIt CC BY-SA 4.0).',
    '2. **Historical Indigenous names:** `note/project/tune/naming/source/name-list.md` (100 historically recorded Indigenous-style names).',
    '3. **Coined poetic inspirations (tagged separately as `coined_poetic`):** `note/project/tune/naming/source/poetic_compound_names_2000.xlsx` & `poetic-compound-names-2000.csv` (2,000 coined compound names across 7 poetic imagery families).',
    '',
    '## Summary',
    '',
    `- Real source-attested names mapped into Tune v24 (\`real-names-tune.csv\`): **${realMappedRows.length}/${realTotalInCsv}** (**${realTwoRootMapped}** 2-root compounds, **${realOneRootMapped}** 1-root names, 100.0% unambiguous v24)`,
    `- Distinct 2-root bootstrapping catalog (\`names.csv\`): **${rows.length}** (target ${TARGET_COUNT})`,
    `  - \`real_attested\` (from \`real-names-2000.csv\`): **${realSeededCount}**`,
    `  - \`historical_indigenous\` + \`curated_etymology\`: **${historicalCount + anchorCount}**`,
    `  - \`coined_poetic\` (from \`poetic-compound-names-2000.csv\`): **${poeticCount}**`,
    `  - \`balanced_fill\`: **${fallbackCount}**`,
    `- Unambiguous v24 spellings: **${rows.length}/${rows.length} (100.0%)**`,
    `- Distinct Tune stems: **${seenTune.size}** (0 duplicates, 0 tautologies)`,
    `- Direct cluster join (zero joiner consonant): **${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)**`,
    `- Family breakdown: ${[...byDomain.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `\`${k}\` (${v})`).join(', ')}`,
    '',
    '## Sample Real Attested 2-Root Compound Names',
    '',
    '| Family | Tune | Gloss | Meaning | Real Attested Source |',
    '| --- | --- | --- | --- | --- |',
    ...sampleReal.map(r => `| ${r.domain} | \`${r.tune_name}\` | \`${r.gloss}\` | ${r.meaning} | ${r.inspiration} |`),
    '',
    '## Sample Real Attested 1-Root Names (in `real-names-tune.csv`)',
    '',
    '| Attested Name | Language | Literal Gloss | Tune | Gloss |',
    '| --- | --- | --- | --- | --- |',
    ...sampleOneRoot.map(r => `| ${r.attested_name} | ${r.language} | ${r.literal_gloss} | \`${r.tune_name}\` | \`${r.gloss}\` |`),
    '',
    '## Full Datasets',
    '',
    '- `real-names-tune.csv`: Tune v24 translations for all mapped real attested names (both 2-root compounds and 1-root names, preserving source URLs).',
    '- `names.csv`: 2,000 distinct 2-root Tune bootstrapping names with explicit `source_kind` provenance.',
    '',
  ].join('\n')

  fs.writeFileSync(path.join(OUT_DIR, 'report.md'), report, 'utf8')
  console.log(`\nwrote ${realOutPath}, ${csvPath}, and ${path.join(OUT_DIR, 'report.md')}`)
}

main()
