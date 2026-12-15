import { decisiveCase } from './cases'
import { forfeitScore } from './config'
import type {
  BallCounts,
  EvaluateOptions,
  EvaluationMode,
  GameInput,
  GameResult,
  HeadToHeadConfig,
  Issue,
  KnockoutDecision,
  MatchInput,
  MatchResult,
  Side,
} from './types'

const SIDES: readonly Side[] = ['a', 'b']
const other = (side: Side): Side => (side === 'a' ? 'b' : 'a')
const isSide = (v: unknown): v is Side => v === 'a' || v === 'b'

function formatScore(a: number, b: number, winner: Side | null): string {
  const n = (x: number) => (x < 0 ? `−${-x}` : String(x))
  return `A ${n(a)} : ${n(b)} B → ${winner === null ? 'tie' : winner.toUpperCase()}`
}

/** The winner of a match by ball score: the lower score wins (rule 7.3). */
export function matchWinner(a: number, b: number): Side | null {
  if (a < b) return 'a'
  if (b < a) return 'b'
  return null
}

function incomplete(formula: string, caseId?: string): MatchResult {
  return {
    score: { a: null, b: null },
    winner: null,
    complete: false,
    ...(caseId ? { case: caseId } : {}),
    violation: null,
    formula,
  }
}

function lostBy(config: HeadToHeadConfig, loser: Side, caseId: string, violation: boolean) {
  const forfeit = forfeitScore(config)
  const score =
    loser === 'a'
      ? { a: forfeit.loser, b: forfeit.winner }
      : { a: forfeit.winner, b: forfeit.loser }
  const c = decisiveCase(caseId)
  return {
    score,
    winner: other(loser),
    complete: true,
    case: caseId,
    violation: violation ? loser : null,
    formula: `${loser.toUpperCase()} loses (row ${c?.row}, ${caseId}): ${formatScore(score.a, score.b, other(loser))}`,
  } satisfies MatchResult
}

/** Ball score of one half, or null if a count is missing. Reports invalid counts. */
function ballScore(
  config: HeadToHeadConfig,
  counts: BallCounts | undefined,
  path: string,
  issue: (path: string, code: string, message: string) => void,
): number | null {
  let total = 0
  let missing = false
  if (counts !== undefined && counts !== null && typeof counts === 'object') {
    for (const key of Object.keys(counts)) {
      if (!config.balls.some((b) => b.id === key)) {
        issue(`${path}.${key}`, 'unknown_ball', `Unknown ball kind "${key}"`)
      }
    }
  }
  for (const ball of config.balls) {
    const value = counts?.[ball.id]
    if (value === undefined || value === null) {
      missing = true
      continue
    }
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > ball.count) {
      issue(
        `${path}.${ball.id}`,
        'ball_count',
        `${ball.label}: a whole number from 0 to ${ball.count} is required`,
      )
      missing = true
      continue
    }
    total += value * ball.value
  }
  return missing ? null : total
}

function evaluateMatch(
  config: HeadToHeadConfig,
  input: MatchInput | null | undefined,
  index: number,
  mode: EvaluationMode,
  issues: Issue[],
  /** "extra" for the additional matches of a knock-out game (rule 7.10). */
  list: 'matches' | 'extra' = 'matches',
): MatchResult {
  const base = `${list}[${index}]`
  const issue = (path: string, code: string, message: string) =>
    issues.push({ path, code, message })

  if (input === null || input === undefined) {
    if (mode === 'final') issue(base, 'match_missing', `Match ${index + 1} has no result`)
    return incomplete(`Match ${index + 1}: not played yet`)
  }

  const end = input.end
  let caseId: string | undefined
  if (end !== undefined && end !== null) {
    const c = decisiveCase(end.case)
    if (!c || !c.levels.includes('match')) {
      issue(`${base}.end.case`, 'unknown_case', `"${end.case}" is not a decisive case of a match`)
      return incomplete(`Match ${index + 1}: invalid end`)
    }
    if (end.team !== undefined && !isSide(end.team)) {
      issue(`${base}.end.team`, 'team', 'The team must be "a" or "b"')
      return incomplete(`Match ${index + 1}: invalid end`, c.id)
    }
    if (c.outcome === 'loss') {
      if (!isSide(end.team)) {
        issue(`${base}.end.team`, 'team_required', `Name the team that ${c.label.toLowerCase()}`)
        return incomplete(`Match ${index + 1}: which team?`, c.id)
      }
      return lostBy(config, end.team, c.id, c.violation)
    }
    caseId = c.id
  }

  const scores = { a: 0, b: 0 }
  let missing = false
  for (const side of SIDES) {
    const s = ballScore(config, input.balls?.[side], `${base}.balls.${side}`, issue)
    if (s === null) missing = true
    else scores[side] = s
  }

  // Each ball is on one half at most (the unmoved middle ball counts for neither).
  for (const ball of config.balls) {
    const a = input.balls?.a?.[ball.id]
    const b = input.balls?.b?.[ball.id]
    if (typeof a === 'number' && typeof b === 'number' && a >= 0 && b >= 0 && a + b > ball.count) {
      issue(
        `${base}.balls`,
        'too_many_balls',
        `${ball.label}: ${a + b} counted, only ${ball.count} in play`,
      )
      missing = true
    }
  }

  if (missing) {
    if (mode === 'final' && !issues.some((i) => i.path.startsWith(base))) {
      issue(`${base}.balls`, 'balls_missing', `Match ${index + 1}: enter the balls on both halves`)
    }
    return incomplete(`Match ${index + 1}: balls not complete`, caseId)
  }

  const winner = matchWinner(scores.a, scores.b)
  return {
    score: { ...scores },
    winner,
    complete: true,
    ...(caseId ? { case: caseId } : {}),
    violation: null,
    formula: formatScore(scores.a, scores.b, winner),
  }
}

