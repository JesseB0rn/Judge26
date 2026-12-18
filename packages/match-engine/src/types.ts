/**
 * Head-to-head configuration and results (schema version 1).
 * Specified in docs/specifications/M12-robosports.md.
 *
 * Terms (WRO RoboSports): a **game** is played by two teams, `a` and `b`, and consists of
 * several **matches** (three in WRO 2026). In every match each team is left with balls on its
 * own half; their values add up to the team's **ball score**, and the lower ball score wins.
 */

export const SCHEMA_VERSION = 1

export type Side = 'a' | 'b'

export interface BallKind {
  /** Identifier used in ball counts, e.g. "orange". */
  id: string
  label: string
  /** Ball score per ball on a team's half, a whole number (orange +1, purple −2). */
  value: number
  /** Balls of this kind in play on the field, both halves together. */
  count: number
}

export interface HeadToHeadConfig {
  schemaVersion: typeof SCHEMA_VERSION
  /** Matches per game. WRO 2026: 3. */
  matchesPerGame: number
  balls: BallKind[]
  /** Points a game gives its winner, each team on a tie, and its loser. WRO 2026: 3 / 1 / 0. */
  gamePoints: { win: number; tie: number; loss: number }
  /** Random match length range in milliseconds. WRO 2026: 60–120 s. */
  matchLengthMs?: { min: number; max: number }
}

/** How a decisive case (rule §12) ends a match. */
export type CaseOutcome =
  /** The team the case applies to loses the match with the forfeit score (9 : −4). */
  | 'loss'
  /** The match is stopped and scored by the balls on each half. */
  | 'scored'

export interface DecisiveCase {
  /** Stable identifier stored on score sheets. */
  id: string
  /** Row in the WRO table of decisive cases. */
  row: number
  /** Rule number(s) in the general rules. */
  rule: string
  label: string
  outcome: CaseOutcome
  /** Counts as a violation for the ranking (rule 7.9.1). */
  violation: boolean
  /** Where the case can be recorded: on a single match, on the whole game, or both. */
  levels: readonly ('match' | 'game')[]
}

// --- Inputs (what a judge records) ---

/** Number of balls of each kind on one team's half, keyed by ball kind id. */
export type BallCounts = Record<string, number | null | undefined>

export interface MatchInput {
  /** Balls on each team's half when the match ended. Required unless a losing case ends it. */
  balls?: { a?: BallCounts; b?: BallCounts }
  /**
   * Why the match ended. Absent: the timer expired. A losing case names the team it applies
   * to; a scored case may name the team that caused it.
   */
  end?: { case: string; team?: Side }
  /**
   * What the judge's device drew before the match (M12-10), kept for the record: the ball layout
   * from the coin tosses and the random match length. Not used for scoring.
   */
  draw?: { layout?: string; lengthMs?: number }
}

export interface GameInput {
  matches: (MatchInput | null | undefined)[]
  /** A game-level decisive case (e.g. a failed robot check): the team loses every match. */
  forfeit?: { case: string; team: Side } | null
  /**
   * The robot check of each team before the game (rule 6.1.2): `true` passed, `false` failed,
   * absent not checked yet. A failed check needs the `robot_check` forfeit of that team.
   */
  checks?: { a?: boolean | null; b?: boolean | null } | null
  /**
   * Knock-out rounds only (rule 7.10): additional matches played while the teams are still
   * equal after the matches, violations and ball scores. The first one won decides the game.
   */
  extra?: (MatchInput | null | undefined)[]
}

export interface EvaluateOptions {
  /** Final mode only: both robot checks must have passed, unless the game was forfeited. */
  requireChecks?: boolean
  /** A knock-out game (rule 7.10): it must have a winner; additional matches are allowed. */
  knockout?: boolean
}

/** How a knock-out game was decided (rule 7.10). */
export interface KnockoutDecision {
  winner: Side
  decidedBy: 'matches' | 'violations' | 'ballScore' | 'extra'
}

