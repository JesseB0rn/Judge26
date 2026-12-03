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
      total: 0,
      done: 0,
      waiting: 0,
      state: 'later' as const,
    }
    const state = scoreState(g)
    r.total++
    if (state === 'final' || state === 'recorded') r.done++
    if (state === 'submitted') r.waiting++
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
