import { scoreState } from '@/modules/judging/lib'
import type {
  Assignment,
  EventCheckProgress,
  PartsCheckProgress,
  RoundProgress,
} from '@/modules/judging/types'

/**
 * The state of a competition day, for the home page (E3-01, ANI-78 in
 * docs/design-review/POLISH-ROADMAP.md): its rounds in order with their progress, and the next
 * gate that holds the floor. Pure: no Vue, no API.
 */

export interface TodayRound {
  id: string
  name: string
  category: string
  /** HH:MM from the schedule planner, or "". */
  startsAt: string
  total: number
  /** Games with a final result. */
  done: number
  /** Sheets waiting for review. */
  waiting: number
  /** Games run at the table: final, recorded or waiting for review (E4-04). */
  played: number
  /** Planned length of the scoring run in minutes, or 0. */
  minutes: number
  /** done: every game final; now: the first round not done; later: the rest. */
  state: 'done' | 'now' | 'later'
}

/** The rounds with games on `date` (YYYY-MM-DD), by start time, then category and position. */
export function todayRounds(games: readonly Assignment[], date: string): TodayRound[] {
  const rounds = new Map<string, TodayRound & { position: number }>()
  for (const g of games) {
    if (g.day?.date.slice(0, 10) !== date) continue
    const r = rounds.get(g.round.id) ?? {
      id: g.round.id,
      name: g.round.name,
      category: g.category.code,
      startsAt: g.round.starts_at ?? '',
      position: g.round.position,
      minutes: g.round.scoring_minutes ?? 0,
      total: 0,
      done: 0,
      waiting: 0,
      played: 0,
      state: 'later' as const,
    }
    const state = scoreState(g)
    r.total++
    if (state === 'final' || state === 'recorded') r.done++
    if (state === 'submitted') r.waiting++
    if (state === 'final' || state === 'recorded' || state === 'submitted') r.played++
    rounds.set(g.round.id, r)
  }
  const sorted = [...rounds.values()].sort(
    (a, b) =>
      (a.startsAt || '99:99').localeCompare(b.startsAt || '99:99') ||
      a.category.localeCompare(b.category) ||
      a.position - b.position,
  )
  let current = false
  return sorted.map(({ position: _position, ...r }) => {
    if (r.done === r.total) return { ...r, state: 'done' }
    if (current) return { ...r, state: 'later' }
    current = true
    return { ...r, state: 'now' }
  })
}

export type Gate =
  | { kind: 'parts'; check: PartsCheckProgress; confirmed: number; tables: number }
  | { kind: 'release'; round: RoundProgress; ready: number; tables: number }

/**
 * What holds the floor next on day `dayId`: an open parts check, else a synchronous round not
 * released yet (the earliest of `order`, the day's round ids in playing order, if given).
 */
export function nextGate(
  checks: EventCheckProgress,
  dayId: string,
  order: readonly string[] = [],
): Gate | undefined {
  const parts = checks.parts_checks
    .filter((p) => p.day?.id === dayId && !p.completed_at)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0]
  if (parts)
    return {
      kind: 'parts',
      check: parts,
      confirmed: parts.tables.filter((t) => t.confirmed_at).length,
      tables: parts.tables.length,
    }
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  const round = checks.rounds
    .filter((r) => r.day?.id === dayId && r.check_mode === 'synchronous' && !r.released_at)
    .sort((a, b) => rank(a.id) - rank(b.id) || a.position - b.position)[0]
  if (round)
    return {
      kind: 'release',
      round,
      ready: round.tables.filter((t) => t.ready).length,
      tables: round.tables.length,
    }
  return undefined
}

/** "HH:MM" → minutes after midnight, or null. */
export function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** Within this many minutes of the plan, a round is on time. */
export const DRIFT_TOLERANCE = 5

export type Drift =
  | { kind: 'on-time' }
  | {
      kind: 'behind' | 'ahead'
      minutes: number
      /** Projected end, minutes after midnight. */ end: number
    }

/**
 * How a round runs against the plan (E4-04, "schedule drift"): at the pace so far, when will
 * it end compared with its planned end? Undefined before it starts, without a planned start
 * and length, or before the first game is run (no pace yet), unless it is already overdue.
 */
export function roundDrift(
  round: Pick<TodayRound, 'startsAt' | 'minutes' | 'total' | 'played'>,
  now: number,
): Drift | undefined {
  const start = minutesOf(round.startsAt)
  if (start === null || !round.minutes || !round.total || now <= start) return undefined
  if (round.played >= round.total) return undefined
  const plannedEnd = start + round.minutes
  const elapsed = now - start
  const end = round.played
    ? Math.round(start + (elapsed * round.total) / round.played)
    : now > plannedEnd
      ? now + Math.round(round.minutes / round.total) * round.total
      : undefined
  if (end === undefined) return undefined
  const minutes = end - plannedEnd
  if (Math.abs(minutes) <= DRIFT_TOLERANCE) return { kind: 'on-time' }
  return { kind: minutes > 0 ? 'behind' : 'ahead', minutes: Math.abs(minutes), end }
}

export interface FloorTable {
  id: string
  name: string
  total: number
  played: number
  /** scoring: a sheet is being filled in; returned: a sheet came back; ready: the next team is
   *  up; done: every game today is run. */
  state: 'scoring' | 'returned' | 'ready' | 'done'
  /** The team at the table now, or next. */
  team: string
  /** Two or more games behind the other tables of its current round. */
  behind: boolean
}

/**
 * The hall as a map of tables (E4-04, "live floor map"): per table today, its state, the team
 * at it and whether it falls behind the other tables of the same round.
 */
export function floorTables(games: readonly Assignment[], date: string): FloorTable[] {
  const today = games.filter((g) => g.table && g.day?.date.slice(0, 10) === date)
  const order = new Map(todayRounds(games, date).map((r, i) => [r.id, i]))
  const byTable = new Map<string, Assignment[]>()
  for (const g of today) byTable.set(g.table!.id, [...(byTable.get(g.table!.id) ?? []), g])
  const isPlayed = (g: Assignment) => ['final', 'recorded', 'submitted'].includes(scoreState(g))

  const rows = [...byTable.values()].map((list) => {
    list.sort(
      (a, b) =>
        (order.get(a.round.id) ?? 0) - (order.get(b.round.id) ?? 0) || a.sequence - b.sequence,
    )
    const inProgress = list.find((g) => scoreState(g) === 'draft')
    const returned = list.find((g) => scoreState(g) === 'returned')
    const next = inProgress ?? returned ?? list.find((g) => !isPlayed(g))
    const played = list.filter(isPlayed).length
    const state: FloorTable['state'] = inProgress
      ? 'scoring'
      : returned
        ? 'returned'
        : next
          ? 'ready'
          : 'done'
    const round = next?.round.id ?? ''
    const roundPlayed = list.filter((g) => g.round.id === round && isPlayed(g)).length
    return {
      id: list[0]!.table!.id,
      name: list[0]!.table!.name,
      total: list.length,
      played,
      state,
      team: next?.team.name ?? '',
      round,
      roundPlayed,
    }
  })
  // Behind: two or more games short of the best table in the same round.
  const best = new Map<string, number>()
  for (const r of rows)
    if (r.round) best.set(r.round, Math.max(best.get(r.round) ?? 0, r.roundPlayed))
  return rows
    .map(({ round, roundPlayed, ...r }) => ({
      ...r,
      behind: !!round && (best.get(round) ?? 0) - roundPlayed >= 2,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}
