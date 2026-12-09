/**
 * Stage 0: Freeze preferred concrete kind.csv (~200 heads) and pilot gold sets.
 *
 * Outputs (on --commit):
 *   note/project/tune/naming/kind.csv
 *   note/project/tune/naming/gold/plants-v4.csv   (all 81 v4 plants, marking which are now bases)
 *   note/project/tune/naming/gold/chinese.csv     (500 deterministic held-out Chinese compounds)
 *   note/project/tune/naming/gold/ask-hard.csv    (snapshot of hand-distilled descriptions)
 *   note/project/tune/naming/gold/pilot.csv       (unified 500-thing pilot manifest)
 */

import path from 'node:path'
import {
  PATHS,
  fnv1a,
  hasFlag,
  loadAskHard,
  loadBrysbaert,
  loadChineseCompounds,
  loadVocab,
  mapTextToBases,
  readCsv,
  resolveSingleWord,
  slugId,
  writeCsv,
  type PilotItem,
} from './shared'

interface KindSeed {
  kind: string
  group: string
  covers: string
  example: string
}

// Curated ~200 concrete + core grouping heads. Every entry is verified against form.csv.
const KIND_SEEDS: KindSeed[] = [
  // Plants & fungi
  { kind: 'plant', group: 'plant', covers: 'general living plant', example: 'aloe nettle' },
  { kind: 'tree', group: 'plant', covers: 'tall woody perennial with trunk', example: 'oak pine' },
  { kind: 'bush', group: 'plant', covers: 'low woody multi-stemmed shrub', example: 'heather berry bush' },
  { kind: 'grass', group: 'plant', covers: 'low soft herbs and grasses', example: 'mimosa clover reed' },
  { kind: 'flower', group: 'plant', covers: 'flowering plants named by bloom', example: 'sunflower dandelion' },
  { kind: 'vine', group: 'plant', covers: 'climbing or trailing plant', example: 'ivy grape vine' },
  { kind: 'moss', group: 'plant', covers: 'low carpet moss lichen and algae', example: 'peat moss sea moss' },
  { kind: 'fern', group: 'plant', covers: 'fronded spore plant', example: 'bracken hoof fern' },
  { kind: 'herb', group: 'plant', covers: 'leafy kitchen or medicine plant', example: 'basil thyme mint' },
  { kind: 'weed', group: 'plant', covers: 'wild uncultivated plant', example: 'sea weed bind weed' },
  { kind: 'reed', group: 'plant', covers: 'tall hollow marsh grass', example: 'cat tail reed' },
  { kind: 'thorn', group: 'plant', covers: 'spiny shrub or briar', example: 'haw thorn black thorn' },
  { kind: 'leaf', group: 'plant', covers: 'leafy greens and foliage', example: 'bay leaf tea leaf' },
  { kind: 'root', group: 'plant', covers: 'edible or medicinal root and tuber', example: 'ginger root bitter root' },
  { kind: 'seed', group: 'plant', covers: 'seeds pips and kernels', example: 'sesame seed flax seed' },
  { kind: 'fruit', group: 'plant', covers: 'fleshy sweet or sour tree fruit', example: 'star fruit dragon fruit' },
  { kind: 'berry', group: 'plant', covers: 'small soft cluster fruit', example: 'straw berry blue berry' },
  { kind: 'nut', group: 'plant', covers: 'hard-shelled seed kernel', example: 'wal nut chest nut' },
  { kind: 'bean', group: 'plant', covers: 'podded legume seed', example: 'soy bean mung bean' },
  { kind: 'grain', group: 'plant', covers: 'cereal grass seed', example: 'water grain bread grain' },
  { kind: 'pod', group: 'plant', covers: 'seed case or husk', example: 'pea pod vanilla pod' },
  { kind: 'stem', group: 'plant', covers: 'stalk shoot or cane', example: 'sugar stem bamboo stem' },
  { kind: 'bark', group: 'plant', covers: 'outer tree skin', example: 'cinnamon bark cork bark' },
  { kind: 'wood', group: 'plant', covers: 'timber and hardwood species', example: 'scent wood arrow wood' },
  { kind: 'mushroom', group: 'plant', covers: 'fleshy fruiting fungus', example: 'wood ear mushroom' },
  { kind: 'mold', group: 'plant', covers: 'fuzzy surface fungus', example: 'bread mold blue mold' },

  // Animals
  { kind: 'animal', group: 'animal', covers: 'general land creature', example: 'shield animal' },
  { kind: 'bird', group: 'animal', covers: 'feathered winged animal', example: 'sea bird song bird' },
  { kind: 'fish', group: 'animal', covers: 'gilled finned water animal', example: 'sword fish gold fish' },
  { kind: 'bug', group: 'animal', covers: 'small creeping or flying arthropod', example: 'lady bug fire bug' },
  { kind: 'insect', group: 'animal', covers: 'six-legged winged or crawling insect', example: 'stick insect leaf insect' },
  { kind: 'worm', group: 'animal', covers: 'soft legless crawling body', example: 'silk worm earth worm' },
  { kind: 'snake', group: 'animal', covers: 'legless scaly reptile', example: 'rattle snake sea snake' },
  { kind: 'lizard', group: 'animal', covers: 'four-legged scaly reptile', example: 'wall lizard sand lizard' },
  { kind: 'frog', group: 'animal', covers: 'leaping water-land amphibian', example: 'tree frog bull frog' },
  { kind: 'turtle', group: 'animal', covers: 'shelled reptile', example: 'sea turtle box turtle' },
  { kind: 'shell', group: 'animal', covers: 'shelled sea or land mollusk', example: 'pearl shell cone shell' },
  { kind: 'crab', group: 'animal', covers: 'clawed shelled crustacean', example: 'hermit crab king crab' },
  { kind: 'spider', group: 'animal', covers: 'eight-legged web spinner', example: 'wolf spider jumping spider' },
  { kind: 'bee', group: 'animal', covers: 'stinging honey or pollen insect', example: 'bumble bee carpenter bee' },
  { kind: 'ant', group: 'animal', covers: 'colony-building ground insect', example: 'fire ant leaf ant' },
  { kind: 'fly', group: 'animal', covers: 'two-winged buzzing insect', example: 'dragon fly fire fly' },
  { kind: 'moth', group: 'animal', covers: 'night fluttering winged insect', example: 'silk moth hawk moth' },
  { kind: 'horse', group: 'animal', covers: 'hoofed running or likened beast', example: 'river horse sea horse' },
  { kind: 'dog', group: 'animal', covers: 'canine or dog-like mammal', example: 'prairie dog sea dog' },
  { kind: 'cat', group: 'animal', covers: 'feline or cat-like mammal', example: 'wild cat civet cat' },
  { kind: 'bear', group: 'animal', covers: 'heavy furry bear-like mammal', example: 'bamboo bear polar bear' },
  { kind: 'deer', group: 'animal', covers: 'antlered grazing mammal', example: 'musk deer rain deer' },
  { kind: 'mouse', group: 'animal', covers: 'small gnawing rodent', example: 'field mouse bat mouse' },
  { kind: 'monkey', group: 'animal', covers: 'climbing tailed primate', example: 'spider monkey howler monkey' },
  { kind: 'cow', group: 'animal', covers: 'horned herd mammal', example: 'sea cow water cow' },
  { kind: 'pig', group: 'animal', covers: 'snouted rooting mammal', example: 'guinea pig sea pig' },
  { kind: 'sheep', group: 'animal', covers: 'woolly grazing mammal', example: 'mountain sheep' },
  { kind: 'fox', group: 'animal', covers: 'bushy-tailed clever canine', example: 'flying fox arctic fox' },
  { kind: 'wolf', group: 'animal', covers: 'pack-hunting canine', example: 'sea wolf timber wolf' },
  { kind: 'owl', group: 'animal', covers: 'night hunting flat-faced bird', example: 'barn owl snow owl' },
  { kind: 'hawk', group: 'animal', covers: 'daytime hunting bird of prey', example: 'fish hawk night hawk' },
  { kind: 'duck', group: 'animal', covers: 'flat-billed swimming bird', example: 'wood duck sea duck' },
  { kind: 'whale', group: 'animal', covers: 'giant ocean mammal', example: 'sperm whale killer whale' },
  { kind: 'shark', group: 'animal', covers: 'predatory finned sea fish', example: 'hammer shark whale shark' },

  // Body parts & life
  { kind: 'body', group: 'body', covers: 'whole organism or frame', example: 'dead body star body' },
  { kind: 'head', group: 'body', covers: 'top or leading end', example: 'arrow head nail head' },
  { kind: 'face', group: 'body', covers: 'front surface or visage', example: 'clock face cliff face' },
  { kind: 'eye', group: 'body', covers: 'sight organ or round opening', example: 'needle eye storm eye' },
  { kind: 'ear', group: 'body', covers: 'hearing organ or grain head', example: 'corn ear wood ear' },
  { kind: 'mouth', group: 'body', covers: 'opening for food or river', example: 'river mouth cave mouth' },
  { kind: 'tooth', group: 'body', covers: 'sharp biting point or gear', example: 'lion tooth saw tooth' },
  { kind: 'tongue', group: 'body', covers: 'flat taste organ or flap', example: 'shoe tongue flame tongue' },
  { kind: 'hand', group: 'body', covers: 'grasping limb or pointer', example: 'clock hand help hand' },
  { kind: 'foot', group: 'body', covers: 'standing base or lower end', example: 'hill foot crow foot' },
  { kind: 'wing', group: 'body', covers: 'flight limb or side span', example: 'plane wing stage wing' },
  { kind: 'tail', group: 'body', covers: 'trailing rear end', example: 'cat tail horse tail' },
  { kind: 'horn', group: 'body', covers: 'hard pointed projection or wind instrument', example: 'fog horn shoe horn' },
  { kind: 'bone', group: 'body', covers: 'hard internal skeleton part', example: 'back bone jaw bone' },
  { kind: 'skin', group: 'body', covers: 'outer living layer or hide', example: 'shark skin snake skin' },
  { kind: 'hair', group: 'body', covers: 'fine strands and fibers', example: 'maiden hair horse hair' },
  { kind: 'feather', group: 'body', covers: 'plume or light quill', example: 'tail feather down feather' },
  { kind: 'blood', group: 'body', covers: 'vital red fluid or lineage', example: 'dragon blood cold blood' },
  { kind: 'heart', group: 'body', covers: 'center organ or feeling seat', example: 'peace heart stone heart' },
  { kind: 'egg', group: 'body', covers: 'oval life vessel', example: 'bird egg fish egg' },
  { kind: 'nest', group: 'body', covers: 'built animal home', example: 'bird nest ant nest' },

  // Food & drink
  { kind: 'food', group: 'food', covers: 'general nourishment', example: 'sea food baby food' },
  { kind: 'bread', group: 'food', covers: 'baked grain loaf or flatbread', example: 'corn bread ginger bread' },
  { kind: 'cake', group: 'food', covers: 'sweet or pressed round food', example: 'moon cake rice cake' },
  { kind: 'soup', group: 'food', covers: 'liquid cooked dish', example: 'bone soup bean soup' },
  { kind: 'meat', group: 'food', covers: 'animal flesh as food', example: 'dry meat smoke meat' },
  { kind: 'milk', group: 'food', covers: 'white nourishing liquid', example: 'soy milk nut milk' },
  { kind: 'oil', group: 'food', covers: 'pressed fat or slick liquid', example: 'olive oil rock oil' },
  { kind: 'tea', group: 'food', covers: 'steeped leaf infusion', example: 'green tea flower tea' },
  { kind: 'wine', group: 'food', covers: 'fermented fruit or grain drink', example: 'rice wine plum wine' },
  { kind: 'juice', group: 'food', covers: 'pressed plant liquid', example: 'fruit juice cane juice' },
  { kind: 'sauce', group: 'food', covers: 'liquid flavoring condiment', example: 'soy sauce fish sauce' },
  { kind: 'sugar', group: 'food', covers: 'sweet crystal or syrup', example: 'brown sugar ice sugar' },
  { kind: 'salt', group: 'food', covers: 'mineral seasoning crystal', example: 'sea salt rock salt' },
  { kind: 'spice', group: 'food', covers: 'aromatic dried flavoring', example: 'five spice hot spice' },
  { kind: 'drink', group: 'food', covers: 'general beverage', example: 'cold drink soft drink' },

  // Earth, water, sky, weather
  { kind: 'land', group: 'earth', covers: 'ground territory or region', example: 'wet land high land' },
  { kind: 'mountain', group: 'earth', covers: 'high rocky peak', example: 'fire mountain ice mountain' },
  { kind: 'hill', group: 'earth', covers: 'rounded low elevation', example: 'sand hill ant hill' },
  { kind: 'valley', group: 'earth', covers: 'low trough between slopes', example: 'river valley rift valley' },
  { kind: 'cave', group: 'earth', covers: 'hollow space in rock', example: 'ice cave sea cave' },
  { kind: 'island', group: 'earth', covers: 'land ringed by water', example: 'coral island heat island' },
  { kind: 'shore', group: 'earth', covers: 'edge where water meets land', example: 'sea shore lake shore' },
  { kind: 'field', group: 'earth', covers: 'open flat expanse', example: 'rice field snow field' },
  { kind: 'forest', group: 'earth', covers: 'dense expanse of trees', example: 'rain forest bamboo forest' },
  { kind: 'desert', group: 'earth', covers: 'arid barren expanse', example: 'salt desert ice desert' },
  { kind: 'marsh', group: 'earth', covers: 'wet boggy ground', example: 'salt marsh peat marsh' },
  { kind: 'water', group: 'earth', covers: 'liquid water or body of water', example: 'spring water salt water' },
  { kind: 'river', group: 'earth', covers: 'flowing fresh channel', example: 'star river lava river' },
  { kind: 'lake', group: 'earth', covers: 'inland still water basin', example: 'salt lake crater lake' },
  { kind: 'sea', group: 'earth', covers: 'vast open water or expanse', example: 'cloud sea sand sea' },
  { kind: 'spring', group: 'earth', covers: 'water welling from ground', example: 'hot spring mineral spring' },
  { kind: 'wave', group: 'earth', covers: 'moving ridge in water or field', example: 'heat wave sound wave' },
  { kind: 'wind', group: 'earth', covers: 'moving air current', example: 'trade wind tail wind' },
  { kind: 'rain', group: 'earth', covers: 'falling drops from sky', example: 'acid rain star rain' },
  { kind: 'snow', group: 'earth', covers: 'frozen white flakes', example: 'spring snow wet snow' },
  { kind: 'ice', group: 'earth', covers: 'frozen solid water', example: 'dry ice sea ice' },
  { kind: 'cloud', group: 'earth', covers: 'floating mist or mass', example: 'storm cloud dust cloud' },
  { kind: 'storm', group: 'earth', covers: 'violent weather disturbance', example: 'sand storm thunder storm' },
  { kind: 'fire', group: 'earth', covers: 'burning flame or glow', example: 'wild fire marsh fire' },
  { kind: 'light', group: 'earth', covers: 'shining beam or glow', example: 'sun light north light' },
  { kind: 'star', group: 'earth', covers: 'luminous sky body', example: 'north star fall star' },
  { kind: 'moon', group: 'earth', covers: 'orbiting night satellite', example: 'new moon harvest moon' },

  // Materials & substances
  { kind: 'stone', group: 'matter', covers: 'hard rock or mineral gem', example: 'grind stone magnet stone' },
  { kind: 'rock', group: 'matter', covers: 'large mineral mass', example: 'fire rock bed rock' },
  { kind: 'sand', group: 'matter', covers: 'fine loose mineral grains', example: 'quick sand glass sand' },
  { kind: 'clay', group: 'matter', covers: 'moldable wet earth', example: 'potter clay red clay' },
  { kind: 'mud', group: 'matter', covers: 'soft wet earth', example: 'hot mud sea mud' },
  { kind: 'dust', group: 'matter', covers: 'fine airborne powder', example: 'star dust gold dust' },
  { kind: 'powder', group: 'matter', covers: 'ground dry fine particles', example: 'fire powder soap powder' },
  { kind: 'ash', group: 'matter', covers: 'burned grey residue', example: 'wood ash volcano ash' },
  { kind: 'metal', group: 'matter', covers: 'hard shiny conductive element', example: 'light metal rare metal' },
  { kind: 'iron', group: 'matter', covers: 'heavy strong gray metal', example: 'cast iron flat iron' },
  { kind: 'gold', group: 'matter', covers: 'precious yellow metal', example: 'fool gold black gold' },
  { kind: 'glass', group: 'matter', covers: 'clear brittle fused silica', example: 'eye glass hour glass' },
  { kind: 'paper', group: 'matter', covers: 'thin pressed writing sheet', example: 'sand paper news paper' },
  { kind: 'cloth', group: 'matter', covers: 'woven fabric sheet', example: 'oil cloth table cloth' },
  { kind: 'silk', group: 'matter', covers: 'fine glossy spun fiber', example: 'spider silk corn silk' },
  { kind: 'wool', group: 'matter', covers: 'soft curly fleece or fiber', example: 'steel wool glass wool' },
  { kind: 'rope', group: 'matter', covers: 'thick twisted cord', example: 'jump rope anchor rope' },
  { kind: 'thread', group: 'matter', covers: 'thin sewing strand', example: 'gold thread silk thread' },
  { kind: 'wire', group: 'matter', covers: 'thin metal strand', example: 'barb wire live wire' },
  { kind: 'wax', group: 'matter', covers: 'soft meltable seal substance', example: 'bee wax ear wax' },
  { kind: 'glue', group: 'matter', covers: 'sticky binding paste', example: 'wood glue bone glue' },
  { kind: 'ink', group: 'matter', covers: 'writing or printing fluid', example: 'squid ink red ink' },
  { kind: 'paint', group: 'matter', covers: 'colored coating liquid', example: 'oil paint face paint' },
  { kind: 'dye', group: 'matter', covers: 'coloring soak substance', example: 'blue dye root dye' },
  { kind: 'medicine', group: 'matter', covers: 'healing drug or remedy', example: 'sleep medicine herb medicine' },
  { kind: 'poison', group: 'matter', covers: 'harmful toxic substance', example: 'arrow poison rat poison' },
  { kind: 'gas', group: 'matter', covers: 'air-like fluid substance', example: 'marsh gas laugh gas' },
  { kind: 'smoke', group: 'matter', covers: 'rising visible vapor from fire', example: 'signal smoke wood smoke' },
  { kind: 'liquid', group: 'matter', covers: 'flowing wet substance', example: 'clean liquid wash liquid' },
  { kind: 'gem', group: 'matter', covers: 'cut precious mineral crystal', example: 'blue gem sea gem' },

  // Tools, weapons, machines
  { kind: 'tool', group: 'tool', covers: 'general hand implement', example: 'cut tool measure tool' },
  { kind: 'machine', group: 'tool', covers: 'powered mechanical device', example: 'wash machine sew machine' },
  { kind: 'knife', group: 'tool', covers: 'handled cutting blade', example: 'pocket knife butter knife' },
  { kind: 'blade', group: 'tool', covers: 'sharp flat cutting edge', example: 'saw blade grass blade' },
  { kind: 'sword', group: 'tool', covers: 'long fighting blade', example: 'broad sword bamboo sword' },
  { kind: 'axe', group: 'tool', covers: 'heavy chopping head on handle', example: 'hand axe fire axe' },
  { kind: 'saw', group: 'tool', covers: 'toothed cutting blade', example: 'hand saw chain saw' },
  { kind: 'hammer', group: 'tool', covers: 'heavy striking tool', example: 'war hammer claw hammer' },
  { kind: 'needle', group: 'tool', covers: 'thin sharp piercing shaft', example: 'pine needle compass needle' },
  { kind: 'pin', group: 'tool', covers: 'small fastening peg', example: 'hair pin safety pin' },
  { kind: 'nail', group: 'tool', covers: 'driven metal spike', example: 'iron nail finger nail' },
  { kind: 'hook', group: 'tool', covers: 'curved catching bar', example: 'fish hook coat hook' },
  { kind: 'key', group: 'tool', covers: 'shaped opener or code', example: 'master key house key' },
  { kind: 'lock', group: 'tool', covers: 'fastening security latch', example: 'pad lock canal lock' },
  { kind: 'net', group: 'tool', covers: 'knotted catching mesh', example: 'fish net hair net' },
  { kind: 'trap', group: 'tool', covers: 'snare or catching device', example: 'mouse trap fly trap' },
  { kind: 'wheel', group: 'tool', covers: 'turning round disk', example: 'water wheel spin wheel' },
  { kind: 'stick', group: 'tool', covers: 'slender rod or shaft', example: 'walk stick chop stick' },
  { kind: 'pole', group: 'tool', covers: 'long straight post', example: 'flag pole fish pole' },
  { kind: 'chain', group: 'tool', covers: 'linked metal line', example: 'key chain food chain' },
  { kind: 'mirror', group: 'tool', covers: 'reflecting smooth surface', example: 'hand mirror water mirror' },
  { kind: 'lamp', group: 'tool', covers: 'artificial light fixture', example: 'oil lamp street lamp' },
  { kind: 'clock', group: 'tool', covers: 'time-telling instrument', example: 'sand clock wall clock' },
  { kind: 'bell', group: 'tool', covers: 'ringing hollow cup', example: 'door bell wind bell' },
  { kind: 'drum', group: 'tool', covers: 'struck resonant percussion', example: 'ear drum war drum' },
  { kind: 'flute', group: 'tool', covers: 'blown hollow pipe instrument', example: 'bamboo flute nose flute' },
  { kind: 'brush', group: 'tool', covers: 'bristled sweeping or painting tool', example: 'tooth brush paint brush' },
  { kind: 'broom', group: 'tool', covers: 'long-handled floor sweeper', example: 'witch broom straw broom' },
  { kind: 'fan', group: 'tool', covers: 'air-moving waving blade', example: 'hand fan electric fan' },
  { kind: 'bow', group: 'tool', covers: 'bent shooting or playing arc', example: 'rain bow cross bow' },
  { kind: 'arrow', group: 'tool', covers: 'pointed flying shaft', example: 'fire arrow sign arrow' },
  { kind: 'shield', group: 'tool', covers: 'protective guard plate', example: 'wind shield heat shield' },

  // Vessels, clothing, furniture
  { kind: 'pot', group: 'vessel', covers: 'deep cooking or holding vessel', example: 'tea pot flower pot' },
  { kind: 'pan', group: 'vessel', covers: 'flat shallow cooking vessel', example: 'fry pan dust pan' },
  { kind: 'bowl', group: 'vessel', covers: 'round open eating dish', example: 'rice bowl fish bowl' },
  { kind: 'cup', group: 'vessel', covers: 'small hand-held drinking vessel', example: 'tea cup acorn cup' },
  { kind: 'bottle', group: 'vessel', covers: 'narrow-necked liquid container', example: 'water bottle ink bottle' },
  { kind: 'jar', group: 'vessel', covers: 'wide-mouthed storage vessel', example: 'honey jar clay jar' },
  { kind: 'box', group: 'vessel', covers: 'rigid walled container', example: 'mail box music box' },
  { kind: 'bag', group: 'vessel', covers: 'soft flexible carrying sack', example: 'book bag tea bag' },
  { kind: 'basket', group: 'vessel', covers: 'woven carrying container', example: 'bread basket gift basket' },
  { kind: 'bottle', group: 'vessel', covers: 'narrow-necked vessel', example: 'glass bottle' },
  { kind: 'coat', group: 'wear', covers: 'outer protective garment', example: 'rain coat metal coat' },
  { kind: 'shirt', group: 'wear', covers: 'upper body garment', example: 'sleep shirt sweat shirt' },
  { kind: 'hat', group: 'wear', covers: 'head covering', example: 'sun hat straw hat' },
  { kind: 'shoe', group: 'wear', covers: 'foot covering', example: 'horse shoe snow shoe' },
  { kind: 'belt', group: 'wear', covers: 'waist strap or encircling band', example: 'seat belt star belt' },
  { kind: 'ring', group: 'wear', covers: 'circular band', example: 'ear ring key ring' },
  { kind: 'mask', group: 'wear', covers: 'face cover', example: 'gas mask death mask' },
  { kind: 'bed', group: 'home', covers: 'sleeping frame or flat base', example: 'river bed flower bed' },
  { kind: 'table', group: 'home', covers: 'flat raised work surface', example: 'water table time table' },
  { kind: 'chair', group: 'home', covers: 'backed seat', example: 'wheel chair arm chair' },
  { kind: 'blanket', group: 'home', covers: 'wide covering cloth', example: 'snow blanket fire blanket' },

  // Buildings, places, paths, vehicles
  { kind: 'house', group: 'place', covers: 'dwelling or sheltered structure', example: 'green house light house' },
  { kind: 'room', group: 'place', covers: 'enclosed interior space', example: 'bed room class room' },
  { kind: 'hall', group: 'place', covers: 'large public chamber', example: 'town hall music hall' },
  { kind: 'shop', group: 'place', covers: 'retail store or workshop', example: 'book shop tea shop' },
  { kind: 'store', group: 'place', covers: 'goods shop or storage place', example: 'book store drug store' },
  { kind: 'tower', group: 'place', covers: 'tall narrow structure', example: 'watch tower water tower' },
  { kind: 'bridge', group: 'place', covers: 'span crossing a gap', example: 'foot bridge draw bridge' },
  { kind: 'wall', group: 'place', covers: 'upright enclosing barrier', example: 'fire wall sea wall' },
  { kind: 'door', group: 'place', covers: 'hinged or sliding entrance', example: 'trap door back door' },
  { kind: 'gate', group: 'place', covers: 'outer passage barrier', example: 'water gate city gate' },
  { kind: 'window', group: 'place', covers: 'framed light opening', example: 'shop window rose window' },
  { kind: 'roof', group: 'place', covers: 'top shelter cover', example: 'sun roof tin roof' },
  { kind: 'road', group: 'place', covers: 'built travel strip', example: 'rail road silk road' },
  { kind: 'path', group: 'place', covers: 'narrow route or track', example: 'foot path flight path' },
  { kind: 'street', group: 'place', covers: 'town lined road', example: 'main street back street' },
  { kind: 'garden', group: 'place', covers: 'tended growing plot', example: 'tea garden zoo garden' },
  { kind: 'farm', group: 'place', covers: 'agricultural growing land', example: 'wind farm fish farm' },
  { kind: 'town', group: 'place', covers: 'settled human cluster', example: 'home town ghost town' },
  { kind: 'city', group: 'place', covers: 'large dense urban settlement', example: 'capital city port city' },
  { kind: 'place', group: 'place', covers: 'general location or site', example: 'work place birth place' },
  { kind: 'boat', group: 'vehicle', covers: 'small open water craft', example: 'life boat row boat' },
  { kind: 'ship', group: 'vehicle', covers: 'large sea or space craft', example: 'war ship air ship' },
  { kind: 'cart', group: 'vehicle', covers: 'wheeled carrying vehicle', example: 'hand cart fire cart' },
  { kind: 'car', group: 'vehicle', covers: 'self-powered road vehicle', example: 'race car cable car' },
  { kind: 'train', group: 'vehicle', covers: 'linked rail vehicle', example: 'night train freight train' },
  { kind: 'plane', group: 'vehicle', covers: 'winged flying craft', example: 'sea plane war plane' },

  // People, records, speech, core abstract kinds
  { kind: 'person', group: 'person', covers: 'gender-free human role or agent', example: 'post person fire person' },
  { kind: 'book', group: 'media', covers: 'bound written work', example: 'note book cook book' },
  { kind: 'card', group: 'media', covers: 'stiff flat information slip', example: 'post card name card' },
  { kind: 'map', group: 'media', covers: 'drawn spatial chart', example: 'star map road map' },
  { kind: 'sign', group: 'media', covers: 'visible symbol or marker', example: 'road sign hand sign' },
  { kind: 'mark', group: 'media', covers: 'visible spot stamp or grade', example: 'birth mark water mark' },
  { kind: 'letter', group: 'media', covers: 'written message or character', example: 'love letter air letter' },
  { kind: 'word', group: 'media', covers: 'spoken or written unit', example: 'pass word loan word' },
  { kind: 'name', group: 'media', covers: 'identifying title', example: 'nick name pen name' },
  { kind: 'story', group: 'media', covers: 'told narrative', example: 'folk story ghost story' },
  { kind: 'sound', group: 'media', covers: 'heard vibration or noise', example: 'echo sound heart sound' },
  { kind: 'music', group: 'media', covers: 'arranged melody and rhythm', example: 'folk music night music' },
  { kind: 'game', group: 'abstract', covers: 'played contest or pastime', example: 'board game ball game' },
  { kind: 'art', group: 'abstract', covers: 'practiced craft or skill', example: 'war art paper art' },
  { kind: 'study', group: 'abstract', covers: 'branch of knowledge', example: 'star study life study' },
  { kind: 'law', group: 'abstract', covers: 'binding rule body', example: 'sea law trade law' },
  { kind: 'time', group: 'abstract', covers: 'period span or moment', example: 'day time spring time' },
  { kind: 'day', group: 'abstract', covers: 'named calendar day', example: 'birth day sun day' },
  { kind: 'disease', group: 'abstract', covers: 'named illness or affliction', example: 'sea disease bone disease' },
  { kind: 'force', group: 'abstract', covers: 'acting physical power', example: 'wind force water force' },
  { kind: 'state', group: 'abstract', covers: 'condition or mode of being', example: 'sleep state solid state' },
  { kind: 'act', group: 'abstract', covers: 'bounded action or deed', example: 'kind act brave act' },
  { kind: 'way', group: 'abstract', covers: 'method manner or path', example: 'air way high way' },
  { kind: 'part', group: 'abstract', covers: 'component piece of a whole', example: 'spare part body part' },
  { kind: 'thing', group: 'abstract', covers: 'general concrete fallback only when no specific kind fits', example: 'play thing' },
]

