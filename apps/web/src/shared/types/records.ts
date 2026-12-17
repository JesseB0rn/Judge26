import { t, translatedLabels } from '@/i18n'
import type { HeadToHeadConfig } from '@judge26/match-engine'
// Record shapes of the PocketBase collections (see apps/backend/migrations).

export interface BaseRecord {
  id: string
  collectionId: string
  collectionName: string
  created: string
  updated: string
}

export type Role = 'admin' | 'event_manager' | 'head_judge' | 'judge'
export type EventStatus = 'draft' | 'published' | 'archived'
export type TeamStatus = 'draft' | 'submitted' | 'approved' | 'rejected' | 'withdrawn'

export interface UserRecord extends BaseRecord {
  email: string
  name: string
  verified: boolean
  avatar: string
  /** UI and email language (en, de, fr, it); empty until the user has used the app. */
  language?: string
  /** M13-08: school or institution and country, so judges do not judge their own teams. */
  organization?: string
  country?: string
}

export interface EventRecord extends BaseRecord {
  name: string
  season: number
  venue: string
  description: string
  status: EventStatus
  /** PocketBase datetime string ("YYYY-MM-DD HH:mm:ss.SSSZ") or "". */
  registration_opens_at: string
  registration_closes_at: string
  /** Decimals of run times, 0–3; empty (0) = whole seconds (M10-19). */
  time_decimals?: number
  /** Run times as seconds only instead of minutes:seconds. */
  time_seconds_only?: boolean
  /** Teams may refuse to confirm a score sheet, with a reason (M10-06). */
  allow_team_refusal?: boolean
  /** How new tables are named (M10-25). */
  table_labels?: '' | 'table_number' | 'number' | 'table_letter' | 'letter'
}

/** Contents of a template file (apps/backend/hooks/lib/templates.js). Only what the app shows is typed. */
export interface EventTemplateFile {
  format: string
  version: number
  name: string
  description: string
  days?: { offset: number; label: string }[]
  categories?: { code: string; name: string }[]
  tables?: { name: string }[]
  [key: string]: unknown
}

/** An event template in the library (M8-24); `data` is the template file. */
export interface EventTemplateRecord extends BaseRecord {
  name: string
  description: string
  data: EventTemplateFile
  format_version: number
  /** The exported event ("Name (season)") or "upload". */
  origin: string
  created_by: string
}

export interface RoleAssignmentRecord extends BaseRecord {
  user: string
  role: Role
  /** Empty for global roles (admin). */
  event: string
  expand?: { user?: UserRecord; event?: EventRecord }
}

export interface CompetitionDayRecord extends BaseRecord {
  event: string
  /** YYYY-MM-DD */
  date: string
  label: string
  /** Planner hours (HH:MM); empty = 08:00 / 18:00 (M4-14-01). */
  starts_at?: string
  ends_at?: string
}

export interface CategoryRecord extends BaseRecord {
  /** Empty for templates in the category library. */
  event: string
  name: string
  code: string
  description: string
  min_age: number
  max_age: number
  min_team_size: number
  max_team_size: number
  max_teams: number
  settings: unknown
  /** Ranking configuration (see @judge26/ranking-engine). */
  ranking: unknown
  /**
   * How the category plays (M12-04): runs (one team per game), head to head (two teams per
   * game, RoboSports) or judged (judging groups visit teams, M13). Empty means runs.
   */
  format?: CategoryFormat
  /** Head-to-head configuration (see @judge26/match-engine), or null for the WRO default. */
  head_to_head?: HeadToHeadConfig | null
  source: string
  /** M13-10: when the Future Innovators report and video are due, or "". */
  documents_due?: string
  /** M13-16: the special awards of a judged category. */
  awards?: { key: string; name: string }[] | null
  /** M6-10: the public sees the live (provisional) ranking. */
  public_live?: boolean
  /** M6-10: id of the ranking snapshot published as the official ranking, or "". */
  published_snapshot?: string
  /** Set by the server when the official ranking is published. */
  results_published_at?: string
  results_published_by?: string
  expand?: { event?: EventRecord }
}

