import { describe, expect, it } from 'vitest'
import {
  DECISIVE_CASES,
  WRO_2026_ROBOSPORTS as WRO,
  computeStandings,
  decisiveCase,
  evaluateGame,
  forfeitScore,
  knockoutWinner,
  roundRobin,
  type GameInput,
  type MatchInput,
  type StandingsGame,
} from '../src'

// Roadmap fixtures M12-T01 – M12-T17 (ROADMAP.md §4).

const balls = (ao: number, ap: number, bo: number, bp: number): MatchInput => ({
  balls: { a: { orange: ao, purple: ap }, b: { orange: bo, purple: bp } },
})
const aWins = balls(0, 1, 5, 0) // A −2, B 5
const bWins = balls(5, 0, 0, 1)
const tie = balls(2, 0, 2, 0)

describe('match results (M12-01)', () => {
  it('M12-T01: ball score is orange +1, purple −2 on the own half; lower wins', () => {
    const r = evaluateGame(WRO, { matches: [balls(2, 1, 6, 1), tie, tie] })
    expect(r.matches[0]).toMatchObject({ score: { a: 0, b: 4 }, winner: 'a', complete: true })
    expect(r.matches[0]?.formula).toBe('A 0 : 4 B → A')
  })

  it('M12-T02: equal ball scores tie the match', () => {
    const r = evaluateGame(WRO, { matches: [tie, tie, tie] })
    expect(r.matches.map((m) => m.winner)).toEqual([null, null, null])
  })

  it('M12-T03: a violation loses the match 9 : −4 and counts', () => {
    const r = evaluateGame(WRO, {
      matches: [{ end: { case: 'red_area', team: 'b' } }, tie, tie],
    })
    expect(r.matches[0]).toMatchObject({ score: { a: -4, b: 9 }, winner: 'a', violation: 'b' })
    expect(r.matches[0]?.formula).toContain('row 9')
    expect(r.violations).toEqual({ a: 0, b: 1 })
  })

  it('M12-T04: robots not starting loses the match without a violation', () => {
    const r = evaluateGame(WRO, {
      matches: [{ end: { case: 'not_started', team: 'b' } }, tie, tie],
    })
    expect(r.matches[0]).toMatchObject({ score: { a: -4, b: 9 }, winner: 'a', violation: null })
    expect(r.violations).toEqual({ a: 0, b: 0 })
  })

  it('M12-T05: accidental contact stops the match and scores the balls', () => {
    const r = evaluateGame(WRO, {
      matches: [{ ...balls(3, 0, 1, 0), end: { case: 'contact_accidental', team: 'a' } }, tie, tie],
    })
    expect(r.matches[0]).toMatchObject({
      score: { a: 3, b: 1 },
      winner: 'b',
      case: 'contact_accidental',
      violation: null,
    })
  })

  it('the forfeit score follows the balls in play (9 : −4 in 2026)', () => {
    expect(forfeitScore(WRO)).toEqual({ loser: 9, winner: -4 })
  })
})

