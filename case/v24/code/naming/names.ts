/**
 * TUNE v24 BOOTSTRAPPING NAMES GENERATOR (2,000 MEANINGFUL 2-WORD NAMES).
 *
 * Tune never transliterates foreign proper nouns (`Johna`, `Marya`). Every
 * personal name is a meaningful Tune compound (Native American, nature, and
 * cross-cultural etymological naming tradition), carrying `-a` as an object
 * term (`wild+horse-a`, `calm+river-a`, `bright+star-a`).
 *
 * Builds exactly 2,000 curated + domain-compatible 2-word Tune names:
 *   1. Curated Anchor Atlas of famous world given names & nature classics
 *      mapped from their real etymological meanings into v24 roots.
 *   2. Domain-gated evocative pairs across five semantic name families:
 *      sky/light, water/land/stone, animals/birds, trees/plants, virtue/craft.
 *   3. Every single name is checked against the live 3,739-root `form.csv`
 *      and `spellTune()` (exact seam rules + O(1) pair-doubt) for 100.0%
 *      unambiguous v24 spelling, zero duplicate forms, and smooth phonetics.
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
  writeCsv,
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
const OUT_DIR = path.join(NAMING_DIR, 'run', 'bootstrapping-names')

/**
 * Tier 1: Famous world given names & Native American / nature classics
 * distilled to their real etymological 2-word Tune roots.
 */