function buildKindList(vocab: ReturnType<typeof loadVocab>): KindSeed[] {
  const seen = new Set<string>()
  const valid: KindSeed[] = []
  const missing: string[] = []
  for (const item of KIND_SEEDS) {
    if (seen.has(item.kind)) continue
    seen.add(item.kind)
    if (vocab.byConcept.has(item.kind)) {
      valid.push(item)
    } else {
      missing.push(item.kind)
    }
  }
  if (missing.length > 0) {
    console.log(`Note: ${missing.length} kind seeds not in 3,700 bases (skipped): ${missing.join(', ')}`)
  }
  return valid
}

function buildPlantsGold(
  vocab: ReturnType<typeof loadVocab>,
  brysbaert: ReturnType<typeof loadBrysbaert>,
) {
  const rows = readCsv<{ term: string; parts: string; kind: string }>(PATHS.v4PlantCsv)
  return rows.map(r => {
    const term = r.term.trim().toLowerCase()
    const baseHit = vocab.byConcept.has(term) || vocab.byConcept.has(term.replace(/\s+/g, '_'))
    const bry = brysbaert.get(term)
    const known = bry ? Math.max(0.55, Math.min(0.99, bry.percentKnown)) : 0.85
    return {
      id: slugId('plant', term),
      term,
      v4_parts: r.parts.trim(),
      v4_kind: r.kind.trim(),
      is_base_v24: baseHit ? 'yes' : 'no',
      known: known.toFixed(2),
    }
  })
}

