/**
 * Shared types, loaders, normalization, Tune v24 surface verification,
 * and M3 LLM bridge for the Tune compound naming pilot.
 *
 * All paths resolve relative to this file so the pipeline runs identically
 * on the laptop and on build Macs (M3 / Mac mini) without hardcoded paths.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import { parse } from 'csv-parse/sync'
import {
  everyRoot,
  fricMate,
  kindOf,
  lastOf,
  read as readTune,
  write as writeTune,
  type Root,
} from '../rule'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const V24_DIR = path.resolve(HERE, '../..')
export const TUNE_DIR = path.resolve(V24_DIR, '../..')
export const DECK_DIR = path.resolve(TUNE_DIR, '..')
export const REPO_ROOT = path.resolve(DECK_DIR, '..')
export const CODE_DIR = path.join(DECK_DIR, 'code')
export const NAMING_DIR = path.join(REPO_ROOT, 'note/project/tune/naming')

export const PATHS = {
  formCsv: path.join(V24_DIR, 'base/term/form.csv'),
  askHardCsv: path.join(V24_DIR, 'base/term/exploration/ask-hard.csv'),
  v4PlantCsv: path.join(TUNE_DIR, 'case/v4/base/term/compound/plant.csv'),
  chineseHeadsCsv: path.join(TUNE_DIR, 'case/v4/base/term/scratchpad/chinese-heads.csv'),
  codeBaseJson: path.join(CODE_DIR, 'base/word/base.json'),
  codeAliasCsv: path.join(CODE_DIR, 'base/word/alias.csv'),
  codeCompoundCsv: path.join(CODE_DIR, 'base/word/compound.csv'),
  chinaCompoundCsv: path.join(REPO_ROOT, 'note/project/tune/research/concept/china.compound.csv'),
  brysbaertCandidates: [
    path.join(REPO_ROOT, 'base/import/language/datasets/concept/brysbaert.jsonl'),
    path.join(REPO_ROOT, 'hold/base-old/import/language/datasets/concept/brysbaert.jsonl'),
  ],
  kindCsv: path.join(NAMING_DIR, 'kind.csv'),
  goldDir: path.join(NAMING_DIR, 'gold'),
  runDir: path.join(NAMING_DIR, 'run'),
}

export const FACETS = [
  'look',
  'shape',
  'size',
  'touch',
  'sound',
  'smell',
  'taste',
  'place',
  'time',
  'behavior',
  'use',
  'effect',
  'part',
  'likeness',
  'story',
] as const

export type Facet = (typeof FACETS)[number]

export type PatternKind =
  | 'place'
  | 'look'
  | 'likeness'
  | 'behavior'
  | 'use'
  | 'effect'
  | 'part'
  | 'story'
  | 'witness'
  | 'genus'
  | 'pin'

export interface PilotItem {
  id: string
  term: string
  source: 'plant_v4' | 'chinese_holdout' | 'ask_hard' | 'custom'
  group: string
  genus: string
  hint_kind: string
  gloss: string
  known: number
  is_base: boolean
  v4_parts: string
  holdout_chinese: string
  holdout_literal: string
  holdout_bases: string
}

export interface Trait {
  facet: Facet
  value: string
  salience: number // 1..5
  source: string
  bases?: string[]
  distinct?: number // 0..1
  weight?: number // 0..1
}

export interface Profile {
  id: string
  term: string
  group: string
  genus: string
  gloss: string
  kind: string
  kind_base: string
  feeling: string
  known: number
  gendered: boolean
  traits: Trait[]
  unmapped_traits?: Array<{ facet: Facet; value: string; salience: number; weight: number }>
  base_candidate?: boolean
}

export interface Candidate {
  id: string
  term: string
  name: string[] // 2 or 3 seated base concepts
  pattern: PatternKind
  from: string[]
  kind_preferred: boolean
  uses_filler: boolean
  trait_weights: number[]
  witness_families: string[]
}

export interface ScoreRecord {
  id: string
  term: string
  name: string[]
  pattern: PatternKind
  from: string[]
  identify: number // 0..1
  obvious: number // 0..1
  vivid: number // 0..1
  agree: number // 0..1
  kind_preferred: boolean
  uses_filler: boolean
  length: number // 0 for 2 words, 1 for 3 words
  base_score: number
  trait_weights: number[]
  llm_scored: boolean
}

export interface AssignedRecord {
  id: string
  term: string
  name: string[]
  tune_form: string
  tune_unambiguous: boolean
  score: number
  identify: number
  obvious: number
  vivid: number
  agree: number
  length: number
  reuse: number
  misfit: number
  pattern: PatternKind
  from: string[]
  locked_pin: boolean
  uses_filler: boolean
}

export interface ScoreWeights {
  identify: number
  obvious: number
  vivid: number
  agree: number
  kindBonus: number
  length: number
  reuse: number
  misfit: number
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  identify: 0.35,
  obvious: 0.30,
  vivid: 0.15,
  agree: 0.15,
  kindBonus: 0.05,
  length: 0.22,
  reuse: 0.15,
  misfit: 0.15,
}

export const BANNED_FILLERS = new Set([
  'small',
  'big',
  'good',
  'strong',
  'common',
  'true',
  'false',
  'new',
  'very',
  'nice',
  'kind',
  'type',
  'sort',
  'real',
  'just',
])

export const GENDERED_AGENTS = new Set(['man', 'woman', 'boy', 'girl'])

export const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'to',
  'in',
  'on',
  'at',
  'for',
  'by',
  'with',
  'from',
  'as',
  'is',
  'are',
  'be',
  'been',
  'that',
  'this',
  'it',
  'its',
  'or',
  'and',
  'into',
  'onto',
  'like',
  'very',
  'much',
  'some',
  'one',
  'has',
  'have',
  'used',
  'made',
  'can',
  'may',
  'which',
  'who',
  'often',
  'usually',
  'also',
  'such',
  'more',
  'most',
  'than',
  'when',
  'where',
  'their',
  'they',
  'them',
  'other',
  'each',
  'all',
  'any',
  'about',
  'things',
  'something',
  'someone',
  'personally',
])

// Sensory / trait-word helpers that map common English descriptors onto our 3,700 seated bases.
const EXTRA_ALIASES: Record<string, string> = {
  aromatic: 'scent',
  fragrant: 'scent',
  perfumed: 'scent',
  pungent: 'sharp',
  acrid: 'bitter',
  spiny: 'spine',
  thorny: 'thorn',
  prickly: 'thorn',
  spiky: 'spike',
  woolly: 'wool',
  wooly: 'wool',
  fleecy: 'wool',
  feathery: 'feather',
  feathered: 'feather',
  silky: 'silk',
  velvety: 'velvet',
  glossy: 'shine',
  shiny: 'shine',
  lustrous: 'shine',
  sticky: 'stick_adhere',
  gummy: 'gum',
  milky: 'milk',
  juicy: 'juice',
  fleshy: 'flesh',
  woody: 'wood',
  leafy: 'leaf',
  grassy: 'grass',
  mossy: 'moss',
  marshy: 'marsh',
  swampy: 'marsh',
  swamp: 'marsh',
  bog: 'marsh',
  fen: 'marsh',
  wetland: 'marsh',
  aquatic: 'water',
  marine: 'sea',
  oceanic: 'sea',
  coastal: 'coast',
  alpine: 'mountain',
  montane: 'mountain',
  upland: 'hill',
  woodland: 'forest',
  meadow: 'field',
  steppe: 'plain',
  prairie: 'plain',
  tundra: 'frost',
  desert: 'desert',
  sandy: 'sand',
  rocky: 'rock',
  stony: 'stone',
  muddy: 'mud',
  salty: 'salt',
  icy: 'ice',
  snowy: 'snow',
  windy: 'wind',
  sunny: 'sun',
  shady: 'shade',
  shaded: 'shade',
  nocturnal: 'night',
  nightly: 'night',
  lopsided: 'crooked',
  asymmetric: 'crooked',
  twisted: 'twist',
  coiled: 'coil',
  curled: 'curl',
  curly: 'curl',
  curved: 'curve',
  hooked: 'hook',
  forked: 'fork',
  branched: 'branch',
  striped: 'stripe',
  spotted: 'spot',
  speckled: 'spot',
  ringed: 'ring',
  banded: 'band',
  winged: 'wing',
  horned: 'horn',
  toothed: 'tooth',
  beaked: 'beak',
  tailed: 'tail',
  tufted: 'tuft',
  crested: 'crest',
  hooded: 'hood',
  bell_shaped: 'bell',
  star_shaped: 'star',
  fan_shaped: 'fan',
  cup_shaped: 'cup',
  trumpet_shaped: 'horn',
  hollow: 'hollow',
  tubular: 'tube',
  spherical: 'round',
  globular: 'round',
  oval: 'egg',
  needle_like: 'needle',
  blade_like: 'blade',
  sword_like: 'sword',
  hair_like: 'hair',
  hairy: 'hair',
  fuzzy: 'fur',
  furry: 'fur',
  scaly: 'scale',
  shelled: 'shell',
  armored: 'shield',
  crimson: 'red',
  scarlet: 'red',
  ruby: 'red',
  maroon: 'red',
  violet: 'purple',
  indigo: 'blue',
  azure: 'blue',
  teal: 'blue',
  cyan: 'blue',
  golden: 'gold',
  silvery: 'silver',
  amber: 'yellow',
  ivory: 'white',
  ebony: 'black',
  beige: 'brown',
  tan: 'brown',
  ochre: 'yellow',
  emerald: 'green',
  medicinal: 'medicine',
  healing: 'heal',
  poisonous: 'poison',
  toxic: 'poison',
  venomous: 'venom',
  deadly: 'death',
  edible: 'eat',
  culinary: 'cook',
  spicy: 'spice',
  peppery: 'pepper',
  minty: 'mint',
  earthy: 'earth',
  smoky: 'smoke',
  fiery: 'fire',
  glowing: 'glow',
  luminous: 'glow',
  stinging: 'sting',
  biting: 'bite',
  burning: 'burn',
  climbing: 'climb',
  clinging: 'cling',
  creeping: 'creep',
  crawling: 'crawl',
  floating: 'float',
  swimming: 'swim',
  flying: 'fly',
  diving: 'dive',
  burrowing: 'dig',
  digging: 'dig',
  singing: 'sing',
  hissing: 'hiss',
  buzzing: 'buzz',
  humming: 'hum',
  chirping: 'chirp',
  barking: 'bark',
  roaring: 'roar',
  howling: 'howl',
  turning: 'turn',
  folding: 'fold',
  closing: 'close',
  opening: 'open',
  weeping: 'weep',
  hanging: 'hang',
  nodding: 'nod',
  trailing: 'trail',
  clumping: 'clump',
  spreading: 'spread',
  frond: 'leaf',
  foliage: 'leaf',
  stalk: 'stem',
  blossom: 'flower',
  bloom: 'flower',
  floret: 'flower',
  petal: 'flower',
  tuber: 'root',
  rhizome: 'root',
  taproot: 'root',
  bulb: 'root',
  shrub: 'bush',
  herbs: 'herb',
  plants: 'plant',
  flowers: 'flower',
  leaves: 'leaf',
  roots: 'root',
  seeds: 'seed',
  fruits: 'fruit',
  berries: 'berry',
  nuts: 'nut',
  beans: 'bean',
  grains: 'grain',
  trees: 'tree',
  grasses: 'grass',
  vines: 'vine',
  thorns: 'thorn',
  needles: 'needle',
  birds: 'bird',
  fishes: 'fish',
  insects: 'insect',
  bugs: 'bug',
  snakes: 'snake',
  frogs: 'frog',
  worms: 'worm',
  shells: 'shell',
  claws: 'claw',
  teeth: 'tooth',
  wings: 'wing',
  horns: 'horn',
  tails: 'tail',
  feathers: 'feather',
  scales: 'scale',
  bones: 'bone',
  stones: 'stone',
  rocks: 'rock',
  waters: 'water',
  winds: 'wind',
  fires: 'fire',
  flames: 'flame',
  sparks: 'spark',
  clouds: 'cloud',
  stars: 'star',
  mountains: 'mountain',
  hills: 'hill',
  rivers: 'river',
  lakes: 'lake',
  seas: 'sea',
  forests: 'forest',
  woods: 'wood',
  fields: 'field',
  gardens: 'garden',
  houses: 'house',
  rooms: 'room',
  doors: 'door',
  roads: 'road',
  paths: 'path',
  bridges: 'bridge',
  boats: 'boat',
  ships: 'ship',
  carts: 'cart',
  wheels: 'wheel',
  tools: 'tool',
  knives: 'knife',
  blades: 'blade',
  pots: 'pot',
  cups: 'cup',
  bowls: 'bowl',
  bags: 'bag',
  boxes: 'box',
  baskets: 'basket',
  cloths: 'cloth',
  clothes: 'cloth',
  garment: 'cloth',
  apparel: 'cloth',
  vehicle: 'cart',
  automobile: 'car',
  weapon: 'blade',
  utensil: 'tool',
  instrument: 'tool',
  device: 'tool',
  apparatus: 'machine',
  creature: 'animal',
  beast: 'animal',
  mammal: 'animal',
  reptile: 'lizard',
  amphibian: 'frog',
  arthropod: 'bug',
  crustacean: 'crab',
  mollusk: 'shell',
  fungus: 'mushroom',
  fungi: 'mushroom',
  algae: 'moss',
  seaweed: 'moss',
  vegetable: 'plant',
  vegetables: 'plant',
  greens: 'leaf',
  legume: 'bean',
  cereal: 'grain',
  timber: 'wood',
  lumber: 'wood',
  fibre: 'fiber',
  fibers: 'fiber',
  thread: 'thread',
  string: 'cord',
  cord: 'rope',
  twine: 'rope',
  dye: 'dye',
  pigment: 'dye',
  scent: 'scent',
  odor: 'smell',
  aroma: 'scent',
  fragrance: 'scent',
  flavor: 'taste',
  flavour: 'taste',
  soup: 'soup',
  broth: 'soup',
  beverage: 'drink',
  liquor: 'wine',
  alcohol: 'wine',
  electricity: 'electric',
  electrical: 'electric',
  electronic: 'electric',
  magnetic: 'magnet',
  thermal: 'heat',
  solar: 'sun',
  lunar: 'moon',
  stellar: 'star',
  aerial: 'air',
  underground: 'earth',
  subterranean: 'earth',
  parasite: 'leach',
  offspring: 'young',
  child: 'child',
  children: 'child',
  human: 'person',
  people: 'person',
  worker: 'person',
  maker: 'person',
  keeper: 'person',
  driver: 'person',
  rider: 'person',
  builder: 'person',
  seller: 'person',
  buyer: 'person',
  student: 'person',
  scholar: 'person',
  soldier: 'soldier',
  warrior: 'soldier',
  doctor: 'doctor',
  shop: 'store',
  market: 'market',
  school: 'school',
  station: 'station',
  harbor: 'port',
  port: 'port',
  palace: 'castle',
  fortress: 'fort',
  temple: 'temple',
  church: 'church',
  library: 'book',
  kitchen: 'kitchen',
  bedroom: 'bed',
  bathroom: 'bath',
}

export function fnv1a(input: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function readCsv<T = Record<string, string>>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return []
  const raw = fs.readFileSync(filePath, 'utf8')
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    relax_quotes: true,
    relax_column_count: true,
    trim: true,
  }) as T[]
}

export function csvCell(value: unknown): string {
  const s = String(value ?? '')
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function writeCsv<T extends object>(filePath: string, headers: string[], rows: T[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const lines = [headers.join(',')]
  for (const row of rows) {
    const rec = row as Record<string, unknown>
    lines.push(headers.map(h => csvCell(rec[h])).join(','))
  }
  fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8')
}

export function readJsonl<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return []
  const lines = fs.readFileSync(filePath, 'utf8').split('\n')
  const out: T[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      out.push(JSON.parse(trimmed) as T)
    } catch {
      // skip truncated trailing line if an earlier run was interrupted
    }
  }
  return out
}

export function writeJsonl<T>(filePath: string, rows: T[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const body = rows.map(r => JSON.stringify(r)).join('\n')
  fs.writeFileSync(filePath, body ? `${body}\n` : '', 'utf8')
}

export function appendJsonl<T>(filePath: string, row: T): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.appendFileSync(filePath, `${JSON.stringify(row)}\n`, 'utf8')
}

export interface BaseEntry {
  concept: string
  form: string
  sounds: number
  root: Root
  domain: string
  role: string
  note: string
}

export interface Vocab {
  byConcept: Map<string, BaseEntry>
  aliasToConcept: Map<string, string>
  roots: Root[]
  spellTune: (parts: string[]) => { form: string; unambiguous: boolean; readings: number }
}

let cachedVocab: Vocab | null = null

export function loadVocab(): Vocab {
  if (cachedVocab) return cachedVocab

  const allRoots = everyRoot()
  const rootByText = new Map<string, Root>()
  for (const r of allRoots) rootByText.set(r.text, r)

  const codeMeta = new Map<string, { domain: string; role: string; note: string }>()
  if (fs.existsSync(PATHS.codeBaseJson)) {
    const parsed = JSON.parse(fs.readFileSync(PATHS.codeBaseJson, 'utf8')) as Array<{
      name: string
      domain?: string
      role?: string
      note?: string
    }>
    for (const row of parsed) {
      codeMeta.set(row.name, {
        domain: row.domain ?? '',
        role: row.role ?? '',
        note: row.note ?? '',
      })
    }
  }

  const formRows = readCsv<{ concept: string; form: string; sounds: string }>(PATHS.formCsv)
  const byConcept = new Map<string, BaseEntry>()
  const activeRoots: Root[] = []

  for (const row of formRows) {
    const concept = row.concept.trim()
    const form = row.form.trim()
    const root = rootByText.get(form)
    if (!concept || !root) continue
    const meta = codeMeta.get(concept) ?? { domain: '', role: '', note: '' }
    byConcept.set(concept, {
      concept,
      form,
      sounds: Number(row.sounds) || form.length,
      root,
      domain: meta.domain,
      role: meta.role,
      note: meta.note,
    })
    activeRoots.push(root)
  }

  const aliasToConcept = new Map<string, string>()

  // 1. Exact concepts (highest precedence)
  for (const concept of byConcept.keys()) {
    aliasToConcept.set(concept.toLowerCase(), concept)
    if (concept.includes('_')) {
      const head = concept.split('_')[0]
      if (!byConcept.has(head) && !aliasToConcept.has(head)) {
        aliasToConcept.set(head, concept)
      }
    }
  }

  // 2. Shared Code aliases (deck/code/base/word/alias.csv)
  for (const row of readCsv<{ alias: string; target: string }>(PATHS.codeAliasCsv)) {
    const alias = row.alias.trim().toLowerCase()
    const target = row.target.trim()
    if (alias && byConcept.has(target) && !aliasToConcept.has(alias)) {
      aliasToConcept.set(alias, target)
    }
  }

  // 3. Sensory/trait English descriptor helpers
  for (const [alias, target] of Object.entries(EXTRA_ALIASES)) {
    if (byConcept.has(target) && !aliasToConcept.has(alias)) {
      aliasToConcept.set(alias, target)
    }
  }

  // Memoized v24 pair-doubt detector (mirrors book.ts so bare seams with rival cuts take the liquid joiner)
  const activeByText = new Map<string, Root>(activeRoots.map(r => [r.text, r]))
  const lengths = [...new Set(activeRoots.map(r => r.text.length))].sort((a, b) => a - b)
  const shortest = lengths[0] ?? 3
  const longest = lengths[lengths.length - 1] ?? 6

  const pairsOf = (bare: string) => {
    const out: Array<[Root, Root]> = []
    const seen = new Set<string>()
    const see = (x?: Root, y?: Root) => {
      if (!x || !y) return
      const key = `${x.text}|${y.text}`
      if (seen.has(key)) return
      if (writeTune([x, y]) !== bare) return
      seen.add(key)
      out.push([x, y])
    }
    for (let L = shortest; L <= Math.min(bare.length - shortest + 1, longest); L++) {
      const x = activeByText.get(bare.slice(0, L))
      if (x) {
        see(x, activeByText.get(bare.slice(L)))
        see(x, activeByText.get(bare.slice(L + 1)))
        see(x, activeByText.get(lastOf(x.text) + bare.slice(L)))
        if (bare[L] === 'w') {
          const rest = bare.slice(L + 1)
          const end = lastOf(x.text)
          see(x, activeByText.get(end + rest))
          const mate = fricMate(end)
          if (mate) see(x, activeByText.get(mate + rest))
        }
      }
      if (bare[L] !== 'w') continue
      for (const c of [1, 2]) {
        const at = L - c
        if (at < 1) continue
        if (bare[at] !== 'l' && bare[at] !== 'r') continue
        const x2 = activeByText.get(bare.slice(0, at) + bare.slice(at + 1, L))
        if (!x2) continue
        const mate = fricMate(lastOf(x2.text))
        if (mate) see(x2, activeByText.get(mate + bare.slice(L + 1)))
      }
    }
    return out
  }

  const doubted = new Map<string, boolean>()
  const doubt = (a: Root, b: Root) => {
    const key = `${a.text}|${b.text}`
    const had = doubted.get(key)
    if (had !== undefined) return had
    const forced = a.co.length > 2 || b.on.length > 2
    const got = kindOf(a, b) === '' && !forced && pairsOf(a.text + b.text).length > 1
    doubted.set(key, got)
    return got
  }

  const spellTune = (parts: string[]) => {
    const seq: Root[] = []
    for (const part of parts) {
      const entry = byConcept.get(part)
      if (!entry) return { form: '', unambiguous: false, readings: 0 }
      seq.push(entry.root)
    }
    const form = writeTune(seq, doubt)
    const readings = readTune(form, activeRoots, doubt, 2)
    const expected = seq.map(r => r.text).join(' ')
    const unambiguous = readings.length === 1 && readings[0].join(' ') === expected
    return { form, unambiguous, readings: readings.length }
  }

  cachedVocab = { byConcept, aliasToConcept, roots: activeRoots, spellTune }
  return cachedVocab
}

export function resolveSingleWord(raw: string, vocab: Vocab): string | null {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9_'-]/g, '')
    .replace(/^'+|'+$/g, '')
    .replace(/-/g, '_')
  if (!clean || STOP_WORDS.has(clean)) return null

  const exact = vocab.aliasToConcept.get(clean)
  if (exact) return exact

  // Light English inflection stripping (strictly verified against seated bases)
  const stems: string[] = []
  if (clean.endsWith('ies') && clean.length > 4) stems.push(`${clean.slice(0, -3)}y`)
  if (clean.endsWith('ves') && clean.length > 4) stems.push(`${clean.slice(0, -3)}f`, `${clean.slice(0, -3)}fe`)
  if (clean.endsWith('s') && clean.length > 3) stems.push(clean.slice(0, -1))
  if (clean.endsWith('es') && clean.length > 4) stems.push(clean.slice(0, -2))
  if (clean.endsWith('ing') && clean.length > 5) {
    const stem = clean.slice(0, -3)
    stems.push(stem, `${stem}e`)
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      stems.push(stem.slice(0, -1))
    }
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    const stem = clean.slice(0, -2)
    stems.push(stem, `${stem}e`, clean.slice(0, -1))
    if (stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2]) {
      stems.push(stem.slice(0, -1))
    }
  }
  if (clean.endsWith('ly') && clean.length > 4) stems.push(clean.slice(0, -2))
  if (clean.endsWith('er') && clean.length > 4) stems.push(clean.slice(0, -2), `${clean.slice(0, -2)}e`)
  if (clean.endsWith('y') && clean.length > 4) stems.push(clean.slice(0, -1), `${clean.slice(0, -1)}e`)

  for (const s of stems) {
    const hit = vocab.aliasToConcept.get(s)
    if (hit) return hit
  }
  return null
}

export function mapTextToBases(
  text: string,
  vocab: Vocab,
  allowGendered = false,
): { bases: string[]; unmapped: string[] } {
  const normalized = text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9_\s-]/g, ' ')
    .trim()
  if (!normalized) return { bases: [], unmapped: [] }

  // Try whole phrase as underscore key first
  const joined = normalized.replace(/[\s-]+/g, '_')
  const wholeHit = vocab.aliasToConcept.get(joined)
  if (wholeHit) {
    const safe = !allowGendered && GENDERED_AGENTS.has(wholeHit) ? 'person' : wholeHit
    return { bases: [safe], unmapped: [] }
  }

  const tokens = normalized.split(/[\s-]+/).filter(Boolean)
  const bases: string[] = []
  const unmapped: string[] = []
  const seen = new Set<string>()

  for (const token of tokens) {
    if (STOP_WORDS.has(token) || token.length < 2) continue
    const hit = resolveSingleWord(token, vocab)
    if (hit) {
      const safe = !allowGendered && GENDERED_AGENTS.has(hit) ? 'person' : hit
      if (!seen.has(safe)) {
        seen.add(safe)
        bases.push(safe)
      }
    } else if (/^[a-z]{3,}$/.test(token)) {
      unmapped.push(token)
    }
  }

  return { bases, unmapped }
}

export interface SharedPin {
  name: string
  parts: string[]
  category: string
  note: string
}

export function loadSharedPins(vocab: Vocab): Map<string, SharedPin> {
  const out = new Map<string, SharedPin>()
  const rows = readCsv<{ name: string; expression: string; category: string; note: string }>(
    PATHS.codeCompoundCsv,
  )
  for (const row of rows) {
    const key = row.name.trim().toLowerCase()
    const parts = row.expression
      .trim()
      .split('-')
      .map(p => p.trim())
      .filter(Boolean)
    if (!key || parts.length < 2 || parts.length > 3) continue
    if (!parts.every(p => vocab.byConcept.has(p))) continue
    out.set(key, {
      name: key,
      parts,
      category: row.category ?? '',
      note: row.note ?? '',
    })
  }
  return out
}

export interface KindEntry {
  kind: string
  group: string
  covers: string
  example: string
}

export function loadKinds(): Map<string, KindEntry> {
  const out = new Map<string, KindEntry>()
  const rows = readCsv<{ kind: string; group: string; covers: string; example: string }>(PATHS.kindCsv)
  for (const row of rows) {
    const k = row.kind.trim()
    if (!k) continue
    out.set(k, {
      kind: k,
      group: row.group ?? '',
      covers: row.covers ?? '',
      example: row.example ?? '',
    })
  }
  return out
}

export interface BrysbaertEntry {
  word: string
  concreteness: number // 1..5
  percentKnown: number // 0..1
  subtlex: number
}

let cachedBrysbaert: Map<string, BrysbaertEntry> | null = null

export function loadBrysbaert(): Map<string, BrysbaertEntry> {
  if (cachedBrysbaert) return cachedBrysbaert
  const out = new Map<string, BrysbaertEntry>()
  const found = PATHS.brysbaertCandidates.find(p => fs.existsSync(p))
  if (!found) {
    cachedBrysbaert = out
    return out
  }
  const lines = fs.readFileSync(found, 'utf8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    try {
      const obj = JSON.parse(trimmed) as {
        word?: string
        concreteness?: number
        percent_known?: number
        subtlex?: number
      }
      const w = (obj.word ?? '').toLowerCase().trim()
      if (!w) continue
      out.set(w, {
        word: w,
        concreteness: Number(obj.concreteness) || 2.5,
        percentKnown: Number(obj.percent_known) || 0.5,
        subtlex: Number(obj.subtlex) || 0,
      })
    } catch {
      // skip malformed line
    }
  }
  cachedBrysbaert = out
  return out
}

export function vividnessOfBase(base: string, brysbaert: Map<string, BrysbaertEntry>): number {
  const key = base.includes('_') ? base.split('_')[0] : base
  const hit = brysbaert.get(key) ?? brysbaert.get(base)
  if (!hit) return 0.55
  // Normalize Brysbaert 1..5 to 0..1
  return Math.max(0, Math.min(1, (hit.concreteness - 1) / 4))
}

export interface ChineseRow {
  chinese: string
  pinyin: string
  english: string
  parts: string
  literal: string
  hsk: number
}

export function loadChineseCompounds(): ChineseRow[] {
  const rows = readCsv<{
    chinese: string
    pinyin: string
    english: string
    parts: string
    literal: string
    hsk: string
  }>(PATHS.chinaCompoundCsv)
  return rows.map(r => ({
    chinese: r.chinese ?? '',
    pinyin: r.pinyin ?? '',
    english: r.english ?? '',
    parts: r.parts ?? '',
    literal: r.literal ?? '',
    hsk: Number(r.hsk) || 9,
  }))
}

export interface AskHardRow {
  word: string
  kind: string
  described: string
  traits: string
  name: string
  why: string
}

export function loadAskHard(): AskHardRow[] {
  return readCsv<AskHardRow>(PATHS.askHardCsv)
}

export function parseArg(flag: string, fallback = ''): string {
  const idx = process.argv.indexOf(flag)
  if (idx === -1 || idx + 1 >= process.argv.length) return fallback
  return process.argv[idx + 1]
}

export function hasFlag(flag: string): boolean {
  return process.argv.includes(flag)
}

export type LlmEngine = 'agy' | 'claude' | 'ollama' | 'seed'

export function callLlmText(opts: {
  engine: 'agy' | 'claude' | 'ollama'
  model: string
  prompt: string
  system?: string
  timeoutMs?: number
}): string {
  const timeoutMs = opts.timeoutMs ?? 90_000
  if (opts.engine === 'agy') {
    const agyBin =
      process.env.AGY_BIN ||
      (fs.existsSync('/opt/homebrew/bin/agy') ? '/opt/homebrew/bin/agy' : 'agy')
    const fullPrompt = opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt
    const args = [
      '--model',
      opts.model || 'gemini-4-carbon-low',
      '--output-format',
      'text',
      '--disable-slash-commands',
      '-p',
      fullPrompt,
    ]
    const res = spawnSync(agyBin, args, {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    })
    if (res.error) throw res.error
    if (res.status !== 0) {
      throw new Error(`agy exited ${res.status}: ${(res.stderr || res.stdout || '').slice(0, 300)}`)
    }
    return (res.stdout ?? '').trim()
  }
  if (opts.engine === 'claude') {
    const claudeBin =
      process.env.CLAUDE_BIN ||
      (fs.existsSync('/Users/lancepollard/.local/bin/claude')
        ? '/Users/lancepollard/.local/bin/claude'
        : 'claude')
    const args = ['-p', '--model', opts.model || 'sonnet', '--output-format', 'text']
    if (opts.system) args.push('--system-prompt', opts.system)
    const res = spawnSync(claudeBin, args, {
      input: opts.prompt,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
    })
    if (res.error) throw res.error
    if (res.status !== 0) {
      throw new Error(`claude exited ${res.status}: ${(res.stderr || res.stdout || '').slice(0, 300)}`)
    }
    return (res.stdout ?? '').trim()
  }

  // Local Ollama on M3 (sync via curl so scripts stay simple and deterministic)
  const payload = JSON.stringify({
    model: opts.model || 'qwen3.5:9b',
    prompt: opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt,
    stream: false,
    options: { temperature: 0.2 },
  })
  const res = spawnSync(
    'curl',
    ['-sS', '-X', 'POST', 'http://127.0.0.1:11434/api/generate', '-H', 'Content-Type: application/json', '-d', '@-'],
    {
      input: payload,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    },
  )
  if (res.error) throw res.error
  if (res.status !== 0) {
    throw new Error(`ollama curl exited ${res.status}: ${(res.stderr || '').slice(0, 300)}`)
  }
  const parsed = JSON.parse(res.stdout) as { response?: string; error?: string }
  if (parsed.error) throw new Error(`ollama error: ${parsed.error}`)
  return (parsed.response ?? '').trim()
}

export function callLlmTextAsync(opts: {
  engine: 'agy' | 'claude' | 'ollama'
  model: string
  prompt: string
  system?: string
  timeoutMs?: number
}): Promise<string> {
  const timeoutMs = opts.timeoutMs ?? 120_000
  return new Promise((resolve, reject) => {
    let cmd = ''
    let args: string[] = []
    let stdinData = ''

    if (opts.engine === 'agy') {
      cmd =
        process.env.AGY_BIN ||
        (fs.existsSync('/opt/homebrew/bin/agy') ? '/opt/homebrew/bin/agy' : 'agy')
      const fullPrompt = opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt
      args = [
        '--model',
        opts.model || 'gemini-4-carbon-low',
        '--output-format',
        'text',
        '--disable-slash-commands',
        '-p',
        fullPrompt,
      ]
      stdinData = ''
    } else if (opts.engine === 'claude') {
      cmd =
        process.env.CLAUDE_BIN ||
        (fs.existsSync('/Users/lancepollard/.local/bin/claude')
          ? '/Users/lancepollard/.local/bin/claude'
          : 'claude')
      args = ['-p', '--model', opts.model || 'sonnet', '--output-format', 'text']
      if (opts.system) args.push('--system-prompt', opts.system)
      stdinData = opts.prompt
    } else {
      cmd = 'curl'
      args = [
        '-sS',
        '-X',
        'POST',
        'http://127.0.0.1:11434/api/generate',
        '-H',
        'Content-Type: application/json',
        '-d',
        '@-',
      ]
      stdinData = JSON.stringify({
        model: opts.model || 'qwen3.5:9b',
        prompt: opts.system ? `${opts.system}\n\n${opts.prompt}` : opts.prompt,
        stream: false,
        options: { temperature: 0.2 },
      })
    }

    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    let done = false

    const timer = setTimeout(() => {
      if (done) return
      done = true
      child.kill('SIGTERM')
      reject(new Error(`${opts.engine} timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.stdout.on('data', chunk => {
      out += String(chunk)
    })
    child.stderr.on('data', chunk => {
      err += String(chunk)
    })
    child.on('error', e => {
      if (done) return
      done = true
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', code => {
      if (done) return
      done = true
      clearTimeout(timer)
      if (code !== 0) {
        reject(new Error(`${opts.engine} exited ${code}: ${(err || out).slice(0, 300)}`))
        return
      }
      if (opts.engine === 'ollama') {
        try {
          const parsed = JSON.parse(out) as { response?: string; error?: string }
          if (parsed.error) reject(new Error(`ollama error: ${parsed.error}`))
          else resolve((parsed.response ?? '').trim())
        } catch (e) {
          reject(e)
        }
      } else {
        resolve(out.trim())
      }
    })

    child.stdin.write(stdinData)
    child.stdin.end()
  })
}

export async function runPool<T>(
  tasks: T[],
  concurrency: number,
  worker: (task: T, index: number) => Promise<void>,
): Promise<void> {
  const limit = Math.max(1, concurrency)
  let next = 0
  const runners = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (true) {
      const idx = next++
      if (idx >= tasks.length) break
      await worker(tasks[idx], idx)
    }
  })
  await Promise.all(runners)
}

export function extractJsonArray<T>(raw: string): T[] | null {
  const stripped = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim()
  const start = stripped.indexOf('[')
  const end = stripped.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(stripped.slice(start, end + 1))
    return Array.isArray(parsed) ? (parsed as T[]) : null
  } catch {
    return null
  }
}

export function extractJsonObject<T>(raw: string): T | null {
  const stripped = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    return JSON.parse(stripped.slice(start, end + 1)) as T
  } catch {
    return null
  }
}

export function slugId(prefix: string, label: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
  return `${prefix}:${base || fnv1a(label).toString(36)}`
}

export function runDirFor(domain: string): string {
  return path.join(PATHS.runDir, domain)
}
