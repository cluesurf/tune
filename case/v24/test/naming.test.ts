import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WEIGHTS,
  loadKinds,
  loadSharedPins,
  loadVocab,
  mapTextToBases,
  type Profile,
  type ScoreRecord,
} from '../code/naming/shared'
import { solveAssignment } from '../code/naming/assign'

describe('v24 compound naming pilot invariants', () => {
  const vocab = loadVocab()
  const kinds = loadKinds()
  const sharedPins = loadSharedPins(vocab)

  it('loads all 3,700 seated Tune v24 bases and verified kind.csv heads', () => {
    expect(vocab.byConcept.size).toBe(3700)
    expect(kinds.size).toBeGreaterThanOrEqual(180)
    for (const k of kinds.keys()) {
      expect(vocab.byConcept.has(k)).toBe(true)
    }
  })

  it('loads shared hand-pinned compounds from deck/code/base/word/compound.csv', () => {
    expect(sharedPins.size).toBeGreaterThan(200)
    const aloe = sharedPins.get('aloe')
    expect(aloe?.parts).toEqual(['gel', 'plant'])
  })

  it('enforces gender-free agent mapping (man -> person) when ungendered', () => {
    const mapped = mapTextToBases('fire man', vocab, false)
    expect(mapped.bases).toEqual(['fire', 'person'])
    const gendered = mapTextToBases('fire man', vocab, true)
    expect(gendered.bases).toEqual(['fire', 'man'])
  })

  it('spells and decodes compounds unambiguously via v24 rule.ts', () => {
    for (const sample of [
      ['sun', 'flower'],
      ['lion', 'tooth'],
      ['river', 'horse'],
      ['fire', 'medicine'],
      ['marsh', 'sun', 'flower'],
    ]) {
      const res = vocab.spellTune(sample)
      expect(res.form.length).toBeGreaterThan(4)
      expect(res.unambiguous).toBe(true)
      expect(res.readings).toBe(1)
    }
  })

  it('locks shared pins first and resolves name collisions deterministically via repair', () => {
    const profiles: Profile[] = [
      {
        id: 'test:sunflower',
        term: 'sunflower',
        group: 'flower',
        genus: '',
        gloss: 'tall yellow flower that turns to the sun',
        kind: 'flower',
        kind_base: 'flower',
        feeling: 'bright',
        known: 0.98,
        gendered: false,
        traits: [
          { facet: 'behavior', value: 'turns to sun', salience: 5, source: 'test', bases: ['turn', 'sun'], distinct: 1, weight: 1 },
          { facet: 'look', value: 'yellow', salience: 4, source: 'test', bases: ['yellow'], distinct: 0.5, weight: 0.4 },
        ],
      },
      {
        id: 'test:marigold',
        term: 'marigold',
        group: 'flower',
        genus: '',
        gloss: 'bright orange-gold garden flower',
        kind: 'flower',
        kind_base: 'flower',
        feeling: '',
        known: 0.72,
        gendered: false,
        traits: [
          { facet: 'look', value: 'gold', salience: 5, source: 'test', bases: ['gold'], distinct: 0.9, weight: 0.9 },
          { facet: 'look', value: 'sun', salience: 3, source: 'test', bases: ['sun'], distinct: 0.4, weight: 0.24 },
        ],
      },
    ]

    const scoresById = new Map<string, ScoreRecord[]>([
      [
        'test:sunflower',
        [
          {
            id: 'test:sunflower',
            term: 'sunflower',
            name: ['sun', 'flower'],
            pattern: 'story',
            from: ['test'],
            identify: 1,
            obvious: 1,
            vivid: 0.9,
            agree: 1,
            kind_preferred: true,
            uses_filler: false,
            length: 0,
            base_score: 0.95,
            trait_weights: [1],
            llm_scored: true,
          },
        ],
      ],
      [
        'test:marigold',
        [
          {
            id: 'test:marigold',
            term: 'marigold',
            name: ['sun', 'flower'],
            pattern: 'look',
            from: ['test'],
            identify: 0.67,
            obvious: 0.3,
            vivid: 0.85,
            agree: 0,
            kind_preferred: true,
            uses_filler: false,
            length: 0,
            base_score: 0.5,
            trait_weights: [0.3],
            llm_scored: true,
          },
          {
            id: 'test:marigold',
            term: 'marigold',
            name: ['gold', 'flower'],
            pattern: 'look',
            from: ['test'],
            identify: 1,
            obvious: 0.6,
            vivid: 0.9,
            agree: 0.5,
            kind_preferred: true,
            uses_filler: false,
            length: 0,
            base_score: 0.82,
            trait_weights: [0.9],
            llm_scored: true,
          },
        ],
      ],
    ])

    const res = solveAssignment(profiles, scoresById, sharedPins, DEFAULT_WEIGHTS, vocab, true)
    expect(res.assigned.length).toBe(2)
    expect(res.assigned[0].term).toBe('sunflower')
    expect(res.assigned[0].name).toEqual(['sun', 'flower'])
    expect(res.assigned[1].term).toBe('marigold')
    expect(res.assigned[1].name).toEqual(['gold', 'flower'])
    expect(res.assigned.every(a => a.tune_unambiguous)).toBe(true)
  })
})