function cleanEnglishGloss(raw: string): string {
  // Take first clean short English gloss from CEDICT-like entries
  const first = raw
    .split(/[;/,]/)[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/^to\s+/i, '')
    .replace(/^a\s+|^an\s+|^the\s+/i, '')
    .trim()
    .toLowerCase()
  return first
}

function buildChineseHoldout(
  vocab: ReturnType<typeof loadVocab>,
  brysbaert: ReturnType<typeof loadBrysbaert>,
  kindSet: Set<string>,
  targetCount = 500,
) {
  const rows = loadChineseCompounds()
  const candidates: Array<{
    hash: number
    hsk: number
    chinese: string
    pinyin: string
    english: string
    parts: string
    literal: string
    literal_bases: string
    known: number
    concreteness: number
    group: string
  }> = []

  const seenEnglish = new Set<string>()
  const seenChinese = new Set<string>()
  const BAD_PHRASE = /\b(sb|sth|and|or|if|not|each|every|some|any|very|to|of|for|with|from|into|onto|up|down|out|in|on|at)\b/

  for (const row of rows) {
    const chars = [...row.chinese.trim()]
    if (chars.length < 2 || chars.length > 3) continue
    if (seenChinese.has(row.chinese)) continue

    const english = cleanEnglishGloss(row.english)
    if (!english || english.length < 3 || english.length > 24) continue
    if (!/^[a-z][a-z\s-]*$/.test(english)) continue
    if (english.split(/\s+/).length > 2) continue
    if (BAD_PHRASE.test(english)) continue
    if (seenEnglish.has(english)) continue

    // Exclude anything that is already a 1-word seated base in Tune v24
    const key = english.replace(/[\s-]+/g, '_')
    if (vocab.byConcept.has(english) || vocab.byConcept.has(key)) continue
    if (resolveSingleWord(english, vocab)) continue

    // Require literal parts to map cleanly onto 2..3 distinct bases, ending on a concrete kind head
    const litSegments = row.literal
      .split('+')
      .map(s => s.trim())
      .filter(Boolean)
    if (litSegments.length < 2 || litSegments.length > 3) continue

    const mappedParts: string[] = []
    let cleanLit = true
    for (const seg of litSegments) {
      if (seg.split(/\s+/).length > 3) {
        cleanLit = false
        break
      }
      const { bases } = mapTextToBases(seg, vocab, false)
      if (bases.length === 0) {
        cleanLit = false
        break
      }
      mappedParts.push(bases[0])
    }
    if (!cleanLit) continue
    if (new Set(mappedParts).size < 2) continue

    const head = mappedParts[mappedParts.length - 1]
    if (!kindSet.has(head)) continue

    // Require high Brysbaert concreteness (>= 3.4) so held-out set tests concrete picture naming
    const bry = brysbaert.get(english) ?? brysbaert.get(english.replace(/\s+/g, ''))
    if (!bry) continue
    if (bry.concreteness < 3.4 || bry.percentKnown < 0.7) continue

    seenEnglish.add(english)
    seenChinese.add(row.chinese)

    const known = Math.max(0.5, Math.min(0.99, bry.percentKnown))

    candidates.push({
      hash: fnv1a(`${row.chinese}|${english}|tune-pilot-v2`),
      hsk: row.hsk,
      chinese: row.chinese,
      pinyin: row.pinyin,
      english,
      parts: row.parts,
      literal: row.literal,
      literal_bases: mappedParts.join(' '),
      known,
      concreteness: bry.concreteness,
      group: head,
    })
  }

  // Deterministic stratified selection: prefer groups with >= 4 siblings so lineup tests are real
  const groupCounts = new Map<string, number>()
  for (const c of candidates) {
    groupCounts.set(c.group, (groupCounts.get(c.group) ?? 0) + 1)
  }

  candidates.sort((a, b) => {
    const aRich = (groupCounts.get(a.group) ?? 0) >= 4 ? 0 : 1
    const bRich = (groupCounts.get(b.group) ?? 0) >= 4 ? 0 : 1
    if (aRich !== bRich) return aRich - bRich
    const aSingle = a.english.includes(' ') ? 1 : 0
    const bSingle = b.english.includes(' ') ? 1 : 0
    if (aSingle !== bSingle) return aSingle - bSingle
    const aHsk = a.hsk <= 6 ? 0 : 1
    const bHsk = b.hsk <= 6 ? 0 : 1
    if (aHsk !== bHsk) return aHsk - bHsk
    return a.hash - b.hash
  })

  return candidates.slice(0, targetCount).map(c => ({
    id: slugId('zh', c.english),
    chinese: c.chinese,
    pinyin: c.pinyin,
    english: c.english,
    parts: c.parts,
    literal: c.literal,
    literal_bases: c.literal_bases,
    hsk: String(c.hsk),
    known: c.known.toFixed(2),
    group: `zh_${c.group}`,
  }))
}