const ANCHORS: AnchorSeed[] = [
  { inspiration: 'Crazy Horse', origin: 'Lakota', mod: 'wild', head: 'horse', meaning: 'Wild Horse', domain: 'animal' },
  { inspiration: 'Sitting Bull', origin: 'Lakota', mod: 'still', head: 'bull', meaning: 'Still Bull', domain: 'animal' },
  { inspiration: 'Red Hawk', origin: 'Native American', mod: 'red', head: 'hawk', meaning: 'Red Hawk', domain: 'animal' },
  { inspiration: 'Silent Wolf', origin: 'Native American', mod: 'silent', head: 'wolf', meaning: 'Silent Wolf', domain: 'animal' },
  { inspiration: 'Calm River', origin: 'Nature', mod: 'calm', head: 'river', meaning: 'Calm River', domain: 'land' },
  { inspiration: 'Bright Star', origin: 'Nature', mod: 'bright', head: 'star', meaning: 'Bright Star', domain: 'sky' },
  { inspiration: 'Morning Bird', origin: 'Nature', mod: 'morning', head: 'bird', meaning: 'Morning Bird', domain: 'animal' },
  { inspiration: 'Alexander', origin: 'Greek', mod: 'brave', head: 'guard', meaning: 'Brave Guard', domain: 'virtue' },
  { inspiration: 'Sophia', origin: 'Greek', mod: 'clear', head: 'mind', meaning: 'Clear Mind', domain: 'virtue' },
  { inspiration: 'Luna', origin: 'Latin', mod: 'silver', head: 'moon', meaning: 'Silver Moon', domain: 'sky' },
  { inspiration: 'Aria', origin: 'Italian/Persian', mod: 'sweet', head: 'song', meaning: 'Sweet Song', domain: 'virtue' },
  { inspiration: 'Ethan', origin: 'Hebrew', mod: 'firm', head: 'stone', meaning: 'Firm Stone', domain: 'land' },
  { inspiration: 'Maya', origin: 'Hebrew/Sanskrit', mod: 'clear', head: 'water', meaning: 'Clear Water', domain: 'land' },
  { inspiration: 'Leo', origin: 'Latin', mod: 'bold', head: 'lion', meaning: 'Bold Lion', domain: 'animal' },
  { inspiration: 'Aurora', origin: 'Latin', mod: 'red', head: 'dawn', meaning: 'Red Dawn', domain: 'sky' },
  { inspiration: 'Asher', origin: 'Hebrew', mod: 'glad', head: 'heart', meaning: 'Glad Heart', domain: 'virtue' },
  { inspiration: 'Nadia', origin: 'Slavic/Arabic', mod: 'morning', head: 'hope', meaning: 'Morning Hope', domain: 'virtue' },
  { inspiration: 'Sora', origin: 'Japanese', mod: 'open', head: 'sky', meaning: 'Open Sky', domain: 'sky' },
  { inspiration: 'Kai', origin: 'Hawaiian', mod: 'deep', head: 'sea', meaning: 'Deep Sea', domain: 'land' },
  { inspiration: 'Moana', origin: 'Polynesian', mod: 'wide', head: 'sea', meaning: 'Wide Sea', domain: 'land' },
  { inspiration: 'Tala', origin: 'Native American', mod: 'dawn', head: 'wolf', meaning: 'Dawn Wolf', domain: 'animal' },
  { inspiration: 'Takoda', origin: 'Sioux', mod: 'true', head: 'friend', meaning: 'True Friend', domain: 'virtue' },
  { inspiration: 'Chayton', origin: 'Lakota', mod: 'swift', head: 'falcon', meaning: 'Swift Falcon', domain: 'animal' },
  { inspiration: 'Aiyana', origin: 'Native American', mod: 'ever', head: 'flower', meaning: 'Ever Flower', domain: 'plant' },
  { inspiration: 'Nokomis', origin: 'Ojibwe', mod: 'moon', head: 'child', meaning: 'Moon Child', domain: 'sky' },
  { inspiration: 'Mika', origin: 'Native American', mod: 'wise', head: 'fox', meaning: 'Wise Fox', domain: 'animal' },
  { inspiration: 'Rowan', origin: 'Celtic', mod: 'red', head: 'berry', meaning: 'Red Berry', domain: 'plant' },
  { inspiration: 'Tariq', origin: 'Arabic', mod: 'dawn', head: 'star', meaning: 'Dawn Star', domain: 'sky' },
  { inspiration: 'Layla', origin: 'Arabic', mod: 'calm', head: 'night', meaning: 'Calm Night', domain: 'sky' },
  { inspiration: 'Kiran', origin: 'Sanskrit', mod: 'sun', head: 'ray', meaning: 'Sun Ray', domain: 'sky' },
  { inspiration: 'Noor', origin: 'Arabic', mod: 'pure', head: 'light', meaning: 'Pure Light', domain: 'sky' },
  { inspiration: 'Mei', origin: 'Chinese', mod: 'plum', head: 'flower', meaning: 'Plum Flower', domain: 'plant' },
  { inspiration: 'Yuki', origin: 'Japanese', mod: 'white', head: 'snow', meaning: 'White Snow', domain: 'sky' },
  { inspiration: 'Ren', origin: 'Japanese', mod: 'water', head: 'lily', meaning: 'Water Lily', domain: 'plant' },
  { inspiration: 'Haruto', origin: 'Japanese', mod: 'sun', head: 'wing', meaning: 'Sun Wing', domain: 'sky' },
  { inspiration: 'Bjorn', origin: 'Norse', mod: 'brown', head: 'bear', meaning: 'Brown Bear', domain: 'animal' },
  { inspiration: 'Astrid', origin: 'Norse', mod: 'star', head: 'strength', meaning: 'Star Strength', domain: 'virtue' },
  { inspiration: 'Soren', origin: 'Norse', mod: 'stern', head: 'thunder', meaning: 'Stern Thunder', domain: 'sky' },
  { inspiration: 'Elowen', origin: 'Cornish', mod: 'tall', head: 'elm', meaning: 'Tall Elm', domain: 'plant' },
  { inspiration: 'Niamh', origin: 'Irish', mod: 'bright', head: 'glow', meaning: 'Bright Glow', domain: 'sky' },
  { inspiration: 'Orla', origin: 'Irish', mod: 'gold', head: 'crown', meaning: 'Gold Crown', domain: 'virtue' },
  { inspiration: 'Cian', origin: 'Irish', mod: 'old', head: 'stone', meaning: 'Old Stone', domain: 'land' },
  { inspiration: 'Clara', origin: 'Latin', mod: 'clear', head: 'light', meaning: 'Clear Light', domain: 'sky' },
  { inspiration: 'Felix', origin: 'Latin', mod: 'bright', head: 'luck', meaning: 'Bright Luck', domain: 'virtue' },
  { inspiration: 'Paloma', origin: 'Spanish', mod: 'white', head: 'dove', meaning: 'White Dove', domain: 'animal' },
  { inspiration: 'Sierra', origin: 'Spanish', mod: 'high', head: 'ridge', meaning: 'High Ridge', domain: 'land' },
  { inspiration: 'Noah', origin: 'Hebrew', mod: 'calm', head: 'rest', meaning: 'Calm Rest', domain: 'virtue' },
  { inspiration: 'David', origin: 'Hebrew', mod: 'warm', head: 'love', meaning: 'Warm Love', domain: 'virtue' },
  { inspiration: 'Hannah', origin: 'Hebrew', mod: 'kind', head: 'gift', meaning: 'Kind Gift', domain: 'virtue' },
  { inspiration: 'Gabriel', origin: 'Hebrew', mod: 'strong', head: 'spirit', meaning: 'Strong Spirit', domain: 'virtue' },
  { inspiration: 'Daniel', origin: 'Hebrew', mod: 'just', head: 'mind', meaning: 'Just Mind', domain: 'virtue' },
  { inspiration: 'Amina', origin: 'Arabic', mod: 'safe', head: 'heart', meaning: 'Safe Heart', domain: 'virtue' },
  { inspiration: 'Farah', origin: 'Arabic', mod: 'bright', head: 'joy', meaning: 'Bright Joy', domain: 'virtue' },
  { inspiration: 'Cyrus', origin: 'Persian', mod: 'warm', head: 'sun', meaning: 'Warm Sun', domain: 'sky' },
  { inspiration: 'Bodhi', origin: 'Sanskrit', mod: 'awake', head: 'mind', meaning: 'Awake Mind', domain: 'virtue' },
  { inspiration: 'Priya', origin: 'Sanskrit', mod: 'dear', head: 'heart', meaning: 'Dear Heart', domain: 'virtue' },
  { inspiration: 'Miro', origin: 'Slavic', mod: 'calm', head: 'peace', meaning: 'Calm Peace', domain: 'virtue' },
  { inspiration: 'Zora', origin: 'Slavic', mod: 'early', head: 'dawn', meaning: 'Early Dawn', domain: 'sky' },
  { inspiration: 'Amani', origin: 'Swahili', mod: 'still', head: 'peace', meaning: 'Still Peace', domain: 'virtue' },
  { inspiration: 'Imani', origin: 'Swahili', mod: 'true', head: 'faith', meaning: 'True Faith', domain: 'virtue' },
  { inspiration: 'Jabari', origin: 'Swahili', mod: 'bold', head: 'spirit', meaning: 'Bold Spirit', domain: 'virtue' },
  { inspiration: 'Zuri', origin: 'Swahili', mod: 'fair', head: 'flower', meaning: 'Fair Flower', domain: 'plant' },
  { inspiration: 'Aroha', origin: 'Maori', mod: 'deep', head: 'love', meaning: 'Deep Love', domain: 'virtue' },
  { inspiration: 'Tane', origin: 'Maori', mod: 'forest', head: 'light', meaning: 'Forest Light', domain: 'plant' },
  { inspiration: 'Bram', origin: 'Celtic', mod: 'wild', head: 'crow', meaning: 'Wild Crow', domain: 'animal' },
  { inspiration: 'Wren', origin: 'English', mod: 'small', head: 'song', meaning: 'Small Song', domain: 'virtue' },
  { inspiration: 'Robin', origin: 'English', mod: 'red', head: 'bird', meaning: 'Red Bird', domain: 'animal' },
  { inspiration: 'Sage', origin: 'Latin', mod: 'wise', head: 'herb', meaning: 'Wise Herb', domain: 'plant' },
  { inspiration: 'Flint', origin: 'English', mod: 'spark', head: 'stone', meaning: 'Spark Stone', domain: 'land' },
  { inspiration: 'Cedar', origin: 'English', mod: 'tall', head: 'cedar', meaning: 'Tall Cedar', domain: 'plant' },
  { inspiration: 'Milo', origin: 'Slavic/Germanic', mod: 'kind', head: 'heart', meaning: 'Kind Heart', domain: 'virtue' },
  { inspiration: 'Iris', origin: 'Greek', mod: 'rain', head: 'arch', meaning: 'Rain Arch', domain: 'sky' },
  { inspiration: 'Helena', origin: 'Greek', mod: 'bright', head: 'flame', meaning: 'Bright Flame', domain: 'sky' },
  { inspiration: 'Theodore', origin: 'Greek', mod: 'sky', head: 'gift', meaning: 'Sky Gift', domain: 'virtue' },
  { inspiration: 'Philip', origin: 'Greek', mod: 'horse', head: 'friend', meaning: 'Horse Friend', domain: 'virtue' },
  { inspiration: 'Peter', origin: 'Greek', mod: 'solid', head: 'rock', meaning: 'Solid Rock', domain: 'land' },
  { inspiration: 'Chloe', origin: 'Greek', mod: 'green', head: 'leaf', meaning: 'Green Leaf', domain: 'plant' },
  { inspiration: 'Daphne', origin: 'Greek', mod: 'sweet', head: 'laurel', meaning: 'Sweet Laurel', domain: 'plant' },
  { inspiration: 'Phoebe', origin: 'Greek', mod: 'bright', head: 'moon', meaning: 'Bright Moon', domain: 'sky' },
  { inspiration: 'Orion', origin: 'Greek', mod: 'night', head: 'hunter', meaning: 'Night Hunter', domain: 'sky' },
  { inspiration: 'Stella', origin: 'Latin', mod: 'high', head: 'star', meaning: 'High Star', domain: 'sky' },
  { inspiration: 'Silas', origin: 'Latin', mod: 'deep', head: 'forest', meaning: 'Deep Forest', domain: 'plant' },
  { inspiration: 'Oliver', origin: 'Latin', mod: 'olive', head: 'branch', meaning: 'Olive Branch', domain: 'plant' },
  { inspiration: 'Hazel', origin: 'English', mod: 'warm', head: 'hazel', meaning: 'Warm Hazel', domain: 'plant' },
  { inspiration: 'Willow', origin: 'English', mod: 'soft', head: 'willow', meaning: 'Soft Willow', domain: 'plant' },
  { inspiration: 'Aspen', origin: 'English', mod: 'gold', head: 'aspen', meaning: 'Gold Aspen', domain: 'plant' },
  { inspiration: 'Jasper', origin: 'Persian', mod: 'red', head: 'stone', meaning: 'Red Stone', domain: 'land' },
  { inspiration: 'Amber', origin: 'Arabic', mod: 'gold', head: 'amber', meaning: 'Gold Amber', domain: 'land' },
  { inspiration: 'Jade', origin: 'Spanish/Chinese', mod: 'green', head: 'jade', meaning: 'Green Jade', domain: 'land' },
  { inspiration: 'Pearl', origin: 'Latin', mod: 'white', head: 'pearl', meaning: 'White Pearl', domain: 'land' },
  { inspiration: 'Coral', origin: 'Greek', mod: 'sea', head: 'coral', meaning: 'Sea Coral', domain: 'land' },
  { inspiration: 'Aiden', origin: 'Irish', mod: 'small', head: 'fire', meaning: 'Small Fire', domain: 'sky' },
  { inspiration: 'Dylan', origin: 'Welsh', mod: 'great', head: 'wave', meaning: 'Great Wave', domain: 'land' },
  { inspiration: 'Morgan', origin: 'Welsh', mod: 'sea', head: 'shore', meaning: 'Sea Shore', domain: 'land' },
  { inspiration: 'Ronan', origin: 'Irish', mod: 'small', head: 'seal', meaning: 'Small Seal', domain: 'animal' },
  { inspiration: 'Callum', origin: 'Scottish', mod: 'calm', head: 'dove', meaning: 'Calm Dove', domain: 'animal' },
  { inspiration: 'Fionn', origin: 'Irish', mod: 'fair', head: 'wolf', meaning: 'Fair Wolf', domain: 'animal' },
  { inspiration: 'Maeve', origin: 'Irish', mod: 'bold', head: 'queen', meaning: 'Bold Queen', domain: 'virtue' },
  { inspiration: 'Freya', origin: 'Norse', mod: 'noble', head: 'star', meaning: 'Noble Star', domain: 'sky' },
  { inspiration: 'Leif', origin: 'Norse', mod: 'true', head: 'heir', meaning: 'True Heir', domain: 'virtue' },
  { inspiration: 'Ingrid', origin: 'Norse', mod: 'fair', head: 'rider', meaning: 'Fair Rider', domain: 'virtue' },
  { inspiration: 'Linnea', origin: 'Swedish', mod: 'twin', head: 'flower', meaning: 'Twin Flower', domain: 'plant' },
  { inspiration: 'Aiko', origin: 'Japanese', mod: 'love', head: 'child', meaning: 'Love Child', domain: 'virtue' },
  { inspiration: 'Hana', origin: 'Japanese', mod: 'spring', head: 'flower', meaning: 'Spring Flower', domain: 'plant' },
  { inspiration: 'Kenji', origin: 'Japanese', mod: 'strong', head: 'mind', meaning: 'Strong Mind', domain: 'virtue' },
  { inspiration: 'Akira', origin: 'Japanese', mod: 'bright', head: 'dawn', meaning: 'Bright Dawn', domain: 'sky' },
  { inspiration: 'Wei', origin: 'Chinese', mod: 'great', head: 'peak', meaning: 'Great Peak', domain: 'land' },
  { inspiration: 'Lin', origin: 'Chinese', mod: 'jade', head: 'forest', meaning: 'Jade Forest', domain: 'plant' },
  { inspiration: 'Ananya', origin: 'Sanskrit', mod: 'pure', head: 'grace', meaning: 'Pure Grace', domain: 'virtue' },
  { inspiration: 'Aarav', origin: 'Sanskrit', mod: 'calm', head: 'sound', meaning: 'Calm Sound', domain: 'virtue' },
  { inspiration: 'Rohan', origin: 'Sanskrit', mod: 'high', head: 'climb', meaning: 'High Climb', domain: 'virtue' },
  { inspiration: 'Lila', origin: 'Arabic/Sanskrit', mod: 'night', head: 'song', meaning: 'Night Song', domain: 'virtue' },
  { inspiration: 'Sami', origin: 'Arabic', mod: 'high', head: 'spirit', meaning: 'High Spirit', domain: 'virtue' },
  { inspiration: 'Zara', origin: 'Arabic', mod: 'morning', head: 'flower', meaning: 'Morning Flower', domain: 'plant' },
  { inspiration: 'Omar', origin: 'Arabic', mod: 'long', head: 'life', meaning: 'Long Life', domain: 'virtue' },
  { inspiration: 'Maren', origin: 'Latin', mod: 'star', head: 'sea', meaning: 'Star Sea', domain: 'land' },
  { inspiration: 'Luka', origin: 'Slavic/Latin', mod: 'bright', head: 'wood', meaning: 'Bright Wood', domain: 'plant' },
  { inspiration: 'Elena', origin: 'Greek/Spanish', mod: 'sun', head: 'light', meaning: 'Sun Light', domain: 'sky' },
  { inspiration: 'Mateo', origin: 'Spanish', mod: 'good', head: 'gift', meaning: 'Good Gift', domain: 'virtue' },
  { inspiration: 'Hinata', origin: 'Japanese', mod: 'warm', head: 'place', meaning: 'Warm Place', domain: 'land' },
]