export type CategoryFormat = 'runs' | 'head_to_head' | 'judged'

export interface TeamMember {
  first_name: string
  last_name: string
  birth_year: number
}

export interface TeamRecord extends BaseRecord {
  event: string
  category: string
  name: string
  organization: string
  country: string
  /** Unused since M8-A (teams have no owner); kept so older records stay valid. */
  coach: string
  /** The team's optional contact (shown as "Contact"); gets schedule emails when set. */
  coach_name: string
  coach_email: string
  members: TeamMember[] | null
  /** M13-15: the team's own scoring sheet (game rule) in a mixed judged category; empty: the round's. */
  game_rule?: string
  /** Active (`approved`) or `withdrawn`; the others only occur on teams registered before M8-A. */
  status: TeamStatus
  review_note: string
  submitted_at: string
  reviewed_at: string
  reviewed_by: string
  expand?: { event?: EventRecord; category?: CategoryRecord }
}

/** A file attached to a team by an event manager (M1-13). The file is protected. */
export interface TeamDocumentRecord extends BaseRecord {
  team: string
  title: string
  /** Stored file name; download it with a file token (see teams/documents.ts). */
  file: string
  uploaded_by: string
  /** M13-10: the Future Innovators project report or video; "" or "other" otherwise. */
  kind?: '' | 'other' | 'report' | 'video'
}

/** M13-12: correction points of the deliberation, with the reason. */
export interface CorrectionRecord extends BaseRecord {
  category: string
  round: string
  team: string
  points: number
  reason: string
  created_by: string
}

export const ROLE_LABELS = translatedLabels<Role>(
  ['admin', 'event_manager', 'head_judge', 'judge'],
  (role) => t(`common.roles.${role}`),
)

export type RulesetStatus = 'draft' | 'published'

/** One game of a category with its own versioned ruleset; rounds choose one. */
export interface GameRuleRecord extends BaseRecord {
  category: string
  key: string
  name: string
  description: string
  position: number
  /** The public may try the active score sheet on the live pages (off by default). */
  public_preview?: boolean
}

export interface RulesetRecord extends BaseRecord {
  category: string
  /** The game rule this version belongs to; versions are numbered per game rule. */
  game_rule?: string
  version: number
  status: RulesetStatus
  /** Ruleset definition (see @judge26/scoring-engine). Drafts may be invalid. */
  definition: unknown
  notes: string
  fingerprint: string
  published_at: string
  published_by: string
  source: string
}

export interface RoundRecord extends BaseRecord {
  category: string
  key: string
  name: string
  position: number
  /** Shared maintenance/testing phase duration, in minutes. */
  testing_minutes: number
  /** Shared scoring phase duration, in minutes. */
  scoring_minutes: number
  /** Competition day on which the round is played, or "". */
  day?: string
  /** Game rule the round is scored with, or "" (then the category's only game rule). */
  game_rule?: string
  /** Robot check before scoring (M10-08, M10-09); new rounds default to synchronous. */
  check_mode?: 'off' | 'synchronous' | 'asynchronous'
  /** M12-07: how a head-to-head round's games were generated, or null. */
  pairing?: RoundPairing | null
  /** When the head judge released a synchronous round for scoring (M10-11). */
  released_at?: string
}

export type GameStatus = 'scheduled' | 'completed' | 'disqualified' | 'absent'

export interface RoundPairing {
  seed: number
  games_per_team: number
  rest: number
  tables: string[]
  teams: number
  rotations: number
  slots: number
  generated_at?: string
  /** M12-18: knock-out rounds do not count for the standings. M13-07: judged visits. */
  kind?: 'round_robin' | 'knockout' | 'tiebreak' | 'swiss' | 'visits'
  /** M13-07: visits per team, and sessions in which a judging group waits. */
  visits_per_team?: number
  gaps?: { table: string; name: string; session: number }[]
  /** Knock-out rounds: the places of the bracket and the round they follow ("" = standings). */
  size?: number
  from_round?: string
}

