import { SCHEMA_VERSION, type HeadToHeadConfig, type Issue } from './types'

/** WRO 2026 RoboSports Double Tennis (General Rules §5, §7): 9 orange (+1), 2 purple (−2). */
export const WRO_2026_ROBOSPORTS: HeadToHeadConfig = Object.freeze({
  schemaVersion: SCHEMA_VERSION,
  matchesPerGame: 3,
  balls: Object.freeze([
    Object.freeze({ id: 'orange', label: 'Orange', value: 1, count: 9 }),
    Object.freeze({ id: 'purple', label: 'Purple', value: -2, count: 2 }),
  ]) as HeadToHeadConfig['balls'],
  gamePoints: Object.freeze({ win: 3, tie: 1, loss: 0 }),
  matchLengthMs: Object.freeze({ min: 60_000, max: 120_000 }),
})

export class HeadToHeadConfigError extends Error {
  constructor(readonly issues: Issue[]) {
    super(
      `Invalid head-to-head configuration: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`,
    )
    this.name = 'HeadToHeadConfigError'
  }
}

export type ConfigValidation =
  { ok: true; config: HeadToHeadConfig; issues: [] } | { ok: false; issues: Issue[] }

const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/
const KEYS = ['schemaVersion', 'matchesPerGame', 'balls', 'gamePoints', 'matchLengthMs']

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)

/**
 * Validates a head-to-head configuration (e.g. parsed JSON). Unknown properties are rejected so
 * that typos do not silently fall back to defaults.
 */
export function validateConfig(input: unknown): ConfigValidation {
  const issues: Issue[] = []
  const add = (path: string, code: string, message: string) => issues.push({ path, code, message })

  if (!isObject(input)) {
    add('', 'type', 'The configuration must be an object')
    return { ok: false, issues }
  }
  for (const key of Object.keys(input)) {
    if (!KEYS.includes(key)) add(key, 'unknown_property', `Unknown property "${key}"`)
  }
  if (input.schemaVersion !== SCHEMA_VERSION) {
    add('schemaVersion', 'schema_version', `schemaVersion must be ${SCHEMA_VERSION}`)
  }

  const matches = input.matchesPerGame
  if (!isInt(matches) || matches < 1 || matches > 15) {
    add('matchesPerGame', 'range', 'matchesPerGame must be a whole number from 1 to 15')
  }

  const balls = input.balls
  if (!Array.isArray(balls) || balls.length === 0) {
    add('balls', 'required', 'At least one ball kind is required')
  } else {
    const seen = new Set<string>()
    balls.forEach((ball: unknown, i) => {
      const path = `balls[${i}]`
      if (!isObject(ball)) {
        add(path, 'type', 'A ball kind must be an object')
        return
      }
      for (const key of Object.keys(ball)) {
        if (!['id', 'label', 'value', 'count'].includes(key)) {
          add(`${path}.${key}`, 'unknown_property', `Unknown property "${key}"`)
        }
      }
      if (typeof ball.id !== 'string' || !ID_PATTERN.test(ball.id)) {
        add(`${path}.id`, 'id', 'The id must start with a letter and use letters, digits, _ or -')
      } else if (seen.has(ball.id)) {
        add(`${path}.id`, 'duplicate_id', `Duplicate ball kind "${ball.id}"`)
      } else {
        seen.add(ball.id)
      }
      if (typeof ball.label !== 'string' || ball.label.trim() === '') {
        add(`${path}.label`, 'required', 'A label is required')
      }
      if (!isInt(ball.value) || ball.value === 0) {
        add(`${path}.value`, 'value', 'The value must be a whole number other than 0')
      }
      if (!isInt(ball.count) || ball.count < 1 || ball.count > 99) {
        add(`${path}.count`, 'range', 'The count must be a whole number from 1 to 99')
      }
    })
  }

  const points = input.gamePoints
  if (!isObject(points)) {
    add('gamePoints', 'required', 'gamePoints { win, tie, loss } is required')
  } else {
    for (const key of Object.keys(points)) {
      if (!['win', 'tie', 'loss'].includes(key)) {
        add(`gamePoints.${key}`, 'unknown_property', `Unknown property "${key}"`)
      }
    }
    for (const key of ['win', 'tie', 'loss'] as const) {
      if (!isInt(points[key])) add(`gamePoints.${key}`, 'type', `${key} must be a whole number`)
    }
    if (
      isInt(points.win) &&
      isInt(points.tie) &&
      isInt(points.loss) &&
      !(points.win > points.tie && points.tie >= points.loss)
    ) {
      add('gamePoints', 'order', 'Points must satisfy win > tie ≥ loss')
    }
  }

  const length = input.matchLengthMs
  if (length !== undefined) {
    if (!isObject(length) || !isInt(length.min) || !isInt(length.max)) {
      add('matchLengthMs', 'type', 'matchLengthMs must be { min, max } in whole milliseconds')
    } else if (length.min < 1000 || length.max < length.min || length.max > 3_600_000) {
      add('matchLengthMs', 'range', 'Need 1 s ≤ min ≤ max ≤ 1 h')
    } else {
      for (const key of Object.keys(length)) {
        if (!['min', 'max'].includes(key)) {
          add(`matchLengthMs.${key}`, 'unknown_property', `Unknown property "${key}"`)
        }
      }
    }
  }

  if (issues.length > 0) return { ok: false, issues }
  return { ok: true, config: input as unknown as HeadToHeadConfig, issues: [] }
}

/** Like {@link validateConfig}, but throws {@link HeadToHeadConfigError}. */
export function parseConfig(input: unknown): HeadToHeadConfig {
  const result = validateConfig(input)
  if (!result.ok) throw new HeadToHeadConfigError(result.issues)
  return result.config
}

/**
 * The ball scores of a match lost by a decisive case (rule 3.10.1, "9 : −4"): the loser is left
 * with every ball of positive value, the winner with every ball of negative value.
 */
export function forfeitScore(config: HeadToHeadConfig): { loser: number; winner: number } {
  let loser = 0
  let winner = 0
  for (const ball of config.balls) {
    if (ball.value > 0) loser += ball.value * ball.count
    else winner += ball.value * ball.count
  }
  return { loser, winner }
}
