import { t } from '@/i18n'
import { formatDay } from '@/shared/format'
import { timeRange } from '@/modules/judging/lib'
import type { PrintData, PrintPhase, PrintRound, PrintTable, PrintTeam } from './types'

// Page builders of the print center (M10-31 – M10-34). One page per record: a team (parking
// label, workplace sheet) or a table (table assignment).

export interface PrintFilter {
  /** Category id or "" (all). */
  category: string
  /** Day id or "" (all): records with a game (or, for tables, a round) on that day. */
  day: string
}

const roundOf = (data: PrintData, id: string) => data.rounds.find((r) => r.id === id)

export function dayLabel(data: PrintData, id: string) {
  const day = data.days.find((d) => d.id === id)
  return day ? day.label || formatDay(day.date) : ''
}

export function categoryOf(data: PrintData, id: string) {
  return data.categories.find((c) => c.id === id)
}

/** Approved teams of the filter, by category code and name (M10-32, M10-33). */
export function filterTeams(data: PrintData, filter: PrintFilter): PrintTeam[] {
  const code = (team: PrintTeam) => categoryOf(data, team.category)?.code ?? ''
  return data.teams
    .filter((team) => !filter.category || team.category === filter.category)
    .filter(
      (team) => !filter.day || team.games.some((g) => roundOf(data, g.round)?.day === filter.day),
    )
    .sort((a, b) => code(a).localeCompare(code(b)) || a.name.localeCompare(b.name))
}

/** Rounds with games at tables, for the table assignment (M10-34). */
export function roundOptions(data: PrintData, filter: PrintFilter): PrintRound[] {
  const placed = new Set(
    data.teams.flatMap((team) => team.games.filter((g) => g.table).map((g) => g.round)),
  )
  const date = (round: PrintRound) => data.days.find((d) => d.id === round.day)?.date ?? '9999'
  return data.rounds
    .filter((r) => placed.has(r.id))
    .filter((r) => !filter.category || r.category === filter.category)
    .filter((r) => !filter.day || r.day === filter.day)
    .sort((a, b) => date(a).localeCompare(date(b)) || a.position - b.position)
}

export const PHASE_ORDER: PrintPhase['phase'][] = ['maintenance', 'check', 'scoring']

/** One line of a team's schedule on its workplace sheet (M10-33). */
export interface ScheduleLine {
  key: string
  round: string
  what: string
  /** Day label, or "" while unplaced. */
  day: string
  /** "10:00–11:00", "from 10:00" for games, or "" while unplaced. */
  time: string
  table: string
  /** Playing position at the table, 0 if not placed. */
  sequence: number
}

/**
 * Every phase and game of a team (M10-33): per round the maintenance and robot check phases, then
 * one line per game with its table and position (the time is the start of the round's scoring
 * run). Rounds in the order of their scoring day and position.
 */
export function teamSchedule(data: PrintData, team: PrintTeam): ScheduleLine[] {
  const lines: ScheduleLine[] = []
  const date = (id: string) => data.days.find((d) => d.id === id)?.date ?? '9999'
  const rounds = [...new Set(team.games.map((g) => g.round))]
    .map((id) => roundOf(data, id))
    .filter((r): r is PrintRound => !!r)
    .sort((a, b) => date(a.day).localeCompare(date(b.day)) || a.position - b.position)
  for (const round of rounds) {
    const title = `${round.key} · ${round.name}`
    for (const phase of round.phases) {
      if (phase.phase === 'scoring') continue
      lines.push({
        key: `${round.id}:${phase.phase}`,
        round: title,
        what: t(`planner.phase.${phase.phase}`),
        day: dayLabel(data, phase.day),
        time: phase.starts_at ? timeRange(phase.starts_at, phase.duration_minutes) : '',
        table: '',
        sequence: 0,
      })
    }
    const scoring = round.phases.find((p) => p.phase === 'scoring')
    for (const game of team.games.filter((g) => g.round === round.id)) {
      lines.push({
        key: game.id,
        round: title,
        what: game.opponent
          ? t('headToHead.standings.against', {
              team: data.teams.find((x) => x.id === game.opponent)?.name ?? '',
            })
          : game.attempt > 1
            ? `${t('planner.phase.scoring')} · ${t('judging.attempt', { attempt: game.attempt })}`
            : t('planner.phase.scoring'),
        day: dayLabel(data, scoring?.day || round.day),
        time: scoring?.starts_at ? t('teams.mine.from', { time: scoring.starts_at }) : '',
        table: data.tables.find((tb) => tb.id === game.table)?.name ?? '',
        sequence: game.sequence,
      })
    }
  }
  return lines
}

/** The tables a team plays at, with their judges (M10-33). */
export function teamTables(data: PrintData, team: PrintTeam): PrintTable[] {
  const ids = new Set(team.games.map((g) => g.table).filter(Boolean))
  return data.tables.filter((tb) => ids.has(tb.id))
}