/**
 * Evaluates a game sheet: each match's ball scores and winner, the game winner (most matches
 * won; equal wins is a tie, rules 7.6 and 7.7), game points, violations and ball score sums.
 *
 * In `draft` mode missing results are allowed (the game is just incomplete); in `final` mode
 * every match must be complete for the sheet to be valid.
 */
export function evaluateGame(
  config: HeadToHeadConfig,
  input: GameInput | null | undefined,
  mode: EvaluationMode = 'final',
  options: EvaluateOptions = {},
): GameResult {
  const issues: Issue[] = []
  const matchInputs = Array.isArray(input?.matches) ? input.matches : []
  if (matchInputs.length > config.matchesPerGame) {
    issues.push({
      path: 'matches',
      code: 'too_many_matches',
      message: `A game has ${config.matchesPerGame} matches`,
    })
  }

  let matches: MatchResult[]
  let forfeit: GameResult['forfeit']
  const violations = { a: 0, b: 0 }

  const f = input?.forfeit
  const fc = f ? decisiveCase(f.case) : undefined
  if (f && (!fc || !fc.levels.includes('game'))) {
    issues.push({
      path: 'forfeit.case',
      code: 'unknown_case',
      message: `"${f.case}" is not a decisive case of a game`,
    })
  } else if (f && !isSide(f.team)) {
    issues.push({ path: 'forfeit.team', code: 'team_required', message: 'Name the team' })
  }

  if (f && fc && fc.levels.includes('game') && isSide(f.team)) {
    // The team loses the game: every match counts as lost with the forfeit score (rule 6.1.2).
    forfeit = { case: fc.id, team: f.team }
    matches = Array.from({ length: config.matchesPerGame }, () =>
      lostBy(config, f.team, fc.id, false),
    )
    if (fc.violation) violations[f.team] += 1
  } else {
    matches = Array.from({ length: config.matchesPerGame }, (_, i) =>
      evaluateMatch(config, matchInputs[i], i, mode, issues),
    )
    for (const m of matches) if (m.violation) violations[m.violation] += 1
  }

  // Robot checks (6.1.2): a failed check forfeits the game; a final sheet may need both passed.
  const checks = input?.checks ?? {}
  for (const side of SIDES) {
    const passed = checks[side]
    if (passed === false && !(forfeit && forfeit.team === side && forfeit.case === 'robot_check')) {
      issues.push({
        path: `checks.${side}`,
        code: 'check_failed',
        message: `Team ${side.toUpperCase()} failed the robot check: record the game as forfeited`,
      })
    } else if (mode === 'final' && options.requireChecks && !forfeit && passed !== true) {
      issues.push({
        path: `checks.${side}`,
        code: 'check_missing',
        message: `Check team ${side.toUpperCase()}'s robots before the game`,
      })
    }
  }

  const wins = { a: 0, b: 0 }
  let ties = 0
  const ballScore = { a: 0, b: 0 }
  for (const m of matches) {
    if (!m.complete) continue
    if (m.winner) wins[m.winner] += 1
    else ties += 1
    ballScore.a += m.score.a ?? 0
    ballScore.b += m.score.b ?? 0
  }

  const complete = matches.every((m) => m.complete)
  const winner: Side | null = !complete
    ? null
    : wins.a > wins.b
      ? 'a'
      : wins.b > wins.a
        ? 'b'
        : null
  const { win, tie, loss } = config.gamePoints
  const points = !complete
    ? { a: null, b: null }
    : winner === null
      ? { a: tie, b: tie }
      : winner === 'a'
        ? { a: win, b: loss }
        : { a: loss, b: win }

  const result: GameResult = {
    valid: false,
    issues,
    complete,
    matches,
    wins,
    ties,
    winner,
    points,
    violations,
    ballScore,
    ...(forfeit ? { forfeit } : {}),
  }

  const extraInputs = Array.isArray(input?.extra) ? input.extra : []
  if (options.knockout) {
    // Rule 7.10: the game needs a winner; additional matches decide when all else is equal.
    let decision = knockoutWinner(result)
    const extra: MatchResult[] = []
    if (complete && !decision) {
      for (let i = 0; i < extraInputs.length; i++) {
        const m = evaluateMatch(config, extraInputs[i], i, mode, issues, 'extra')
        extra.push(m)
        if (m.complete && m.winner) {
          decision = { winner: m.winner, decidedBy: 'extra' }
          break
        }
      }
      if (!decision && mode === 'final') {
        issues.push({
          path: `extra[${extra.length}]`,
          code: 'knockout_undecided',
          message: 'The teams are still equal: play an additional match',
        })
      }
    } else if (extraInputs.some((m) => m)) {
      issues.push({
        path: 'extra',
        code: 'extra_not_needed',
        message: 'Additional matches are only played while the teams are equal',
      })
    }
    result.extra = extra
    result.knockout = decision
  } else if (extraInputs.some((m) => m)) {
    issues.push({
      path: 'extra',
      code: 'extra_not_allowed',
      message: 'Additional matches are only played in knock-out rounds',
    })
  }

  result.valid = issues.length === 0 && (mode === 'draft' || complete)
  return result
}

