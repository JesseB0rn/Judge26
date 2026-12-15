import type { Ranking, RankingConfig } from '@judge26/ranking-engine'

// Shapes of the public API (apps/backend/hooks/lib/live.js, docs/specifications/M6-live.md).

/** Coarse state of a game; never includes results. */
export type GameState = 'upcoming' | 'scoring' | 'in_review' | 'done'

export interface PublicTeam {
  id: string
  name: string
  organization: string
  country: string
}

export interface PublicDay {
  id: string
  /** YYYY-MM-DD */
  date: string
  label: string
  /** Hours of the day (HH:MM, M4-14-01). */
  starts_at?: string
  ends_at?: string
}

export interface PublicEventInfo {
  id: string
  name: string
  season: number
  venue: string
  description: string
  status: 'published' | 'archived'
  /** Run times as seconds only instead of minutes:seconds. */
  time_seconds_only?: boolean
}

export interface PublicEventSummary extends PublicEventInfo {
  days: PublicDay[]
}

export interface PublicCategory {
  id: string
  name: string
  code: string
  /** M12: runs, head_to_head or judged; absent before M12. */
  format?: import('@/shared/types/records').CategoryFormat
  /** The live ranking is public. */
  live: boolean
  /** The published official ranking, if any. */
  official: { id: string; title: string; created: string; published_at: string } | null
}

/** GET /api/public/game-rules/{id}/preview: an active score sheet to try; nothing is saved. */
export interface PublicPreview {
  /** The category's event while it is public; null for templates and unpublished events. */
  event: PublicEventInfo | null
  category: { id: string; name: string; code: string }
  game_rule: { id: string; name: string; description: string }
  ruleset: { version: number; definition: unknown }
}

export interface PublicRound {
  id: string
  category: string
  key: string
  name: string
  position: number
  /** Competition day id or "". */
  day: string
}

export interface PublicGame {
  id: string
  category: string
  round: string
  team: PublicTeam
  /** M12: the second team of a head-to-head game. */
  opponent?: PublicTeam | null
  /** M12: the game's result once final. */
  result?: import('@/shared/types/records').HeadToHeadResult | null
  /** Table id or "" (not placed yet). */
  table: string
  sequence: number
  attempt: number
  state: GameState
  /**
   * M12-15: a head-to-head game in play: its complete matches (ball scores, winner; null while a
   * match is open) and the matches won so far. Only while live results are public.
   */
  live?: {
    matches: ({ score: { a: number | null; b: number | null }; winner: 'a' | 'b' | null } | null)[]
    wins: { a: number; b: number }
  } | null
}

export interface PublicEvent {
  revision: number
  event: PublicEventInfo
  days: PublicDay[]
  categories: PublicCategory[]
  tables: { id: string; name: string }[]
  rounds: PublicRound[]
  games: PublicGame[]
  /** Timetable: round phases and public blocks (M4-14-26). */
  planner?: import('@/modules/planner/types').PlannerData
}

export interface PublishedRanking {
  config: RankingConfig
  result: Ranking
}

/** A head-to-head game of the public results grid (M12-14). */
export interface PublicHeadToHeadGame {
  id: string
  round: { id: string; key: string; name: string; knockout?: boolean }
  team: string
  opponent: string
  table: string
  sequence: number
  state: GameState
  result: import('@/shared/types/records').HeadToHeadResult | null
}

export interface PublicRanking {
  revision: number
  category: {
    id: string
    name: string
    code: string
    event: string
    format?: import('@/shared/types/records').CategoryFormat
  }
  official:
    | (PublishedRanking & {
        id: string
        title: string
        created: string
        published_at: string
        fingerprint: string
      })
    | null
  live: PublishedRanking | null
  progress: { total: number; done: number; in_review: number }
  teams: Record<string, PublicTeam>
  /** M12-14: head to head, every game; empty otherwise. */
  games?: PublicHeadToHeadGame[]
  /**
   * M12: head to head, the standings as served; `official` and `live` then hold the same
   * standings as a ranking (see standingsAsRanking), so TV and share cards show them too.
   */
  standings?: {
    official: import('@judge26/match-engine').Standings | null
    live: import('@judge26/match-engine').Standings | null
  }
}

export type RankingSource = 'official' | 'live'
