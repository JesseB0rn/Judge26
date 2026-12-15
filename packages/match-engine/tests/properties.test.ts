import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  WRO_2026_ROBOSPORTS as WRO,
  computeStandings,
  evaluateGame,
  roundRobin,
  type MatchInput,
  type StandingsGame,
} from '../src'

// Property-based tests (ROADMAP.md, quality requirements: critical calculations; M12 §4).

/** A valid match: balls split between the halves, or a decisive case. */
const matchArb: fc.Arbitrary<MatchInput> = fc.oneof(
  fc
    .record({
      orangeA: fc.integer({ min: 0, max: 9 }),
      orangeB: fc.integer({ min: 0, max: 9 }),
      purpleA: fc.integer({ min: 0, max: 2 }),
      purpleB: fc.integer({ min: 0, max: 2 }),
    })
    .filter((m) => m.orangeA + m.orangeB <= 9 && m.purpleA + m.purpleB <= 2)
    .map((m) => ({
      balls: {
        a: { orange: m.orangeA, purple: m.purpleA },
        b: { orange: m.orangeB, purple: m.purpleB },
      },
    })),
  fc.record({
    end: fc.record({
      case: fc.constantFrom('red_area', 'not_started', 'member_touch', 'both_removed'),
      team: fc.constantFrom('a' as const, 'b' as const),
    }),
  }),
)
const gameArb = fc.array(matchArb, { minLength: 3, maxLength: 3 })

describe('properties (M12)', () => {
  it('a complete game awards 3 : 0, 0 : 3 or 1 : 1', () => {
    fc.assert(
      fc.property(gameArb, (matches) => {
        const r = evaluateGame(WRO, { matches })
        expect(r.valid).toBe(true)
        expect([
          [3, 0],
          [0, 3],
          [1, 1],
        ]).toContainEqual([r.points.a, r.points.b])
        expect(r.wins.a + r.wins.b + r.ties).toBe(3)
        for (const m of r.matches) {
          expect(m.score.a).toBeGreaterThanOrEqual(-4)
          expect(m.score.a).toBeLessThanOrEqual(9)
        }
      }),
    )
  })

  it('swapping the teams mirrors the result', () => {
    fc.assert(
      fc.property(gameArb, (matches) => {
        const swapped = matches.map((m): MatchInput => ({
          ...(m.balls ? { balls: { a: m.balls.b, b: m.balls.a } } : {}),
          ...(m.end ? { end: { case: m.end.case, team: m.end.team === 'a' ? 'b' : 'a' } } : {}),
        }))
        const r = evaluateGame(WRO, { matches })
        const s = evaluateGame(WRO, { matches: swapped })
        expect(s.points).toEqual({ a: r.points.b, b: r.points.a })
        expect(s.violations).toEqual({ a: r.violations.b, b: r.violations.a })
        expect(s.ballScore).toEqual({ a: r.ballScore.b, b: r.ballScore.a })
      }),
    )
  })

  it('standings do not depend on the order of the games', () => {
    const teams = ['A', 'B', 'C', 'D', 'E'].map((id) => ({ id, name: id }))
    const pairs = roundRobin(teams.map((t) => t.id))
    if (!pairs.ok) throw new Error('expected ok')
    const all = pairs.rotations.flatMap((r) => r.games)
    fc.assert(
      fc.property(
        fc.array(gameArb, { minLength: all.length, maxLength: all.length }),
        fc.integer(),
        (sheets, seed) => {
          const games: StandingsGame[] = all.map((p, i) => ({
            id: `g${i}`,
            a: p.a,
            b: p.b,
            status: 'finalized',
            input: { matches: sheets[i] ?? [] },
          }))
          const shuffled = [...games].sort(
            (x, y) =>
              ((Number(x.id.slice(1)) * 7919 + seed) % 97) -
              ((Number(y.id.slice(1)) * 7919 + seed) % 97),
          )
          const strip = (s: ReturnType<typeof computeStandings>) =>
            s.entries.map(({ games: _games, ...rest }) => rest)
          const one = computeStandings(WRO, teams, games)
          expect(strip(computeStandings(WRO, teams, shuffled))).toEqual(strip(one))
          // Every game hands out 4 points (3 + 0) or 2 points (1 + 1).
          const total = one.entries.reduce((sum, e) => sum + e.points, 0)
          const tied = one.entries.reduce((sum, e) => sum + e.tied, 0) / 2
          expect(total).toBe(3 * (games.length - tied) + 2 * tied)
        },
      ),
      { numRuns: 50 },
    )
  })

  it('a full round robin meets every pair exactly once', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 16 }), fc.integer(), (n, seed) => {
        const teams = Array.from({ length: n }, (_, i) => `T${i}`)
        const r = roundRobin(teams, { seed })
        if (!r.ok) throw new Error('expected ok')
        const keys = r.rotations.flatMap((x) => x.games.map((g) => [g.a, g.b].sort().join('|')))
        expect(keys).toHaveLength((n * (n - 1)) / 2)
        expect(new Set(keys).size).toBe(keys.length)
      }),
    )
  })
})
