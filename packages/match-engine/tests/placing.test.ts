import { describe, expect, it } from 'vitest'
import { computePlacing, type KnockoutGame, type StandingsEntry } from '../src'

// M15-02: the placing after the knock-out.
const entry = (team: string, rank: number, provisional = false) =>
  ({ team, name: team.toUpperCase(), rank, provisional }) as StandingsEntry
const standings = { entries: ['a', 'b', 'c', 'd', 'e', 'f'].map((t, i) => entry(t, i + 1)) }
const game = (a: string, b: string, size: number, winner: 'a' | 'b' | null): KnockoutGame => ({
  a,
  b,
  size,
  winner,
})
const places = (games: KnockoutGame[], from = standings) =>
  computePlacing(from, games).map((p) => `${p.rank}${p.shared ? '=' : ''} ${p.team}`)

describe('computePlacing (M15-02)', () => {
  it('the winner of the final is first, whatever the standings say', () => {
    const games = [game('a', 'd', 4, 'a'), game('b', 'c', 4, 'b'), game('a', 'c', 2, 'b')]
    // c beat a in the final; the semi-final losers b and d follow by their standing.
    expect(places(games)).toEqual(['1 c', '2 a', '3 b', '4 d', '5 e', '6 f'])
    const first = computePlacing(standings, games)
    expect(first[0]).toMatchObject({ round: 2, won: true, provisional: false })
    expect(first[4]).toMatchObject({ round: null, won: null, provisional: false })
  })

  it('is provisional while games are open or the next round is missing', () => {
    const semis = [game('a', 'd', 4, 'b'), game('b', 'c', 4, null)]
    const placing = computePlacing(standings, semis)
    expect(placing.map((p) => p.team)).toEqual(['d', 'b', 'c', 'a', 'e', 'f'])
    expect(placing.filter((p) => p.provisional).map((p) => p.team)).toEqual(['d', 'b', 'c'])
  })

  it('level teams that share a rank in the standings share the place', () => {
    const tied = { entries: [entry('a', 1), entry('b', 2), entry('c', 3), entry('d', 3)] }
    const games = [game('a', 'd', 4, 'a'), game('b', 'c', 4, 'a'), game('a', 'b', 2, 'a')]
    expect(places(games, tied)).toEqual(['1 a', '2 b', '3= c', '3= d'])
  })

  it('a repeated round counts with its later game', () => {
    expect(places([game('a', 'b', 2, 'a'), game('a', 'b', 2, 'b')]).slice(0, 2)).toEqual([
      '1 b',
      '2 a',
    ])
  })

  it('without knock-out games it is the standings', () => {
    expect(places([])).toEqual(['1 a', '2 b', '3 c', '4 d', '5 e', '6 f'])
  })
})
