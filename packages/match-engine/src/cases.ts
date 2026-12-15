import type { DecisiveCase } from './types'

// [row, rule, id, label, outcome, violation, levels]
// prettier-ignore
const ROWS = [
  [1, '3.1–3.10', 'ethics', 'Violation of the Ethics Code or unfair behavior', 'loss', true, ['game']],
  [2, '6.1.2', 'robot_check', 'A robot did not pass the robot check', 'loss', true, ['game']],
  [3, '6.10', 'no_show', 'Team did not show up within 90 seconds', 'loss', true, ['match', 'game']],
  [4, '6.17', 'physical_data_entry', 'Data entered through physical adjustments', 'loss', true, ['game']],
  [5, '6.20', 'not_started', 'Both robots did not move within 10 seconds of the start', 'loss', false, ['match']],
  [6, '6.21', 'robots_removed', 'Both robots removed from the field (malfunction)', 'loss', false, ['match']],
  [7, '6.23', 'free_part', 'A part left on the field blocks balls or reached the other half', 'loss', true, ['match']],
  [8, '6.24', 'signals', 'Data entered by signals to the robots during the match', 'loss', true, ['match']],
  [9, '6.27', 'red_area', 'A robot touched the red area of its ramp', 'loss', true, ['match']],
  [10, '6.28', 'contact_accidental', "A robot touched an opponent's robot by accident", 'scored', false, ['match']],
  [11, '6.28', 'contact_on_purpose', "A robot touched an opponent's robot on purpose", 'loss', true, ['match']],
  [12, '6.29', 'opponent_surface', "A robot touched a surface on the opponent's half", 'loss', true, ['match']],
  [13, '6.30', 'too_many_balls', 'Both robots operated more than 4 balls for more than 5 seconds', 'scored', false, ['match']],
  [14, '6.32.1', 'timer', 'The match timer expired', 'scored', false, ['match']],
  [15, '6.32.2', 'touch_opponent', "A robot touched the opponent's robot or half", 'loss', true, ['match']],
  [16, '6.32.3', 'oversize', 'A robot exceeded 200 × 200 × 200 mm', 'loss', true, ['match']],
  [17, '6.32.4', 'all_orange_one_half', 'All orange balls on one half for 10 seconds after the first 30', 'loss', false, ['match']],
  [18, '6.32.5', 'member_touch', 'A team member touched a robot, a ball or the field', 'loss', true, ['match']],
  [19, '6.32.6', 'left_field', 'Both robots drove outside the game field', 'loss', true, ['match']],
  [20, '6.32.7', 'ball_damaged', 'A robot damaged a ball', 'loss', true, ['match']],
  [21, '6.32.8', 'field_damaged', 'A robot or team member damaged the field or a game element', 'loss', true, ['match']],
  [22, '6.32.9', 'agreement', 'Stopped by agreement of both teams', 'scored', false, ['match']],
  [23, '6.32.10', 'both_removed', 'Both robots of a team removed from the field', 'loss', false, ['match']],
  [24, '6.33', 'removed_without_permission', 'Robots or balls removed without permission', 'loss', true, ['match']],
] as const

/**
 * The WRO 2026 RoboSports table of decisive cases (General Rules §12). Rows marked
 * "[Violation]" in the rules count as violations for the ranking (7.9.1); the others end the
 * match the same way but are not violations.
 *
 * Notes on the source:
 * - Row 3 (no-show) loses the match the first time and the whole game the second time, so it can
 *   be recorded on a match or on the game.
 * - Rows 6 and 23 describe the same situation (both robots removed) under two rules; both are
 *   kept so judges can cite either row.
 * - Row 17 (all orange balls on one half after 30 s, for 10 s) says "loses that Match 9:-4",
 *   while rule 6.32.4 says the match is scored. The table is followed; see the M12
 *   specification's open questions.
 */
export const DECISIVE_CASES: readonly DecisiveCase[] = Object.freeze(
  ROWS.map(([row, rule, id, label, outcome, violation, levels]) =>
    Object.freeze({ row, rule, id, label, outcome, violation, levels: Object.freeze([...levels]) }),
  ),
)

const BY_ID = new Map(DECISIVE_CASES.map((c) => [c.id, c]))

/** The decisive case with this id, or undefined. */
export function decisiveCase(id: string): DecisiveCase | undefined {
  return BY_ID.get(id)
}
