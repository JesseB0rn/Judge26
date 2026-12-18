import { describe, expect, it } from 'vitest'
import { compileRankingConfig, rank, type RankingConfig, type TeamInput } from '../src'

// M13-02: average of the visits (WRO Future Innovators 8.4.1).
const config: RankingConfig = {
  schemaVersion: 1,
  precision: 1,
  rounds: [{ key: 'V', label: 'Visits', attempts: { op: 'AVG' } }],
  policies: { missing: 'exclude' },
  ranking: { keys: [{ source: { round: 'V' }, field: 'points', order: 'desc', label: 'Average' }] },
}
const visits = (id: string, ...points: (number | 'absent')[]): TeamInput => ({
  id,
  name: id,
  games: points.map((p, i) =>
    p === 'absent'
      ? { round: 'V', attempt: i + 1, status: 'absent' as const }
      : { round: 'V', attempt: i + 1, status: 'completed' as const, points: p },
  ),
})

describe('AVG (M13-02)', () => {
  it('M13-T04: visits of 150, 160 and 170 average 160', () => {
    const result = rank(compileRankingConfig(config), [visits('a', 150, 160, 170)])
    expect(result.entries[0]!.values[0]).toBe(160)
    expect(result.entries[0]!.results.V!.formula).toBe('AVG(150, 160, 170) = 160')
  })

  it('M13-T05: a visit that did not take place is left out, not counted as zero', () => {
    const excluding = {
      ...config,
      policies: { missing: 'exclude' as const, absent: 'exclude' as const },
    }
    const result = rank(compileRankingConfig(excluding), [visits('a', 150, 'absent', 171)])
    expect(result.entries[0]!.values[0]).toBe(160.5)
  })

  it('rounds to the precision and works as a calculation', () => {
    const calc: RankingConfig = {
      ...config,
      precision: 0,
      rounds: [{ key: 'A' }, { key: 'B' }],
      calculations: [
        { id: 'avg', label: 'Average', op: 'AVG', operands: [{ round: 'A' }, { round: 'B' }] },
      ],
      ranking: { keys: [{ source: { calc: 'avg' }, field: 'points', order: 'desc' }] },
    }
    const team: TeamInput = {
      id: 't',
      name: 't',
      games: [
        { round: 'A', status: 'completed', points: 10 },
        { round: 'B', status: 'completed', points: 15 },
      ],
    }
    expect(rank(compileRankingConfig(calc), [team]).entries[0]!.values[0]).toBe(13)
  })

  it('M15-10: a team without a result in an optional round is not provisional', () => {
    const withCorrections = (optional?: boolean): RankingConfig => ({
      ...config,
      rounds: [
        ...config.rounds,
        { key: 'D', attempts: { op: 'ADD' }, ...(optional === undefined ? {} : { optional }) },
      ],
      calculations: [
        { id: 'total', label: 'Total', op: 'ADD', operands: [{ round: 'V' }, { round: 'D' }] },
      ],
      ranking: {
        keys: [{ source: { calc: 'total' }, field: 'points', order: 'desc', label: 'Total' }],
      },
    })
    const corrected = visits('a', 150)
    corrected.games.push({ round: 'D', attempt: 1, status: 'completed', points: 5 })
    const teams = [corrected, visits('b', 140), visits('c')]
    const flags = (c: RankingConfig) =>
      Object.fromEntries(
        rank(compileRankingConfig(c), teams).entries.map((e) => [e.team, e.provisional]),
      )
    expect(flags(withCorrections())).toEqual({ a: false, b: true, c: true })
    expect(flags(withCorrections(true))).toEqual({ a: false, b: false, c: true })
    const b = rank(compileRankingConfig(withCorrections(true)), teams).entries[1]!
    expect(b).toMatchObject({ team: 'b', values: [140] })
    expect(b.results.total!.incomplete).toBe(false)
    expect(() => compileRankingConfig(withCorrections('yes' as unknown as boolean))).toThrow()
  })
})
