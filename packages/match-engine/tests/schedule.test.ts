import { describe, expect, it } from 'vitest'
import { WRO_2026_ROBOSPORTS as WRO, evaluateGame, placeOnTables, roundRobin } from '../src'

const tie = { balls: { a: { orange: 2, purple: 0 }, b: { orange: 2, purple: 0 } } }

describe('robot checks on the game sheet (M12-11)', () => {
  it('a final sheet can require both checks', () => {
    const input = { matches: [tie, tie, tie], checks: { a: true } }
    expect(evaluateGame(WRO, input).valid).toBe(true)
    const r = evaluateGame(WRO, input, 'final', { requireChecks: true })
    expect(r.issues.map((i) => [i.path, i.code])).toEqual([['checks.b', 'check_missing']])
    expect(evaluateGame(WRO, input, 'draft', { requireChecks: true }).valid).toBe(true)
  })

  it('a failed check needs the robot_check forfeit of that team', () => {
    const failed = { matches: [], checks: { a: true, b: false } }
    expect(evaluateGame(WRO, failed, 'draft').issues.map((i) => i.code)).toEqual(['check_failed'])
    const forfeited = { ...failed, forfeit: { case: 'robot_check', team: 'b' as const } }
    const r = evaluateGame(WRO, forfeited, 'final', { requireChecks: true })
    expect(r).toMatchObject({ valid: true, points: { a: 3, b: 0 } })
  })
})

describe('placing games on tables (M12-07)', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`)

  function verify(placed: ReturnType<typeof placeOnTables>, tables: number) {
    const bySlot = new Map<number, string[]>()
    for (const g of placed) {
      expect(g.table).toBeLessThan(tables)
      const teams = bySlot.get(g.slot) ?? []
      teams.push(g.a, g.b)
      bySlot.set(g.slot, teams)
    }
    for (const teams of bySlot.values()) expect(new Set(teams).size).toBe(teams.length)
    return bySlot
  }

  it('10 teams on 2 tables: every game placed, nobody plays twice in a row', () => {
    for (let seed = 0; seed < 20; seed++) {
      const r = roundRobin(ids(10), { seed })
      if (!r.ok) throw new Error('expected ok')
      const placed = placeOnTables(r.rotations, 2)
      expect(placed).toHaveLength(45)
      const bySlot = verify(placed, 2)
      for (const [slot, teams] of bySlot) {
        const next = bySlot.get(slot + 1) ?? []
        expect(teams.filter((t) => next.includes(t))).toEqual([])
      }
      expect(bySlot.size).toBe(23)
    }
  })

  it('with a table per pair of teams, rest gives way to using every table', () => {
    const r = roundRobin(ids(6))
    if (!r.ok) throw new Error('expected ok')
    const placed = placeOnTables(r.rotations, 3)
    expect(Math.max(...placed.map((g) => g.slot)) + 1).toBe(5)
    verify(placed, 3)
  })

  it('relaxes the rest when no game could run otherwise', () => {
    const r = roundRobin(ids(3))
    if (!r.ok) throw new Error('expected ok')
    const placed = placeOnTables(r.rotations, 1)
    expect(placed.map((g) => g.slot)).toEqual([0, 1, 2])
    verify(placed, 1)
  })

  it('fills every table when the teams allow it', () => {
    const r = roundRobin(ids(4))
    if (!r.ok) throw new Error('expected ok')
    const placed = placeOnTables(r.rotations, 2, { rest: 0 })
    expect(placed.map((g) => [g.slot, g.table])).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
      [2, 1],
    ])
  })

  it('needs a table', () => {
    expect(() => placeOnTables([], 0)).toThrow(RangeError)
    expect(placeOnTables([], 1)).toEqual([])
  })
})
