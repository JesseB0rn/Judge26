import { describe, expect, it } from 'vitest'
import {
  HeadToHeadConfigError,
  WRO_2026_ROBOSPORTS,
  forfeitScore,
  parseConfig,
  validateConfig,
} from '../src'

const codes = (input: unknown) => {
  const r = validateConfig(input)
  return r.ok ? [] : r.issues.map((i) => `${i.path}:${i.code}`)
}

describe('head-to-head configuration (M12-01)', () => {
  it('accepts the WRO 2026 defaults, also as JSON', () => {
    expect(validateConfig(WRO_2026_ROBOSPORTS).ok).toBe(true)
    expect(parseConfig(JSON.parse(JSON.stringify(WRO_2026_ROBOSPORTS)))).toEqual(
      WRO_2026_ROBOSPORTS,
    )
  })

  it('accepts a national adaptation: larger balls, two matches, no random length', () => {
    const config = {
      schemaVersion: 1,
      matchesPerGame: 2,
      balls: [{ id: 'tennis', label: 'Tennis ball', value: 1, count: 5 }],
      gamePoints: { win: 2, tie: 1, loss: 0 },
    }
    expect(validateConfig(config).ok).toBe(true)
    expect(forfeitScore(config as never)).toEqual({ loser: 5, winner: 0 })
  })

  it('rejects what is not an object', () => {
    expect(codes(null)).toEqual([':type'])
    expect(codes([])).toEqual([':type'])
  })

  it('reports every problem with a path', () => {
    expect(
      codes({
        schemaVersion: 2,
        matchesPerGame: 0,
        balls: [
          { id: '1x', label: '', value: 0, count: 0, colour: 'x' },
          { id: 'a', label: 'A', value: 1.5, count: 100 },
          { id: 'a', label: 'A', value: 1, count: 1 },
          'purple',
        ],
        gamePoints: { win: 1, tie: 1, loss: 0, bonus: 1 },
        matchLengthMs: { min: 10, max: 5 },
        extra: true,
      }),
    ).toEqual([
      'extra:unknown_property',
      'schemaVersion:schema_version',
      'matchesPerGame:range',
      'balls[0].colour:unknown_property',
      'balls[0].id:id',
      'balls[0].label:required',
      'balls[0].value:value',
      'balls[0].count:range',
      'balls[1].value:value',
      'balls[1].count:range',
      'balls[2].id:duplicate_id',
      'balls[3]:type',
      'gamePoints.bonus:unknown_property',
      'gamePoints:order',
      'matchLengthMs:range',
    ])
  })

  it('requires balls and game points', () => {
    expect(codes({ schemaVersion: 1, matchesPerGame: 3, balls: [] })).toEqual([
      'balls:required',
      'gamePoints:required',
    ])
    expect(
      codes({
        ...WRO_2026_ROBOSPORTS,
        gamePoints: { win: '3', tie: 1, loss: 0 },
        matchLengthMs: { min: 1000, max: 2000, step: 1 },
      }),
    ).toEqual(['gamePoints.win:type', 'matchLengthMs.step:unknown_property'])
    expect(codes({ ...WRO_2026_ROBOSPORTS, matchLengthMs: 60 })).toEqual(['matchLengthMs:type'])
  })

  it('parseConfig throws with the issues', () => {
    expect(() => parseConfig({})).toThrow(HeadToHeadConfigError)
    try {
      parseConfig({})
    } catch (e) {
      expect((e as HeadToHeadConfigError).issues.length).toBeGreaterThan(0)
      expect((e as Error).message).toMatch(/^Invalid head-to-head configuration: /)
    }
  })
})
