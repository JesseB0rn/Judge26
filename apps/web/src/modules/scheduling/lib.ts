import { t, te } from '@/i18n'
import type { GameRecord } from '@/shared/types/records'

/** Why a game cannot be placed (codes from apps/backend/hooks/lib/schedule.js). */
export function reasonLabel(reason: string): string {
  const key = `scheduling.reasons.${reason}`
  return te(key) ? t(key) : reason
}

/** A schedule issue in the current language; the server's English text for unknown codes. */
export function issueMessage(issue: { code: string; message: string; judges?: string[] }): string {
  const key = `scheduling.issues.${issue.code}`
  // M13-08: a conflict of interest names the judges.
  return te(key) ? t(key, { judges: issue.judges?.join(', ') ?? '' }) : issue.message
}

/**
 * Conflicts grouped by cause, in the order they first occur (D4-04, ANI-33): one line per
 * problem with the games it affects, instead of the same sentence repeated for every game.
 */
export function groupIssues<T extends { code: string; message: string }>(
  issues: T[],
): { message: string; issues: T[] }[] {
  const groups = new Map<string, { message: string; issues: T[] }>()
  for (const issue of issues) {
    const message = issueMessage(issue)
    const group = groups.get(message) ?? { message, issues: [] }
    group.issues.push(issue)
    groups.set(message, group)
  }
  return [...groups.values()]
}

export function isPlaced(game: GameRecord): boolean {
  return !!game.table && game.sequence > 0
}

/** "Alpha", or "Alpha – Bravo" for a head-to-head game (M12). */
export function gameTeams(game: GameRecord): string {
  const team = game.expand?.team?.name ?? t('scheduling.unknownTeam')
  return game.opponent
    ? t('headToHead.vs', {
        a: team,
        b: game.expand?.opponent?.name ?? t('scheduling.unknownTeam'),
      })
    : team
}

/** "Alpha (Round 1)" style label used in lists and messages. */
export function gameLabel(game: GameRecord): string {
  const team = gameTeams(game)
  const round = game.expand?.round?.name
  return round ? `${team} (${round})` : team
}

/** Schedule conflicts by the board card they concern (E3-04, ANI-79): team id or table id → reasons. */
export interface CardIssues {
  teams: Record<string, string[]>
  tables: Record<string, string[]>
}

/** Codes about a team that has no table; every other code with a table concerns that table. */
const TEAM_CODES = new Set(['missing_table', 'table_required', 'conflict_of_interest'])

/** Conflicts about who judges a game: solved in the game list, not on the board (M14). */
export const JUDGE_CODES: ReadonlySet<string> = new Set([
  'missing_table_judge',
  'judge_double_booked',
])

/**
 * Teams without a place, by reason and category (M14): one line per problem instead of one per
 * team and round.
 */
export function groupUnplaced(
  items: { label?: string; gameId: string; category?: string; reasons: string[] }[],
  labels: Record<string, string>,
): { category: string; reason: string; teams: string[] }[] {
  const groups = new Map<string, { category: string; reason: string; teams: string[] }>()
  for (const item of items) {
    const reason = item.reasons.map(reasonLabel).join(' ')
    const category = item.category ?? ''
    const key = `${category}|${reason}`
    const group = groups.get(key) ?? { category, reason, teams: [] }
    const team = item.label ?? labels[item.gameId] ?? item.gameId
    if (!group.teams.includes(team)) group.teams.push(team)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/** Whether an added table would give (some of) these teams a place. */
export function needsTable(outcome: { unplaced: { reasons: string[] }[] }): boolean {
  return outcome.unplaced.some((x) =>
    x.reasons.some((r) => r === 'no_active_table' || r === 'no_compatible_table'),
  )
}

/** Where each conflict shows on the board: on the team's card or on the table's. */
export function issuesByCard(
  issues: readonly { code: string; message: string; gameId: string }[],
  games: readonly Pick<GameRecord, 'id' | 'team' | 'table'>[],
): CardIssues {
  const byId = new Map(games.map((g) => [g.id, g]))
  const out: CardIssues = { teams: {}, tables: {} }
  const add = (map: Record<string, string[]>, id: string, message: string) => {
    const list = (map[id] ??= [])
    if (!list.includes(message)) list.push(message)
  }
  for (const issue of issues) {
    const game = byId.get(issue.gameId)
    if (!game) continue
    const message = issueMessage(issue)
    if (TEAM_CODES.has(issue.code) || !game.table) add(out.teams, game.team, message)
    else add(out.tables, game.table, message)
  }
  return out
}

/** The board card an issue concerns, as a CSS selector (E3-04). */
export function cardSelector(
  issue: { code: string; gameId: string },
  games: readonly Pick<GameRecord, 'id' | 'team' | 'table'>[],
): string | undefined {
  const game = games.find((g) => g.id === issue.gameId)
  if (!game) return undefined
  return TEAM_CODES.has(issue.code) || !game.table
    ? `[data-team-id="${game.team}"]`
    : `section[data-table="${game.table}"]`
}
