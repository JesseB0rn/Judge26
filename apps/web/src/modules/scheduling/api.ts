import { pb } from '@/shared/api/pocketbase'
import type { CategoryRecord, GameRecord, TableRecord } from '@/shared/types/records'

const byEvent = (eventId: string) => pb.filter('event = {:event}', { event: eventId })

export function listTables(eventId: string) {
  return pb
    .collection<TableRecord>('tables')
    .getFullList({ filter: byEvent(eventId), sort: 'position,name', expand: 'judges' })
}

export function listEventCategories(eventId: string) {
  return pb
    .collection<CategoryRecord>('categories')
    .getFullList({ filter: byEvent(eventId), sort: 'name' })
}

/**
 * All games of the event with their round and team (for the schedule). Filters by the team's
 * event, which equals the round's event (M3-02): filtering through `round` together with the
 * games access rule made the query take seconds even on a handful of records.
 */
export function listScheduleGames(eventId: string) {
  return pb.collection<GameRecord>('games').getFullList({
    filter: pb.filter('team.event = {:event}', { event: eventId }),
    expand: 'round,team,opponent,table',
  })
}

export { listEventRounds } from '@/modules/categories/api'

/** Names of the event's judges and head judges (managers cannot list users). */
export function listEventJudges(eventId: string) {
  return pb.send<{ id: string; name: string }[]>(`/api/events/${eventId}/judges`, {})
}

/** Active teams per category id: how many games a round needs. */
export async function countTeams(eventId: string): Promise<Record<string, number>> {
  const teams = await pb.collection('teams').getFullList<{ category: string }>({
    filter: pb.filter('event = {:event} && status = "approved"', { event: eventId }),
    fields: 'id,category',
  })
  const counts: Record<string, number> = {}
  for (const team of teams) counts[team.category] = (counts[team.category] ?? 0) + 1
  return counts
}

/**
 * Adds judges to games and removes them, as one write (M14). Refused with 409 when one of the
 * games changed since it was loaded.
 */
export function changeGameJudges(
  eventId: string,
  games: GameRecord[],
  change: { add?: string[]; remove?: string[] },
) {
  return pb
    .send<{ games: { id: string; judges: string[]; updated: string }[] }>(
      `/api/events/${eventId}/schedule/judges`,
      {
        method: 'POST',
        body: {
          games: games.map((g) => g.id),
          expected: Object.fromEntries(games.map((g) => [g.id, g.updated])),
          ...change,
        },
      },
    )
    .then((r) => r.games)
}

export interface GameAssignmentInput {
  table: string
  sequence: number
}

/**
 * Stores a table and sequence assignment using optimistic concurrency.
 */
export function saveGameAssignment(game: GameRecord, data: GameAssignmentInput) {
  return pb.collection<GameRecord>('games').update(game.id, {
    ...data,
    expected_updated: game.updated,
  })
}

export interface ScheduleIssue {
  code: string
  field: string
  gameId: string
  otherGameId?: string
  message: string
  /** M13-08, M14: conflict_of_interest and judge_double_booked name the judges. */
  judges?: string[]
}

export function listScheduleIssues(eventId: string) {
  return pb
    .send<{ issues: ScheduleIssue[] }>(`/api/events/${eventId}/schedule/validation`, {
      method: 'GET',
    })
    .then((r) => r.issues)
}

export interface GenerationPlacement {
  gameId: string
  table: string
  sequence: number
  label: string
}

export interface GenerationUnplaced {
  gameId: string
  label?: string
  /** M14: code of the team's category. */
  category?: string
  reasons: string[]
}

/** Non-complete results come back as HTTP 409 with a report. */
export type GenerationOutcome =
  | {
      status: 'complete'
      placements: GenerationPlacement[]
      dry_run: boolean
      created_games?: number
    }
  | {
      status: 'infeasible'
      message: string
      placedCount: number
      unplaced: GenerationUnplaced[]
    }
  | { status: 'invalid'; message: string; issues: ScheduleIssue[] }

/**
 * The report of a non-complete generation is the body of an HTTP 409. Returns it for such an
 * error, or null for any other error (which the caller must rethrow).
 */
export function reportFromError(error: unknown): GenerationOutcome | null {
  const failure = error as { status?: number; response?: GenerationOutcome } | null
  return failure?.status === 409 && failure.response ? failure.response : null
}

export async function generateSchedule(
  eventId: string,
  dryRun: boolean,
  /** Only this category's games (M14); without it, the whole event or nothing. */
  category?: string,
): Promise<GenerationOutcome> {
  try {
    return await pb.send<GenerationOutcome>(`/api/events/${eventId}/schedule/generate`, {
      method: 'POST',
      body: { dry_run: dryRun, ...(category ? { category } : {}) },
    })
  } catch (error) {
    const report = reportFromError(error)
    if (report) return report
    throw error
  }
}
