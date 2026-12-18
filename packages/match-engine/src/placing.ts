import type { KnockoutGame, PlacingEntry, Standings, StandingsEntry } from './types'

/**
 * Final placing of a category with knock-out games (M15-02). The teams of the knock-out come
 * first, by the smallest round they reached, winners before losers; teams that are level there
 * (the losers of the semi-finals) and all others follow the standings. Teams that still share a
 * rank in the standings then share the place too.
 */
export function computePlacing(
  standings: Pick<Standings, 'entries'>,
  games: readonly KnockoutGame[],
): PlacingEntry[] {
  interface Reached {
    size: number
    won: boolean
    open: boolean
  }
  const reached = new Map<string, Reached>()
  for (const g of games) {
    for (const [team, side] of [
      [g.a, 'a'],
      [g.b, 'b'],
    ] as const) {
      const before = reached.get(team)
      // The same round again (it was repeated): the later game counts.
      if (before && before.size < g.size) continue
      reached.set(team, { size: g.size, won: g.winner === side, open: g.winner === null })
    }
  }

  /** Lower is better: the final, then the semi-finals …, winners first; no knock-out last. */
  const stage = (e: StandingsEntry): [number, number] => {
    const r = reached.get(e.team)
    return r ? [r.size, r.won ? 0 : r.open ? 1 : 2] : [Number.MAX_SAFE_INTEGER, 0]
  }
  const list = standings.entries
    .map((entry, index) => ({ entry, index, stage: stage(entry) }))
    .sort((x, y) => x.stage[0] - y.stage[0] || x.stage[1] - y.stage[1] || x.index - y.index)

  const result: PlacingEntry[] = []
  list.forEach(({ entry, stage: own }, i) => {
    const previous = list[i - 1]
    const shares =
      !!previous &&
      previous.stage[0] === own[0] &&
      previous.stage[1] === own[1] &&
      previous.entry.rank === entry.rank
    const r = reached.get(entry.team)
    if (shares) result[i - 1]!.shared = true
    result.push({
      team: entry.team,
      name: entry.name,
      rank: shares ? result[i - 1]!.rank : i + 1,
      shared: shares,
      // Open games, and winners whose next round does not exist yet.
      provisional: r ? r.open || (r.won && r.size > 2) : entry.provisional,
      round: r ? r.size : null,
      won: r && !r.open ? r.won : null,
    })
  })
  return result
}
