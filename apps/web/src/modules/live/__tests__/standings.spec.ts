// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { computePlacing, computeStandings, WRO_2026_ROBOSPORTS } from '@judge26/match-engine'
import { standingsAsRanking, withStandings } from '../lib'
import type { PublicRanking } from '../types'

const A_WINS = { balls: { a: { orange: 0, purple: 1 }, b: { orange: 5, purple: 0 } } }
const TIE = { balls: { a: { orange: 2, purple: 0 }, b: { orange: 2, purple: 0 } } }
const standings = computeStandings(
  WRO_2026_ROBOSPORTS,
  [
    { id: 't1', name: 'Alpha' },
    { id: 't2', name: 'Beta' },
  ],
  [{ id: 'g1', a: 't1', b: 't2', status: 'finalized', input: { matches: [A_WINS, TIE, TIE] } }],
)

describe('public standings (M12-14)', () => {
  it('shows standings as a ranking of points, violations and opponents’ ball score', () => {
    const ranking = standingsAsRanking(standings)
    expect(ranking.keys.map((k) => k.label)).toEqual(['Points', 'Violations', 'Opp. ball score'])
    expect(ranking.entries.map((e) => [e.name, e.rank, e.values[0]])).toEqual([
      ['Alpha', 1, 3],
      ['Beta', 2, 0],
    ])
    expect(ranking.entries[1]!.decidedBy).toBe(0)
  })

  it('keeps runs rankings as they are and converts head-to-head ones', () => {
    const base = {
      revision: 1,
      category: { id: 'c', name: 'RS', code: 'RS', event: 'e' },
      official: null,
      live: { config: WRO_2026_ROBOSPORTS, result: standings },
      progress: { total: 1, done: 1, in_review: 0 },
      teams: {},
    } as unknown as PublicRanking
    expect(withStandings(base)).toBe(base)
    const h2h = withStandings({ ...base, category: { ...base.category, format: 'head_to_head' } })
    expect(h2h.standings?.live).toBe(standings)
    expect(h2h.live?.result.keys).toHaveLength(3)
  })
})

describe('final placing after the knock-out (M15-02)', () => {
  it('orders the ranking by the placing: the winner of the final comes first', () => {
    const placing = computePlacing(standings, [{ a: 't1', b: 't2', size: 2, winner: 'b' }])
    const ranking = standingsAsRanking({ ...standings, placing })
    expect(ranking.entries.map((e) => [e.name, e.rank, e.decidedBy])).toEqual([
      ['Beta', 1, null],
      ['Alpha', 2, null],
    ])
  })
})

describe('tie-breaks in the public standings (M12-19)', () => {
  it('adds the additional matches as a key once they decided a rank', () => {
    const tied = computeStandings(
      WRO_2026_ROBOSPORTS,
      [
        { id: 't1', name: 'Alpha' },
        { id: 't2', name: 'Beta' },
      ],
      [{ id: 'g1', a: 't1', b: 't2', status: 'finalized', input: { matches: [TIE, TIE, TIE] } }],
      [
        {
          id: 'tb',
          a: 't2',
          b: 't1',
          status: 'finalized',
          input: { matches: [], extra: [A_WINS, A_WINS] },
        },
      ],
    )
    const ranking = standingsAsRanking(tied)
    expect(ranking.keys.map((k) => k.label)).toEqual([
      'Points',
      'Violations',
      'Opp. ball score',
      'Additional matches',
    ])
    expect(ranking.entries.map((e) => [e.name, e.rank, e.values[3], e.decidedBy])).toEqual([
      ['Beta', 1, 1, null],
      ['Alpha', 2, 0, 3],
    ])
    // Without a decision the key stays hidden.
    expect(standingsAsRanking(standings).keys).toHaveLength(3)
  })
})
