import {
  WRO_2026_ROBOSPORTS,
  type BallCounts,
  type GameInput,
  type HeadToHeadConfig,
  type MatchInput,
  type Side,
} from '@judge26/match-engine'

// Helpers of the head-to-head score sheet (M12-09, M12-10). Pure functions: the sheet keeps its
// state in the game input (`values`), which the server evaluates again.

export const SIDES: readonly Side[] = ['a', 'b']

/**
 * A ball layout of one half (rule 6.12): four coin tosses place the orange balls (each in row A
 * or B of its column), two more choose the column of the purple ball, which takes the free
 * position there. The other half is the same layout rotated; the middle orange ball is fixed.
 */
export interface BallLayout {
  orange: ('A' | 'B')[]
  /** Column of the purple ball, 0 – 3. */
  purple: number
}

/** Draws a layout with six coin tosses; `coin()` returns true for heads (A). */
export function drawLayout(coin: () => boolean = () => Math.random() < 0.5): BallLayout {
  const orange = [0, 1, 2, 3].map(() => (coin() ? 'A' : 'B') as 'A' | 'B')
  const purple = (coin() ? 0 : 2) + (coin() ? 0 : 1)
  return { orange, purple }
}

/** Stored form of a layout, e.g. "ABBA/3" (purple in column 3, counted from 1). */
export function layoutCode(layout: BallLayout): string {
  return `${layout.orange.join('')}/${layout.purple + 1}`
}

export function parseLayout(code: string | undefined): BallLayout | null {
  const match = /^([AB]{4})\/([1-4])$/.exec(code ?? '')
  if (!match) return null
  return { orange: match[1]!.split('') as ('A' | 'B')[], purple: Number(match[2]) - 1 }
}

/** What sits at row A or B of a column: an orange ball, the purple ball, or nothing. */
export function layoutCell(layout: BallLayout, column: number, row: 'A' | 'B') {
  if (layout.orange[column] === row) return 'orange'
  return layout.purple === column ? 'purple' : 'empty'
}

/** A random match length in whole seconds within the configured range (rule 6.13). */
export function drawLength(config: HeadToHeadConfig, random: () => number = Math.random): number {
  const range = config.matchLengthMs ?? WRO_2026_ROBOSPORTS.matchLengthMs!
  const min = Math.ceil(range.min / 1000)
  const max = Math.floor(range.max / 1000)
  return (min + Math.floor(random() * (max - min + 1))) * 1000
}

/** The game input stored in a sheet's values; missing parts are left out. */
export function asGame(values: unknown): GameInput {
  const v = (values ?? {}) as Partial<GameInput>
  return { ...v, matches: Array.isArray(v.matches) ? v.matches : [] }
}

/**
 * A copy of the game with match `index` replaced (null removes it); `list` "extra" edits the
 * additional matches of a knock-out game (M12-18).
 */
export function withMatch(
  game: GameInput,
  index: number,
  match: MatchInput | null,
  list: 'matches' | 'extra' = 'matches',
): GameInput {
  const matches = [...(game[list] ?? [])]
  while (matches.length <= index) matches.push(null)
  matches[index] = match
  while (matches.length && !matches[matches.length - 1]) matches.pop()
  const next = { ...game, [list]: matches }
  if (list === 'extra' && !matches.length) delete next.extra
  return next
}

/** A copy of a match with one ball count of one side set (null clears it). */
export function withBall(
  match: MatchInput | null | undefined,
  side: Side,
  ball: string,
  count: number | null,
): MatchInput {
  const balls = { ...match?.balls }
  const counts: BallCounts = { ...balls[side] }
  if (count === null) delete counts[ball]
  else counts[ball] = count
  balls[side] = counts
  return { ...match, balls }
}

/**
 * Records a team's robot check (M12-11). A failed check forfeits the game for that team (row 2);
 * passing it again removes that forfeit.
 */
export function withCheck(game: GameInput, side: Side, passed: boolean | null): GameInput {
  const checks = { ...game.checks, [side]: passed }
  let forfeit = game.forfeit ?? null
  if (passed === false) forfeit = { case: 'robot_check', team: side }
  else if (forfeit?.case === 'robot_check' && forfeit.team === side) {
    const other = side === 'a' ? 'b' : 'a'
    forfeit = checks[other] === false ? { case: 'robot_check', team: other } : null
  }
  const next: GameInput = { ...game, checks }
  if (forfeit) next.forfeit = forfeit
  else delete next.forfeit
  return next
}

/** Signed ball value for display: +1, −2. */
export function formatValue(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0'
}

/** A ball score for display, with a real minus sign. */
export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return '–'
  return score < 0 ? `−${-score}` : String(score)
}
