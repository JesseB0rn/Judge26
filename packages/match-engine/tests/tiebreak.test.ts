import { describe, expect, it } from 'vitest'
import {
  WRO_2026_ROBOSPORTS as WRO,
  computeStandings,
  evaluateTiebreak,
  type StandingsGame,
} from '../src'

// M12-19: additional matches for teams still equal after rule 7.9.2 (rule 7.9.3).
const A_WINS = { balls: { a: { orange: 0, purple: 1 }, b: { orange: 5, purple: 0 } } }
const B_WINS = { balls: { a: { orange: 5, purple: 0 }, b: { orange: 0, purple: 1 } } }
const TIE = { balls: { a: { orange: 2, purple: 0 }, b: { orange: 2, purple: 0 } } }

describe('tie-break games (rule 7.9.3)', () => {
  it('ends once one team has won two more matches', () => {
    const open = evaluateTiebreak(WRO, { matches: [], extra: [A_WINS, B_WINS, A_WINS] }, 'final')
    expect(open.tiebreak).toBeNull()
    expect(open.wins).toEqual({ a: 2, b: 1 })
    expect(open.issues.map((i) => i.code)).toEqual(['tiebreak_undecided'])
    expect(evaluateTiebreak(WRO, { matches: [], extra: [A_WINS] }, 'draft').valid).toBe(true)

    const done = evaluateTiebreak(
      WRO,
      { matches: [], extra: [A_WINS, TIE, B_WINS, A_WINS, A_WINS] },
      'final',
    )
    expect(done).toMatchObject({
      valid: true,
      complete: true,
      winner: 'a',
      wins: { a: 3, b: 1 },
      ties: 1,
      tiebreak: { winner: 'a' },
      points: { a: null, b: null },
    })
    expect(done.extra).toHaveLength(5)
  })

  it('refuses matches after the decision and regular matches', () => {
    const r = evaluateTiebreak(WRO, { matches: [A_WINS], extra: [B_WINS, B_WINS, A_WINS] }, 'final')
    expect(r.tiebreak).toEqual({ winner: 'b' })
    expect(r.issues.map((i) => i.code)).toEqual(['matches_not_allowed', 'extra_not_needed'])
  })

  it('a game-level case decides it for the other team', () => {
    const r = evaluateTiebreak(
      WRO,
      { matches: [], forfeit: { case: 'no_show', team: 'b' } },
      'final',
    )
    expect(r).toMatchObject({ valid: true, tiebreak: { winner: 'a' } })
    const unknown = evaluateTiebreak(
      WRO,
      { matches: [], forfeit: { case: 'nope', team: 'b' } },
      'draft',
    )
    expect(unknown.issues.map((i) => i.code)).toEqual(['unknown_case'])
  })
})

describe('standings with tie-breaks', () => {
  const teams = [
    { id: 'x', name: 'Xenon' },
    { id: 'y', name: 'Yak' },
    { id: 'z', name: 'Zebra' },
  ]
  // x beats z, y beats z by the same score; x and y tie: x and y are equal on every key.
  const games: StandingsGame[] = [
    { id: 'g1', a: 'x', b: 'z', status: 'finalized', input: { matches: [A_WINS, TIE, TIE] } },
    { id: 'g2', a: 'y', b: 'z', status: 'finalized', input: { matches: [A_WINS, TIE, TIE] } },
    { id: 'g3', a: 'x', b: 'y', status: 'finalized', input: { matches: [TIE, TIE, TIE] } },
  ]

  it('without a tie-break the equal teams share a rank', () => {
    const s = computeStandings(WRO, teams, games)
    expect(s.entries.map((e) => [e.team, e.rank, e.shared])).toEqual([
      ['x', 1, true],
      ['y', 1, true],
      ['z', 3, false],
    ])
  })

  it('a decided tie-break orders them without changing their points', () => {
    const tiebreak: StandingsGame = {
      id: 't1',
      a: 'x',
      b: 'y',
      status: 'finalized',
      input: { matches: [], extra: [B_WINS, B_WINS] },
    }
    const s = computeStandings(WRO, teams, games, [tiebreak])
    expect(s.entries.map((e) => [e.team, e.rank, e.decidedBy, e.points])).toEqual([
      ['y', 1, null, 4],
      ['x', 2, 'additionalMatches', 4],
      ['z', 3, 'points', 0],
    ])
    expect(s.entries[0]!.tiebreakWins).toBe(1)
    // An open tie-break changes nothing; an invalid one is reported.
    expect(
      computeStandings(WRO, teams, games, [{ ...tiebreak, status: 'scheduled' }]).entries[0]!
        .shared,
    ).toBe(true)
    const invalid = computeStandings(WRO, teams, games, [
      { ...tiebreak, input: { matches: [], extra: [B_WINS] } },
    ])
    expect(invalid.issues.map((i) => i.code)).toEqual(['invalid_game'])
  })

  it('reports a tie-break with an unknown team', () => {
    const s = computeStandings(WRO, teams, games, [
      { id: 't9', a: 'x', b: 'nobody', status: 'finalized', input: null },
    ])
    expect(s.issues.map((i) => i.code)).toEqual(['unknown_team'])
  })

  it('a tie-break between teams no longer equal does not count', () => {
    const s = computeStandings(WRO, teams, games, [
      {
        id: 't1',
        a: 'z',
        b: 'x',
        status: 'finalized',
        input: { matches: [], extra: [A_WINS, A_WINS] },
      },
    ])
    expect(s.entries.find((e) => e.team === 'z')!.rank).toBe(3)
    expect(s.entries.every((e) => e.tiebreakWins === 0)).toBe(true)
  })
})