export type EvaluationMode = 'draft' | 'final'

// --- Results ---

export interface Issue {
  code: string
  message: string
  /** Path into the input, e.g. "matches[1].balls.a.orange". */
  path: string
}

export interface MatchResult {
  /** Ball score of each team; null while the match is not complete. */
  score: { a: number | null; b: number | null }
  /** Lower ball score wins; null on a tie or while incomplete. */
  winner: Side | null
  complete: boolean
  /** The decisive case that ended the match (absent: the timer). */
  case?: string
  /** The team charged with a violation in this match. */
  violation: Side | null
  /** Human-readable explanation, e.g. "A 0 : 4 B → A". */
  formula: string
}

export interface GameResult {
  /** No issues: the sheet can be submitted (in final mode, every match is complete). */
  valid: boolean
  issues: Issue[]
  complete: boolean
  matches: MatchResult[]
  wins: { a: number; b: number }
  ties: number
  /** The game winner; null on a tie or while incomplete. */
  winner: Side | null
  /** Game points (3 / 1 / 0); null while incomplete. */
  points: { a: number | null; b: number | null }
  violations: { a: number; b: number }
  /** Sum of each team's own ball scores over the complete matches. */
  ballScore: { a: number; b: number }
  /** The game-level case, if the game was forfeited. */
  forfeit?: { case: string; team: Side }
  /** Knock-out games: the additional matches evaluated (rule 7.10). */
  extra?: MatchResult[]
  /** Knock-out games: the winner and how it was decided; null while undecided. */
  knockout?: KnockoutDecision | null
  /** M12-19: a tie-break game's winner, once one team has two more wins (7.9.3). */
  tiebreak?: { winner: Side } | null
}

// --- Standings ---

export type GameStatus = 'scheduled' | 'finalized'

export interface StandingsGame {
  id: string
  a: string
  b: string
  /** Only finalized games count; scheduled ones mark their teams provisional. */
  status: GameStatus
  input?: GameInput | null
}

export interface StandingsTeam {
  id: string
  name: string
}

export type StandingsKey = 'points' | 'violations' | 'opponentBallScore'

export interface StandingsEntry {
  team: string
  name: string
  rank: number
  shared: boolean
  /** Some of the team's games are not finalized yet. */
  provisional: boolean
  played: number
  won: number
  tied: number
  lost: number
  points: number
  violations: number
  /** Sum of the team's own ball scores (lower is better play; for information). */
  ballScore: number
  /** Sum of the ball scores the team's opponents were left with (tie-breaker 7.9.2). */
  opponentBallScore: number
  /**
   * Key that placed the team below the previous entry; `additionalMatches` when tie-break games
   * decided it (7.9.3); null for the first or a shared rank.
   */
  decidedBy: StandingsKey | 'additionalMatches' | null
  /** M12-19: tie-break games won against teams it was equal with on every key. */
  tiebreakWins: number
  /** Per game: opponent, points and ball scores, in input order. */
  games: {
    game: string
    opponent: string
    points: number
    ballScore: number
    opponentBallScore: number
    violations: number
  }[]
}

/** M15-02: a game of a knock-out round of `size` teams (2 = the final). */
export interface KnockoutGame {
  a: string
  b: string
  size: number
  /** Null while the game is open. */
  winner: Side | null
}

/** M15-02: a team's place after the knock-out. */
export interface PlacingEntry {
  team: string
  name: string
  rank: number
  shared: boolean
  provisional: boolean
  /** Teams of the smallest knock-out round it reached (2 = the final); null without one. */
  round: number | null
  /** Whether it won that round's game; null without one or while it is open. */
  won: boolean | null
}

export interface Standings {
  entries: StandingsEntry[]
  /** M15-02: the final placing, only in categories with knock-out games. */
  placing?: PlacingEntry[]
  /** Problems with the input; affected games are ignored. */
  issues: Issue[]
}
