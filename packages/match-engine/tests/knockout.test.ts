import { describe, expect, it } from 'vitest'
import {
  WRO_2026_ROBOSPORTS as WRO,
  bracketOrder,
  evaluateGame,
  knockoutRound,
  nextKnockoutRound,
} from '../src'

// M12-18: knock-out stage (rule 7.10).
const A_WINS = { balls: { a: { orange: 0, purple: 1 }, b: { orange: 5, purple: 0 } } }
const B_WINS = { balls: { a: { orange: 5, purple: 0 }, b: { orange: 0, purple: 1 } } }
const TIE = { balls: { a: { orange: 2, purple: 0 }, b: { orange: 2, purple: 0 } } }
const KO = { knockout: true }

describe('knock-out games (rule 7.10)', () => {
  it('a won game is decided by its matches', () => {
    const r = evaluateGame(WRO, { matches: [A_WINS, TIE, TIE] }, 'final', KO)
    expect(r.knockout).toEqual({ winner: 'a', decidedBy: 'matches' })
    expect(r.valid).toBe(true)
  })

  it('a tied game goes to violations, then to the ball score', () => {
    const violation = { end: { case: 'red_area', team: 'a' as const } }
    const v = evaluateGame(WRO, { matches: [violation, A_WINS, TIE] }, 'final', KO)
    expect(v.winner).toBeNull()
    expect(v.knockout).toEqual({ winner: 'b', decidedBy: 'violations' })
    // 1 : 1 in matches; team a's opponent was left with 5 + 0, team b's with −2 + 3.
    const bWinsHigh = { balls: { a: { orange: 3, purple: 0 }, b: { orange: 0, purple: 0 } } }
    const s = evaluateGame(WRO, { matches: [A_WINS, bWinsHigh, TIE] }, 'final', KO)
    expect(s.winner).toBeNull()
    expect(s.knockout).toEqual({ winner: 'a', decidedBy: 'ballScore' })
    const equal = evaluateGame(WRO, { matches: [A_WINS, B_WINS, TIE] }, 'final', KO)
    expect(equal.knockout).toBeNull()
    expect(equal.issues.map((i) => i.code)).toEqual(['knockout_undecided'])
  })

  it('additional matches decide when the teams are still equal; the first one won counts', () => {
    const r = evaluateGame(
      WRO,
      { matches: [A_WINS, B_WINS, TIE], extra: [TIE, B_WINS] },
      'final',
      KO,
    )
    expect(r.knockout).toEqual({ winner: 'b', decidedBy: 'extra' })
    expect(r.extra).toHaveLength(2)
    expect(r.points).toEqual({ a: 1, b: 1 })
    expect(r.valid).toBe(true)
  })

  it('refuses additional matches that are not needed or outside knock-out rounds', () => {
    const notNeeded = evaluateGame(
      WRO,
      { matches: [A_WINS, TIE, TIE], extra: [B_WINS] },
      'final',
      KO,
    )
    expect(notNeeded.issues.map((i) => i.code)).toEqual(['extra_not_needed'])
    const roundRobin = evaluateGame(WRO, { matches: [A_WINS, TIE, TIE], extra: [B_WINS] })
    expect(roundRobin.issues.map((i) => i.code)).toEqual(['extra_not_allowed'])
  })
})

describe('knock-out brackets', () => {
  it('orders seeds so that 1 and 2 meet only in the final', () => {
    expect(bracketOrder(2)).toEqual([1, 2])
    expect(bracketOrder(4)).toEqual([1, 4, 2, 3])
    expect(bracketOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6])
    expect(() => bracketOrder(6)).toThrow(RangeError)
  })

  it('pairs the best teams of the standings, then the winners of consecutive games', () => {
    const ranked = ['t1', 't2', 't3', 't4', 't5']
    expect(knockoutRound(ranked, 4)).toEqual([
      { a: 't1', b: 't4' },
      { a: 't2', b: 't3' },
    ])
    expect(() => knockoutRound(ranked, 8)).toThrow(RangeError)
    expect(nextKnockoutRound(['t1', 't3'])).toEqual([{ a: 't1', b: 't3' }])
    expect(() => nextKnockoutRound(['t1'])).toThrow(RangeError)
  })
})
