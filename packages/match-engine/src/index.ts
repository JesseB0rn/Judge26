export * from './types'
export { DECISIVE_CASES, decisiveCase } from './cases'
export {
  HeadToHeadConfigError,
  WRO_2026_ROBOSPORTS,
  forfeitScore,
  parseConfig,
  validateConfig,
} from './config'
export type { ConfigValidation } from './config'
export { TIEBREAK_LEAD, evaluateGame, evaluateTiebreak, knockoutWinner, matchWinner } from './game'
export { STANDINGS_KEYS, computeStandings } from './standings'
export { computePlacing } from './placing'
export {
  bracketOrder,
  knockoutRound,
  nextKnockoutRound,
  placeOnTables,
  random,
  roundRobin,
  shuffle,
} from './pairing'
export type {
  Pairing,
  PlaceOptions,
  PlacedGame,
  RoundRobinOptions,
  RoundRobinResult,
  Rotation,
} from './pairing'
export { planVisits, visitConflict } from './visits'
export { swissPairs } from './swiss'
export type { SwissOptions, SwissResult } from './swiss'
export type { Visit, VisitGroup, VisitOptions, VisitPlan, VisitTeam } from './visits'