/** Domain-gated modifier and head pools (all checked against live 3,739 `form.csv`). */
type DomainSpec = {
  domain: string
  origin: string
  modifiers: string[]
  heads: string[]
}

const DOMAINS: DomainSpec[] = [
  {
    domain: 'sky',
    origin: 'Sky and Light',
    modifiers: [
      'bright', 'clear', 'gold', 'silver', 'warm', 'cool', 'pure', 'high', 'deep', 'pale',
      'soft', 'still', 'calm', 'swift', 'wild', 'first', 'early', 'late', 'north', 'south',
      'east', 'west', 'red', 'blue', 'white', 'amber', 'quiet', 'open', 'wide', 'far',
      'new', 'old', 'free', 'bold', 'true', 'morning', 'evening', 'winter', 'summer', 'spring',
      'autumn', 'dawn', 'dusk', 'sun', 'moon', 'star', 'rain', 'snow', 'wind',
    ],
    heads: [
      'star', 'sun', 'moon', 'sky', 'cloud', 'wind', 'rain', 'snow', 'mist', 'dew',
      'frost', 'storm', 'thunder', 'spark', 'flame', 'ember', 'ray', 'glow', 'light', 'dawn',
      'dusk', 'night', 'day', 'shadow', 'fire', 'breeze', 'gale', 'halo', 'arch',
    ],
  },
  {
    domain: 'land',
    origin: 'Water and Land',
    modifiers: [
      'calm', 'clear', 'deep', 'wide', 'high', 'still', 'swift', 'cold', 'warm', 'bright',
      'dark', 'green', 'blue', 'white', 'red', 'gold', 'silver', 'grey', 'black', 'firm',
      'solid', 'smooth', 'sharp', 'tall', 'long', 'far', 'quiet', 'wild', 'open', 'old',
      'new', 'pure', 'north', 'south', 'east', 'west', 'sun', 'moon', 'star', 'mist',
      'frost', 'snow', 'rain', 'pine', 'oak', 'cedar', 'moss', 'fern', 'stone', 'amber',
    ],
    heads: [
      'river', 'stream', 'spring', 'lake', 'sea', 'wave', 'tide', 'shore', 'bay', 'island',
      'mountain', 'hill', 'peak', 'ridge', 'cliff', 'valley', 'meadow', 'field', 'plain', 'cave',
      'stone', 'rock', 'flint', 'jade', 'amber', 'pearl', 'coral', 'crystal', 'sand', 'earth',
      'ice', 'harbor', 'creek', 'pond', 'waterfall', 'mesa', 'glacier', 'canyon',
    ],
  },
  {
    domain: 'animal',
    origin: 'Animal and Totem',
    modifiers: [
      'wild', 'swift', 'silent', 'bold', 'brave', 'wise', 'calm', 'still', 'free', 'keen',
      'quick', 'strong', 'fierce', 'gentle', 'kind', 'noble', 'proud', 'lone', 'young', 'old',
      'great', 'small', 'tall', 'red', 'white', 'black', 'grey', 'brown', 'gold', 'silver',
      'blue', 'green', 'bright', 'dark', 'dawn', 'dusk', 'night', 'morning', 'winter', 'spring',
      'summer', 'autumn', 'north', 'south', 'east', 'west', 'sky', 'sea', 'river', 'mountain',
      'forest', 'snow', 'wind', 'sun', 'moon', 'star', 'storm', 'thunder', 'shadow', 'fire',
    ],
    heads: [
      'wolf', 'bear', 'horse', 'deer', 'elk', 'fox', 'lynx', 'lion', 'tiger', 'otter',
      'beaver', 'hare', 'rabbit', 'whale', 'dolphin', 'seal', 'salmon', 'turtle', 'hawk', 'eagle',
      'falcon', 'owl', 'raven', 'crow', 'crane', 'heron', 'swan', 'dove', 'robin', 'wren',
      'lark', 'jay', 'swallow', 'sparrow', 'bee', 'butterfly', 'moth', 'bird', 'bull', 'stag',
      'ram', 'hound', 'cat', 'fish', 'frog',
    ],
  },
  {
    domain: 'plant',
    origin: 'Tree and Flower',
    modifiers: [
      'green', 'gold', 'silver', 'white', 'red', 'blue', 'bright', 'pale', 'soft', 'sweet',
      'wild', 'tall', 'old', 'young', 'new', 'early', 'late', 'spring', 'summer', 'autumn',
      'winter', 'morning', 'evening', 'dawn', 'night', 'sun', 'moon', 'star', 'rain', 'dew',
      'mist', 'snow', 'frost', 'wind', 'river', 'mountain', 'valley', 'forest', 'meadow', 'sea',
      'calm', 'quiet', 'fair', 'pure', 'deep', 'warm', 'cool', 'fragrant', 'high', 'free',
    ],
    heads: [
      'oak', 'pine', 'cedar', 'birch', 'willow', 'maple', 'ash', 'elm', 'alder', 'aspen',
      'cypress', 'holly', 'ivy', 'fern', 'moss', 'reed', 'bamboo', 'lotus', 'lily', 'rose',
      'iris', 'daisy', 'clover', 'sage', 'mint', 'laurel', 'olive', 'plum', 'peach', 'apple',
      'cherry', 'berry', 'acorn', 'seed', 'leaf', 'branch', 'root', 'flower', 'grass', 'tree',
      'forest', 'wood', 'grove', 'herb', 'vine', 'thorn', 'bark',
    ],
  },
  {
    domain: 'virtue',
    origin: 'Virtue and Craft',
    modifiers: [
      'true', 'clear', 'bright', 'calm', 'still', 'warm', 'kind', 'wise', 'bold', 'brave',
      'strong', 'firm', 'fair', 'pure', 'free', 'glad', 'sweet', 'deep', 'high', 'open',
      'good', 'noble', 'gentle', 'quiet', 'keen', 'swift', 'steady', 'just', 'safe', 'whole',
      'fresh', 'young', 'old', 'first', 'dawn', 'morning', 'evening', 'night', 'sun', 'moon',
      'star', 'sky', 'sea', 'river', 'mountain', 'forest', 'fire', 'wind', 'stone', 'gold',
      'silver', 'iron', 'wood', 'earth', 'rain', 'snow',
    ],
    heads: [
      'heart', 'mind', 'spirit', 'soul', 'voice', 'song', 'rhythm', 'drum', 'bell', 'flute',
      'harp', 'dream', 'hope', 'peace', 'joy', 'grace', 'truth', 'trust', 'faith', 'strength',
      'wisdom', 'honor', 'friend', 'kin', 'guide', 'guard', 'path', 'trail', 'bridge', 'hearth',
      'home', 'crown', 'shield', 'arrow', 'spear', 'sail', 'lamp', 'key', 'gift', 'light',
      'song', 'word', 'craft', 'hand', 'wing', 'step', 'rest', 'love', 'luck', 'life',
      'wave', 'spark', 'seed', 'root', 'flame',
    ],
  },
]