/**
 * The winner of a game that must have one (knock-out, rule 7.10): the game winner, else fewer
 * violations in this game, else the team whose opponent was left with the higher ball score.
 * `null` means the teams are still equal and additional matches decide.
 */
export function knockoutWinner(result: GameResult): KnockoutDecision | null {
  if (!result.complete) return null
  if (result.winner) return { winner: result.winner, decidedBy: 'matches' }
  if (result.violations.a !== result.violations.b) {
    return {
      winner: result.violations.a < result.violations.b ? 'a' : 'b',
      decidedBy: 'violations',
    }
  }
  // Team a's opponent's ball score is b's own ball score: higher is better for a.
  if (result.ballScore.a !== result.ballScore.b) {
    return { winner: result.ballScore.b > result.ballScore.a ? 'a' : 'b', decidedBy: 'ballScore' }
  }
  return null
}

/** Wins ahead a team needs in additional matches to break a tie in the standings (7.9.3). */
export const TIEBREAK_LEAD = 2

/**
 * A tie-break game (M12-19, rule 7.9.3): two teams still equal in the standings play
 * additional matches (`extra`) until one has won two more than the other. It gives no game
 * points; it only orders the two teams. A game-level decisive case (e.g. a no-show) decides it
 * for the other team. In `final` mode it must be decided, with no match after the decision.
 */
export function evaluateTiebreak(
  config: HeadToHeadConfig,
  input: GameInput | null | undefined,
  mode: EvaluationMode = 'final',
): GameResult {
  const issues: Issue[] = []
  if (Array.isArray(input?.matches) && input.matches.some((m) => m)) {
    issues.push({
      path: 'matches',
      code: 'matches_not_allowed',
      message: 'A tie-break game has additional matches only',
    })
  }
  const wins = { a: 0, b: 0 }
  const violations = { a: 0, b: 0 }
  const ballScore = { a: 0, b: 0 }
  let ties = 0
  let winner: Side | null = null
  let forfeit: GameResult['forfeit']
  const extra: MatchResult[] = []

  const f = input?.forfeit
  const fc = f ? decisiveCase(f.case) : undefined
  if (f && fc && fc.levels.includes('game') && isSide(f.team)) {
    forfeit = { case: fc.id, team: f.team }
    winner = f.team === 'a' ? 'b' : 'a'
    if (fc.violation) violations[f.team] += 1
  } else if (f) {
    issues.push({
      path: 'forfeit',
      code: 'unknown_case',
      message: `"${f.case}" is not a decisive case of a game`,
    })
  }

  const extraInputs = Array.isArray(input?.extra) ? input.extra : []
  if (!forfeit) {
    for (let i = 0; i < extraInputs.length; i++) {
      if (winner) {
        if (extraInputs[i]) {
          issues.push({
            path: `extra[${i}]`,
            code: 'extra_not_needed',
            message: 'The tie is broken: no more matches',
          })
        }
        continue
      }
      const m = evaluateMatch(config, extraInputs[i], i, mode, issues, 'extra')
      extra.push(m)
      if (!m.complete) continue
      if (m.winner) wins[m.winner] += 1
      else ties += 1
      if (m.violation) violations[m.violation] += 1
      ballScore.a += m.score.a ?? 0
      ballScore.b += m.score.b ?? 0
      if (Math.abs(wins.a - wins.b) >= TIEBREAK_LEAD) winner = wins.a > wins.b ? 'a' : 'b'
    }
  }
  if (!winner && mode === 'final') {
    issues.push({
      path: `extra[${extra.length}]`,
      code: 'tiebreak_undecided',
      message: `Play on until one team has won ${TIEBREAK_LEAD} more matches`,
    })
  }

  return {
    valid: issues.length === 0 && (mode === 'draft' || !!winner),
    issues,
    complete: !!winner,
    matches: [],
    wins,
    ties,
    winner,
    points: { a: null, b: null },
    violations,
    ballScore,
    ...(forfeit ? { forfeit } : {}),
    extra,
    tiebreak: winner ? { winner } : null,
  }
}