describe('game results (M12-01)', () => {
  it('M12-T06: one win and two ties wins the game 3 : 0', () => {
    const r = evaluateGame(WRO, { matches: [aWins, tie, tie] })
    expect(r).toMatchObject({ winner: 'a', points: { a: 3, b: 0 }, wins: { a: 1, b: 0 }, ties: 2 })
    expect(r.ballScore).toEqual({ a: 2, b: 9 })
  })

  it('M12-T07: one win each and a tie, or three ties, is a tied game 1 : 1', () => {
    expect(evaluateGame(WRO, { matches: [aWins, bWins, tie] }).points).toEqual({ a: 1, b: 1 })
    expect(evaluateGame(WRO, { matches: [tie, tie, tie] }).points).toEqual({ a: 1, b: 1 })
  })

  it('two wins of three wins the game', () => {
    expect(evaluateGame(WRO, { matches: [bWins, aWins, bWins] })).toMatchObject({
      winner: 'b',
      points: { a: 0, b: 3 },
    })
  })

  it('M12-T08: a failed robot check forfeits the game: every match 9 : −4, 3 : 0', () => {
    const r = evaluateGame(WRO, { matches: [aWins], forfeit: { case: 'robot_check', team: 'b' } })
    expect(r.valid).toBe(true)
    expect(r.forfeit).toEqual({ case: 'robot_check', team: 'b' })
    expect(r.matches.map((m) => m.score)).toEqual(Array(3).fill({ a: -4, b: 9 }))
    expect(r.points).toEqual({ a: 3, b: 0 })
    expect(r.violations).toEqual({ a: 0, b: 1 })
  })

  it('a second no-show forfeits the game; the first loses one match', () => {
    expect(decisiveCase('no_show')?.levels).toEqual(['match', 'game'])
    const one = evaluateGame(WRO, { matches: [{ end: { case: 'no_show', team: 'a' } }, tie, tie] })
    expect(one.points).toEqual({ a: 0, b: 3 })
  })

  it('M12-T09: impossible, negative or fractional ball counts are rejected', () => {
    const r = evaluateGame(WRO, {
      matches: [
        balls(5, 0, 5, 0), // 10 orange, 9 in play
        balls(-1, 0, 0, 0),
        { balls: { a: { orange: 1.5, purple: 0 }, b: { orange: 0, purple: 0, green: 1 } } },
      ],
    })
    expect(r.valid).toBe(false)
    expect(r.issues.map((i) => [i.path, i.code])).toEqual([
      ['matches[0].balls', 'too_many_balls'],
      ['matches[1].balls.a.orange', 'ball_count'],
      ['matches[2].balls.a.orange', 'ball_count'],
      ['matches[2].balls.b.green', 'unknown_ball'],
    ])
    expect(r.complete).toBe(false)
    expect(r.points).toEqual({ a: null, b: null })
  })

  it('M12-T19 (engine): a sheet with two of three matches is not final, but a valid draft', () => {
    const input: GameInput = { matches: [aWins, tie] }
    const final = evaluateGame(WRO, input)
    expect(final.valid).toBe(false)
    expect(final.issues).toEqual([
      { path: 'matches[2]', code: 'match_missing', message: 'Match 3 has no result' },
    ])
    const draft = evaluateGame(WRO, input, 'draft')
    expect(draft).toMatchObject({
      valid: true,
      complete: false,
      winner: null,
      wins: { a: 1, b: 0 },
    })
  })

  it('reports missing balls, unknown cases and missing teams', () => {
    const r = evaluateGame(WRO, {
      matches: [
        { balls: { a: { orange: 1 }, b: { orange: 0, purple: 0 } } },
        { end: { case: 'nope' } },
        { end: { case: 'red_area' } },
        { end: { case: 'red_area', team: 'c' as 'a' } },
      ],
      forfeit: { case: 'red_area', team: 'a' },
    })
    expect(r.issues.map((i) => [i.path, i.code])).toEqual([
      ['matches', 'too_many_matches'],
      ['forfeit.case', 'unknown_case'],
      ['matches[0].balls', 'balls_missing'],
      ['matches[1].end.case', 'unknown_case'],
      ['matches[2].end.team', 'team_required'],
    ])
    const noTeam = evaluateGame(WRO, {
      matches: [tie, tie, tie],
      forfeit: { case: 'robot_check' } as GameInput['forfeit'],
    })
    expect(noTeam.issues.map((i) => i.code)).toEqual(['team_required'])
    const badTeam = evaluateGame(
      WRO,
      { matches: [{ ...tie, end: { case: 'timer', team: 'x' as 'a' } }] },
      'draft',
    )
    expect(badTeam.issues.map((i) => i.code)).toEqual(['team'])
  })

  it('treats a missing sheet as an empty game', () => {
    expect(evaluateGame(WRO, null, 'draft')).toMatchObject({ valid: true, complete: false })
    expect(evaluateGame(WRO, undefined).issues).toHaveLength(3)
  })

  it('knock-out: matches, then violations, then ball score, else additional matches (7.10)', () => {
    expect(knockoutWinner(evaluateGame(WRO, { matches: [aWins, tie, tie] }))).toEqual({
      winner: 'a',
      decidedBy: 'matches',
    })
    // A wins once by B's violation, B wins once by balls: a tied game, B has the violation.
    const tiedByViolation = evaluateGame(WRO, {
      matches: [{ end: { case: 'red_area', team: 'b' } }, bWins, tie],
    })
    expect(tiedByViolation.winner).toBeNull()
    expect(knockoutWinner(tiedByViolation)).toEqual({ winner: 'a', decidedBy: 'violations' })
    const tiedByBalls = evaluateGame(WRO, { matches: [balls(0, 1, 5, 0), balls(1, 0, 0, 0), tie] })
    // A: −2 + 1 + 2 = 1; B: 5 + 0 + 2 = 7. A's opponent kept more: A goes through.
    expect(knockoutWinner(tiedByBalls)).toEqual({ winner: 'a', decidedBy: 'ballScore' })
    const mirrored = evaluateGame(WRO, { matches: [balls(5, 0, 0, 1), balls(0, 0, 1, 0), tie] })
    expect(knockoutWinner(mirrored)).toEqual({ winner: 'b', decidedBy: 'ballScore' })
    expect(knockoutWinner(evaluateGame(WRO, { matches: [tie, tie, tie] }))).toBeNull()
    expect(knockoutWinner(evaluateGame(WRO, { matches: [tie] }, 'draft'))).toBeNull()
  })

  it('the case table has the 24 rows of §12, with the marked violations', () => {
    expect(DECISIVE_CASES.map((c) => c.row)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
    expect(DECISIVE_CASES.filter((c) => c.violation).map((c) => c.row)).toEqual([
      1, 2, 3, 4, 7, 8, 9, 11, 12, 15, 16, 18, 19, 20, 21, 24,
    ])
    expect(DECISIVE_CASES.filter((c) => c.outcome === 'scored').map((c) => c.row)).toEqual([
      10, 13, 14, 22,
    ])
    expect(new Set(DECISIVE_CASES.map((c) => c.id)).size).toBe(24)
  })
})

describe('standings (M12-02)', () => {
  const teams = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: `Team ${id}` }))
  const game = (id: string, a: string, b: string, matches: MatchInput[]): StandingsGame => ({
    id,
    a,
    b,
    status: 'finalized',
    input: { matches },
  })

  it('M12-T10: on equal points, fewer violations ranks higher', () => {
    const s = computeStandings(WRO, teams.slice(0, 3), [
      // A beats C by C's violation; B beats C cleanly. A and B tie each other.
      game('g1', 'A', 'C', [{ end: { case: 'red_area', team: 'b' } }, tie, tie]),
      game('g2', 'B', 'C', [aWins, tie, tie]),
      game('g3', 'A', 'B', [tie, tie, tie]),
    ])
    expect(s.entries.map((e) => [e.team, e.points, e.violations])).toEqual([
      ['A', 4, 0],
      ['B', 4, 0],
      ['C', 0, 1],
    ])
    // A and B are equal on points and violations: decided by the opponents' ball score.
    expect(s.entries[1]?.decidedBy).toBe('opponentBallScore')
    expect(s.entries[2]?.decidedBy).toBe('points')
  })

  it('M12-T10: violations decide before ball score', () => {
    const s = computeStandings(WRO, teams.slice(0, 3), [
      game('g1', 'A', 'C', [aWins, tie, tie]),
      game('g2', 'B', 'C', [{ end: { case: 'red_area', team: 'a' } }, aWins, aWins]),
    ])
    expect(s.entries.map((e) => [e.team, e.points, e.violations, e.decidedBy])).toEqual([
      ['A', 3, 0, null],
      ['B', 3, 1, 'violations'],
      ['C', 0, 0, 'points'],
    ])
  })

  it("M12-T11: then the higher sum of the opponents' ball scores ranks higher", () => {
    const s = computeStandings(WRO, teams, [
      game('g1', 'A', 'C', [balls(0, 0, 9, 0), tie, tie]), // C left with 9 + 2 + 2
      game('g2', 'B', 'D', [balls(0, 0, 1, 0), tie, tie]), // D left with 1 + 2 + 2
    ])
    // C and D lost alike (their opponents kept 4 each), so they share third place.
    expect(s.entries.map((e) => [e.team, e.rank, e.opponentBallScore, e.decidedBy])).toEqual([
      ['A', 1, 13, null],
      ['B', 2, 5, 'opponentBallScore'],
      ['C', 3, 4, 'points'],
      ['D', 3, 4, null],
    ])
    expect(s.entries[0]?.games).toEqual([
      { game: 'g1', opponent: 'C', points: 3, ballScore: 4, opponentBallScore: 13, violations: 0 },
    ])
  })

  it('M12-T12: teams equal on every key share a rank (1, 1, 3)', () => {
    const s = computeStandings(WRO, teams.slice(0, 3), [game('g1', 'A', 'B', [tie, tie, tie])])
    expect(s.entries.map((e) => [e.team, e.rank, e.shared])).toEqual([
      ['A', 1, true],
      ['B', 1, true],
      ['C', 3, false],
    ])
  })

  it('M12-T13: only finalized games count; open games make their teams provisional', () => {
    const s = computeStandings(WRO, teams.slice(0, 3), [
      game('g1', 'A', 'B', [aWins, aWins, aWins]),
      { id: 'g2', a: 'A', b: 'C', status: 'scheduled' },
    ])
    const by = Object.fromEntries(s.entries.map((e) => [e.team, e]))
    expect(by.A).toMatchObject({ played: 1, won: 1, points: 3, provisional: true })
    expect(by.B).toMatchObject({ played: 1, lost: 1, provisional: false })
    expect(by.C).toMatchObject({ played: 0, provisional: true })
  })

  it('reports and skips bad input', () => {
    const s = computeStandings(
      WRO,
      [...teams.slice(0, 2), teams[0]!],
      [
        game('g1', 'A', 'X', [tie, tie, tie]),
        game('g2', 'A', 'A', [tie, tie, tie]),
        game('g3', 'A', 'B', [tie]),
        game('g3', 'A', 'B', [tie, tie, tie]),
      ],
    )
    expect(s.issues.map((i) => i.code)).toEqual([
      'duplicate_team',
      'unknown_team',
      'same_team',
      'invalid_game',
      'duplicate_game',
    ])
    expect(s.entries.every((e) => e.played === 0)).toBe(true)
    expect(s.entries.every((e) => e.provisional)).toBe(true)
  })
})