/** The server-computed result of a head-to-head game (`games.result`, M12-05). */
export interface HeadToHeadResult {
  complete: boolean
  winner: 'a' | 'b' | null
  points: { a: number | null; b: number | null }
  wins: { a: number; b: number }
  ties: number
  violations: { a: number; b: number }
  ballScore: { a: number; b: number }
  forfeit: { case: string; team: 'a' | 'b' } | null
  /** M12-18: knock-out games, how the winner was decided. */
  knockout?: {
    winner: 'a' | 'b'
    decidedBy: 'matches' | 'violations' | 'ballScore' | 'extra'
  } | null
  matches: {
    score: { a: number | null; b: number | null }
    winner: 'a' | 'b' | null
    case: string | null
    violation: 'a' | 'b' | null
    formula: string
  }[]
}

export interface GameRecord extends BaseRecord {
  round: string
  team: string
  attempt: number
  status: GameStatus
  /** Derived from `values` when `ruleset` is set. */
  points: number
  /** 0 = no time recorded. */
  time_ms: number
  ruleset: string
  values: Record<string, unknown> | null
  notes: string
  /** Schedule: assigned table id or "". */
  table: string
  /** Position in the per-round sequence at the assigned table; 0 means unassigned. */
  sequence: number
  /** M14: judges of this game, in addition to those of its table. */
  judges?: string[]
  /** M12: the second team of a head-to-head game, or "". */
  opponent?: string
  /** M12: the result of a completed head-to-head game, computed by the server. */
  result?: HeadToHeadResult | null
  expand?: { round?: RoundRecord; team?: TeamRecord; opponent?: TeamRecord; table?: TableRecord }
}

export interface TableRecord extends BaseRecord {
  event: string
  name: string
  position: number
  active: boolean
  /** Empty = accepts every category of the event. */
  categories: string[]
  /** Judges of this table; each of them scores its games (M8-E). */
  judges: string[]
  expand?: { judges?: UserRecord[] }
}

export interface RankingSnapshotRecord extends BaseRecord {
  category: string
  title: string
  config: unknown
  config_fingerprint: string
  inputs: unknown
  /** A ranking; for `kind` "standings" (M12-16) the match engine's standings. */
  result: import('@judge26/ranking-engine').Ranking
  fingerprint: string
  created_by: string
  /** M12-16: "standings" for head-to-head categories; "ranking" (or empty) otherwise. */
  kind?: 'ranking' | 'standings'
}

/** Configurable email of a notification (M7-02). Keys are fixed by the server. */
/** One notification in one language (M7-02); each key exists once per language. */
export interface MailTemplateRecord extends BaseRecord {
  key: string
  /** en, de, fr or it: the recipient's language picks the template. */
  language: string
  name: string
  enabled: boolean
  subject: string
  body: string
}

export type MailStatus = 'pending' | 'sent' | 'failed'

/** A queued notification and its delivery state (M7-01). Read-only. */
export interface MailOutboxRecord extends BaseRecord {
  template: string
  to: string
  subject: string
  html: string
  status: MailStatus
  attempts: number
  next_attempt_at: string
  last_error: string
  sent_at: string
  immediate: boolean
  event: string
  team: string
  expand?: { team?: TeamRecord }
}

/** An administrative action (M7-08). Written by the server only. */
export interface AuditLogRecord extends BaseRecord {
  actor: string
  actor_label: string
  action: string
  collection: string
  record: string
  event: string
  summary: string
  changes: Record<string, unknown> | null
  ip: string
  /** The role an admin was viewing as (M8-C), e.g. "judge · Swiss Final". */
  view_as?: string
}