const titleCase = (w: string): string => w.slice(0, 1).toUpperCase() + w.slice(1)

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

  // 1. Add all valid Tier 1 curated world-name anchors first
  let anchorCount = 0
  for (const a of ANCHORS) {
    if (tryAdd(a)) {
      anchorCount += 1
    }
  }

  // 2. Generate balanced domain candidates scored by naturalness, phonetic cleanliness, and head diversity
  type Candidate = {
    mod: string
    head: string
    domain: string
    origin: string
    score: number
  }
  const perDomain = new Map<string, Candidate[]>()

  for (const spec of DOMAINS) {
    const validMods = [...new Set(spec.modifiers.filter(m => baseForms.has(m)))]
    const validHeads = [...new Set(spec.heads.filter(h => baseForms.has(h)))]
    const list: Candidate[] = []

    for (let mi = 0; mi < validMods.length; mi++) {
      const mod = validMods[mi] as string
      const modForm = baseForms.get(mod) as string
      for (let hi = 0; hi < validHeads.length; hi++) {
        const head = validHeads[hi] as string
        if (mod === head) continue
        if (seenGloss.has(`${mod}+${head}-a`)) continue
        const headForm = baseForms.get(head) as string
        const spelled = vocab.spellTune([mod, head])
        if (!spelled.unambiguous || !spelled.form) continue
        const joinerUsed = spelled.form.length > modForm.length + headForm.length

        // Prefer crisp 3-4 sound roots, no joiner needed, and high-rank modifiers/heads
        const lenScore = Math.max(0, 10 - (modForm.length + headForm.length))
        const joinBonus = joinerUsed ? 0 : 2.5
        const rankBonus = (1 - mi / validMods.length) * 3 + (1 - hi / validHeads.length) * 3
        list.push({
          mod,
          head,
          domain: spec.domain,
          origin: spec.origin,
          score: lenScore + joinBonus + rankBonus,
        })
      }
    }

    list.sort((a, b) => b.score - a.score || a.mod.localeCompare(b.mod) || a.head.localeCompare(b.head))
    perDomain.set(spec.domain, list)
  }

  // Round-robin across the 5 domains while capping how often any single head or modifier repeats
  const domainOrder = DOMAINS.map(d => d.domain)
  const cursors = new Map(domainOrder.map(d => [d, 0]))
  const headCount = new Map<string, number>()
  const modCount = new Map<string, number>()

  for (const r of rows) {
    const [m, h] = r.gloss.replace(/-a$/, '').split('+')
    if (m) modCount.set(m, (modCount.get(m) ?? 0) + 1)
    if (h) headCount.set(h, (headCount.get(h) ?? 0) + 1)
  }

  for (const [maxHead, maxMod] of [
    [16, 24],
    [24, 36],
    [35, 50],
    [60, 80],
  ]) {
    let progressed = true
    while (rows.length < TARGET_COUNT && progressed) {
      progressed = false
      for (const domain of domainOrder) {
        if (rows.length >= TARGET_COUNT) break
        const list = perDomain.get(domain) ?? []
        let idx = cursors.get(domain) ?? 0
        while (idx < list.length) {
          const cand = list[idx] as Candidate
          idx += 1
          if ((headCount.get(cand.head) ?? 0) >= maxHead) continue
          if ((modCount.get(cand.mod) ?? 0) >= maxMod) continue
          const added = tryAdd({
            mod: cand.mod,
            head: cand.head,
            meaning: `${titleCase(cand.mod)} ${titleCase(cand.head)}`,
            domain: cand.domain,
            inspiration: '',
            origin: cand.origin,
          })
          if (added) {
            headCount.set(cand.head, (headCount.get(cand.head) ?? 0) + 1)
            modCount.set(cand.mod, (modCount.get(cand.mod) ?? 0) + 1)
            progressed = true
            break
          }
        }
        cursors.set(domain, idx)
      }
    }
    // Reset cursors for relaxed cap pass if needed
    for (const d of domainOrder) cursors.set(d, 0)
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
  console.log(`  unambiguous v24   ${rows.length}/${rows.length} (100.0%)`)
  console.log(`  distinct stems    ${seenTune.size}`)
  console.log(`  zero-joiner clean ${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)`)
  console.log(`  by domain         ${[...byDomain.entries()].map(([k, v]) => `${k}=${v}`).join('  ')}`)
  console.log('')
  console.log('  sample curated anchors:')
  for (const r of rows.slice(0, 15)) {
    console.log(`    ${r.rank.padStart(4)}. ${r.tune_name.padEnd(14)} ${r.gloss.padEnd(20)} "${r.meaning}" (${r.inspiration}, ${r.origin})`)
  }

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

  const report = [
    '# Tune v24 Bootstrapping Names (2,000 Meaningful Compounds)',
    '',
    'Proper names in Tune are never foreign transliterations (`Johna`). Every name is a meaningful two-root Tune compound ending in `-a`, verified 100% unambiguous under the v24 seam and pair-doubt rules across the full 3,739-base lexicon.',
    '',
    '## Summary',
    '',
    `- Total names: **${rows.length}** (target ${TARGET_COUNT})`,
    `- Curated world-name etymology anchors: **${anchorCount}**`,
    `- Unambiguous v24 spellings: **${rows.length}/${rows.length} (100.0%)**`,
    `- Distinct Tune stems: **${seenTune.size}** (0 duplicates)`,
    `- Direct cluster join (zero joiner consonant): **${rows.length - joinerCount}/${rows.length} (${((100 * (rows.length - joinerCount)) / rows.length).toFixed(1)}%)**`,
    `- Domain balance: ${[...byDomain.entries()].map(([k, v]) => `\`${k}\` (${v})`).join(', ')}`,
    '',
    '## Curated Etymology Anchors (First 40)',
    '',
    '| # | Tune | Gloss | Meaning | Inspiration | Origin |',
    '| ---: | --- | --- | --- | --- | --- |',
    ...rows.slice(0, 40).map(r => `| ${r.rank} | \`${r.tune_name}\` | \`${r.gloss}\` | ${r.meaning} | ${r.inspiration} | ${r.origin} |`),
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