describe('round robin (M12-03)', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`)
  const key = (a: string, b: string) => [a, b].sort().join('-')

  function check(
    teams: string[],
    rotations: { games: { a: string; b: string }[]; byes: string[] }[],
  ) {
    const pairs = new Set<string>()
    const count = new Map(teams.map((t) => [t, 0]))
    for (const r of rotations) {
      const busy = r.games.flatMap((g) => [g.a, g.b])
      expect(new Set(busy).size).toBe(busy.length) // no team twice per rotation
      expect([...busy, ...r.byes].sort()).toEqual([...teams].sort())
      for (const g of r.games) {
        expect(g.a).not.toBe(g.b)
        const k = key(g.a, g.b)
        expect(pairs.has(k)).toBe(false) // every pair at most once
        pairs.add(k)
        count.set(g.a, (count.get(g.a) ?? 0) + 1)
        count.set(g.b, (count.get(g.b) ?? 0) + 1)
      }
    }
    return { games: pairs.size, perTeam: new Set(count.values()) }
  }

  it('M12-T14: 10 teams play 45 games in 9 rotations', () => {
    const r = roundRobin(ids(10), { seed: 7 })
    if (!r.ok) throw new Error('expected ok')
    expect(r.rotations).toHaveLength(9)
    expect(check(ids(10), r.rotations)).toEqual({ games: 45, perTeam: new Set([9]) })
  })

  it('M12-T15: 7 teams play 21 games in 7 rotations with one bye each', () => {
    const r = roundRobin(ids(7))
    if (!r.ok) throw new Error('expected ok')
    expect(r.rotations).toHaveLength(7)
    expect(r.rotations.every((x) => x.byes.length === 1)).toBe(true)
    expect(check(ids(7), r.rotations)).toEqual({ games: 21, perTeam: new Set([6]) })
  })

  it('M12-T16: the same seed gives the same pairing; another seed another order', () => {
    const one = roundRobin(ids(8), { seed: 42 })
    const two = roundRobin(ids(8), { seed: 42 })
    const three = roundRobin(ids(8), { seed: 43 })
    expect(one).toEqual(two)
    expect(one).not.toEqual(three)
  })

  it('partial round robin: every team plays the same number of games', () => {
    for (const [n, k] of [
      [8, 3],
      [9, 4],
      [11, 6],
      [5, 2],
    ] as const) {
      const r = roundRobin(ids(n), { seed: n * k, gamesPerTeam: k })
      if (!r.ok) throw new Error(`expected ok for ${n}/${k}`)
      expect(check(ids(n), r.rotations)).toEqual({ games: (n * k) / 2, perTeam: new Set([k]) })
    }
  })

  it('M12-T17: 7 teams cannot each play 3 games', () => {
    const r = roundRobin(ids(7), { gamesPerTeam: 3 })
    expect(r.ok).toBe(false)
    expect(r.issues[0]).toMatchObject({ code: 'odd_total' })
    expect(r.issues[0]?.message).toContain('Choose 2 or 4')
  })

  it('rejects bad input', () => {
    expect(roundRobin(['A']).issues.map((i) => i.code)).toContain('too_few_teams')
    expect(roundRobin(['A', 'A', 'B']).issues.map((i) => i.code)).toContain('duplicate_team')
    expect(roundRobin(ids(4), { gamesPerTeam: 4 }).issues.map((i) => i.code)).toEqual(['range'])
    expect(roundRobin(ids(4), { seed: 1.5 }).issues.map((i) => i.code)).toEqual(['type'])
  })

  it('two teams play one game', () => {
    const r = roundRobin(['A', 'B'])
    expect(r).toEqual({
      ok: true,
      gamesPerTeam: 1,
      issues: [],
      rotations: [{ games: [{ a: 'A', b: 'B' }], byes: [] }],
    })
  })
})