function main() {
  const commit = hasFlag('--commit')
  const vocab = loadVocab()
  const brysbaert = loadBrysbaert()

  const kinds = buildKindList(vocab)
  const kindSet = new Set(kinds.map(k => k.kind))
  const plants = buildPlantsGold(vocab, brysbaert)
  const chinese = buildChineseHoldout(vocab, brysbaert, kindSet, 500)
  const askHard = loadAskHard().map(row => {
    const rawParts = row.name
      .split('+')
      .map(s => s.trim())
      .filter(Boolean)
    const mapped = rawParts.map(p => mapTextToBases(p, vocab, false).bases[0] ?? p)
    return {
      id: slugId('ask', row.word),
      word: row.word,
      kind: row.kind,
      described: row.described,
      traits: row.traits,
      hand_name: row.name,
      hand_bases: mapped.join(' '),
      all_in_v24: mapped.every(b => vocab.byConcept.has(b)) ? 'yes' : 'no',
      why: row.why,
    }
  })

  // Build unified 500-thing pilot manifest:
  // The 52 non-base v4 plants + 448 held-out concrete Chinese compounds = 500 non-base compounds
  const pilot: PilotItem[] = []
  const seenTerm = new Set<string>()

  for (const p of plants) {
    if (p.is_base_v24 === 'yes') continue
    seenTerm.add(p.term)
    pilot.push({
      id: p.id,
      term: p.term,
      source: 'plant_v4',
      group: 'plant_v4',
      genus: '',
      hint_kind: 'plant',
      gloss: `${p.term} (plant; v4: ${p.v4_parts})`,
      known: Number(p.known),
      is_base: false,
      v4_parts: p.v4_parts,
      holdout_chinese: '',
      holdout_literal: '',
      holdout_bases: '',
    })
  }

  for (const c of chinese) {
    if (pilot.length >= 500) break
    if (seenTerm.has(c.english)) continue
    seenTerm.add(c.english)
    pilot.push({
      id: c.id,
      term: c.english,
      source: 'chinese_holdout',
      group: c.group,
      genus: '',
      hint_kind: c.group.replace(/^zh_/, ''),
      gloss: c.english,
      known: Number(c.known),
      is_base: false,
      v4_parts: '',
      holdout_chinese: c.chinese,
      holdout_literal: c.literal,
      holdout_bases: c.literal_bases,
    })
  }

  const basePlants = plants.filter(p => p.is_base_v24 === 'yes').length
  const compoundPlants = plants.length - basePlants
  const askAllV24 = askHard.filter(a => a.all_in_v24 === 'yes').length

  console.log(`=== Stage 0: Gold Sets & Preferred Kind List ===`)
  console.log(`Seated v24 bases loaded:   ${vocab.byConcept.size}`)
  console.log(`Preferred concrete kinds:  ${kinds.length} (all verified in form.csv)`)
  console.log(`v4 plants gold:            ${plants.length} (${basePlants} already 1-word bases in v24, ${compoundPlants} need compounds)`)
  console.log(`Chinese held-out gold:     ${chinese.length} compounds (strictly excluded from witnesses)`)
  console.log(`ask-hard snapshot:         ${askHard.length} rows (${askAllV24} fully mappable to v24 bases)`)
  console.log(`Unified pilot manifest:    ${pilot.length} items (${compoundPlants} non-base plants + ${pilot.length - compoundPlants} Chinese held-out)`)

  if (!commit) {
    console.log(`\nDry run only. Re-run with --commit to write kind.csv and gold/*.csv.`)
    return
  }

  writeCsv(PATHS.kindCsv, ['kind', 'group', 'covers', 'example'], kinds)
  writeCsv(
    path.join(PATHS.goldDir, 'plants-v4.csv'),
    ['id', 'term', 'v4_parts', 'v4_kind', 'is_base_v24', 'known'],
    plants,
  )
  writeCsv(
    path.join(PATHS.goldDir, 'chinese.csv'),
    ['id', 'chinese', 'pinyin', 'english', 'parts', 'literal', 'literal_bases', 'hsk', 'known', 'group'],
    chinese,
  )
  writeCsv(
    path.join(PATHS.goldDir, 'ask-hard.csv'),
    ['id', 'word', 'kind', 'described', 'traits', 'hand_name', 'hand_bases', 'all_in_v24', 'why'],
    askHard,
  )
  writeCsv(
    path.join(PATHS.goldDir, 'pilot.csv'),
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
    pilot.map(item => ({ ...item, is_base: item.is_base ? 'yes' : 'no' })),
  )

  console.log(`\nWrote:`)
  console.log(`  ${PATHS.kindCsv}`)
  console.log(`  ${path.join(PATHS.goldDir, 'plants-v4.csv')}`)
  console.log(`  ${path.join(PATHS.goldDir, 'chinese.csv')}`)
  console.log(`  ${path.join(PATHS.goldDir, 'ask-hard.csv')}`)
  console.log(`  ${path.join(PATHS.goldDir, 'pilot.csv')}`)
}

main()
