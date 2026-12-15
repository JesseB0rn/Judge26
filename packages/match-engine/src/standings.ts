import { evaluateGame } from './game'
import type {
  HeadToHeadConfig,
  Issue,
  Side,
  Standings,
  StandingsEntry,
  StandingsGame,
  StandingsKey,
  StandingsTeam,
} from './types'

/** Ranking keys in priority order (rule 7.9): points ↓, violations ↑, opponents' ball score ↓. */
export const STANDINGS_KEYS: readonly { key: StandingsKey; order: 'asc' | 'desc' }[] = [
  { key: 'points', order: 'desc' },
  { key: 'violations', order: 'asc' },
  { key: 'opponentBallScore', order: 'desc' },
]

function compareOn(a: StandingsEntry, b: StandingsEntry, key: StandingsKey, order: 'asc' | 'desc') {
  const d = a[key] - b[key]
  return order === 'asc' ? d : -d
}

/**
 * Standings of a head-to-head tournament from its games (rule 7.9). Only finalized games
 * count; a team with games still scheduled is provisional. Teams that are equal on every key
 * share a rank (standard competition ranking: 1, 2, 2, 4) and are listed by name; additional
 * matches (7.9.3) are decided outside the standings.
 */
export function computeStandings(
  config: HeadToHeadConfig,
  teams: readonly StandingsTeam[],
  games: readonly StandingsGame[],
): Standings {
  const issues: Issue[] = []
  const entries = new Map<string, StandingsEntry>()
  for (const t of teams) {
    if (entries.has(t.id)) {
      issues.push({
        path: `teams.${t.id}`,
        code: 'duplicate_team',
        message: `Duplicate team ${t.id}`,
      })
      continue
    }
    entries.set(t.id, {
      team: t.id,
      name: t.name,
      rank: 0,
      shared: false,
      provisional: false,
      played: 0,
      won: 0,
      tied: 0,
      lost: 0,
      points: 0,
      violations: 0,
      ballScore: 0,
      opponentBallScore: 0,
      decidedBy: null,
      games: [],
    })
  }

  const seen = new Set<string>()
  for (const g of games) {
    const path = `games.${g.id}`
    if (seen.has(g.id)) {
      issues.push({ path, code: 'duplicate_game', message: `Duplicate game ${g.id}` })
      continue
    }
    seen.add(g.id)
    const ea = entries.get(g.a)
    const eb = entries.get(g.b)
    if (!ea || !eb) {
      issues.push({
        path,
        code: 'unknown_team',
        message: `Game ${g.id} has a team that is not listed`,
      })
      continue
    }
    if (g.a === g.b) {
      issues.push({
        path,
        code: 'same_team',
        message: `Game ${g.id} has the same team on both sides`,
      })
      continue
    }
    if (g.status !== 'finalized') {
      ea.provisional = true
      eb.provisional = true
      continue
    }
    const result = evaluateGame(config, g.input, 'final')
    if (!result.valid) {
      issues.push({
        path,
        code: 'invalid_game',
        message: `Game ${g.id} is not a complete, valid sheet`,
      })
      ea.provisional = true
      eb.provisional = true
      continue
    }
    const sides: [StandingsEntry, Side, string][] = [
      [ea, 'a', g.b],
      [eb, 'b', g.a],
    ]
    for (const [entry, side, opponent] of sides) {
      const them: Side = side === 'a' ? 'b' : 'a'
      const points = result.points[side] as number
      entry.played += 1
      if (result.winner === side) entry.won += 1
      else if (result.winner === null) entry.tied += 1
      else entry.lost += 1
      entry.points += points
      entry.violations += result.violations[side]
      entry.ballScore += result.ballScore[side]
      entry.opponentBallScore += result.ballScore[them]
      entry.games.push({
        game: g.id,
        opponent,
        points,
        ballScore: result.ballScore[side],
        opponentBallScore: result.ballScore[them],
        violations: result.violations[side],
      })
    }
  }

  const list = [...entries.values()].sort((x, y) => {
    for (const { key, order } of STANDINGS_KEYS) {
      const c = compareOn(x, y, key, order)
      if (c !== 0) return c
    }
    return x.name.localeCompare(y.name) || x.team.localeCompare(y.team)
  })

  list.forEach((entry, i) => {
    const prev = list[i - 1]
    if (!prev) {
      entry.rank = 1
      return
    }
    const decider = STANDINGS_KEYS.find(
      ({ key, order }) => compareOn(prev, entry, key, order) !== 0,
    )
    if (decider) {
      entry.rank = i + 1
      entry.decidedBy = decider.key
    } else {
      entry.rank = prev.rank
      entry.shared = true
      prev.shared = true
    }
  })

  return { entries: list, issues }
}