/** One table assignment page (M10-34): the round's teams at the table in playing order. */
export interface TablePage {
  table: PrintTable
  teams: { game: string; sequence: number; name: string; organization: string; attempt: number }[]
}

export function tablePages(data: PrintData, roundId: string): TablePage[] {
  return data.tables
    .map((table) => ({
      table,
      teams: data.teams
        .flatMap((team) =>
          team.games
            // A head-to-head game is listed once, under its first team, with both names.
            .filter((g) => g.round === roundId && g.table === table.id && !g.second)
            .map((g) => ({
              game: g.id,
              sequence: g.sequence,
              name: g.opponent
                ? t('headToHead.vs', {
                    a: team.name,
                    b: data.teams.find((x) => x.id === g.opponent)?.name ?? '',
                  })
                : team.name,
              organization: g.opponent ? '' : team.organization,
              attempt: g.attempt,
            })),
        )
        .sort((a, b) => a.sequence - b.sequence || a.attempt - b.attempt),
    }))
    .filter((page) => page.teams.length > 0)
}

/**
 * Round keys of the rounds with games at tables (R1, R2, …), for the single-page table
 * assignment: categories share their keys, so one key gives one page per category.
 */
export function roundKeyOptions(data: PrintData, filter: PrintFilter): string[] {
  const rounds = roundOptions(data, filter)
  return [...new Set(rounds.map((r) => r.key))].sort(
    (a, b) =>
      Math.min(...rounds.filter((r) => r.key === a).map((r) => r.position)) -
        Math.min(...rounds.filter((r) => r.key === b).map((r) => r.position)) ||
      a.localeCompare(b, undefined, { numeric: true }),
  )
}

/** One single-page table assignment: a category's round with every table of it. */
export interface CategoryPage {
  category: PrintData['categories'][number]
  round: PrintRound
  tables: TablePage[]
}

/** The round with `key` of every category in the filter that has games at tables, by code. */
export function categoryPages(data: PrintData, key: string, filter: PrintFilter): CategoryPage[] {
  return roundOptions(data, filter)
    .filter((r) => r.key === key)
    .map((round) => ({
      category: categoryOf(data, round.category)!,
      round,
      tables: tablePages(data, round.id),
    }))
    .filter((page) => page.category && page.tables.length > 0)
    .sort((a, b) => a.category.code.localeCompare(b.category.code))
}

/** M12-17: a printable head-to-head game sheet, one per game. */
export interface GameSheetPage {
  game: string
  round: PrintRound
  table: string
  sequence: number
  teamA: PrintTeam
  teamB: PrintTeam
  matches: number
  balls: { id: string; label: string; value: number }[]
}

/** M12-17: the game sheets of a head-to-head round, in playing order. */
export function gameSheetPages(data: PrintData, roundId: string): GameSheetPage[] {
  const round = roundOf(data, roundId)
  const config = round ? categoryOf(data, round.category)?.head_to_head : null
  if (!round || !config) return []
  const tableName = (id: string) => data.tables.find((x) => x.id === id)?.name ?? ''
  const order = (id: string) => data.tables.findIndex((x) => x.id === id)
  return data.teams
    .flatMap((team) =>
      team.games
        .filter((g) => g.round === roundId && g.opponent && !g.second)
        .map((g) => ({ team, g, b: data.teams.find((x) => x.id === g.opponent) })),
    )
    .filter((x): x is typeof x & { b: PrintTeam } => !!x.b)
    .sort((x, y) => x.g.sequence - y.g.sequence || order(x.g.table) - order(y.g.table))
    .map(({ team, g, b }) => ({
      game: g.id,
      round,
      table: tableName(g.table),
      sequence: g.sequence,
      teamA: team,
      teamB: b,
      matches: config.matches,
      balls: config.balls,
    }))
}

/** M12-17: rounds with head-to-head games, for the game sheet printout. */
export function headToHeadRounds(data: PrintData, filter: PrintFilter): PrintRound[] {
  return roundOptions(data, filter).filter((r) => !!categoryOf(data, r.category)?.head_to_head)
}

/** M13-14: one certificate page per ranked team of a published judged ranking. */
export interface CertificatePage {
  team: PrintTeam
  rank: number
  certificate: 'gold' | 'silver' | 'bronze'
}

/** M13-14: the certificates of the filtered teams, by category and rank. */
export function certificatePages(data: PrintData, filter: PrintFilter): CertificatePage[] {
  const teams = new Map(filterTeams(data, filter).map((team) => [team.id, team]))
  return data.categories.flatMap((c) =>
    (c.certificates?.teams ?? []).flatMap((x) => {
      const team = teams.get(x.team)
      return team ? [{ team, rank: x.rank, certificate: x.certificate }] : []
    }),
  )
}
