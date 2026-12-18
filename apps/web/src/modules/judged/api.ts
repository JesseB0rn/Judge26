import { pb } from '@/shared/api/pocketbase'
import type { CorrectionRecord, GameStatus } from '@/shared/types/records'
import type { RulesetDefinition, ScoreValues } from '@judge26/scoring-engine'
import type { Ranking } from '@judge26/ranking-engine'

// Judged categories (M13): visits, deliberation and corrections
// (apps/backend/hooks/judged.pb.js, hooks/head_to_head.pb.js).

export interface DeliberationVisit {
  game: string
  round: string
  attempt: number
  session: number
  group: { id: string; name: string }
  /** M13-08: judges of the group who share the team's organization or country. */
  conflict: string[]
  status: GameStatus
  points: number | null
  sheet: {
    status: string
    ruleset: string
    values: ScoreValues
    comment: string
    /** M13-16: the special awards the group nominated the team for. */
    nominations?: string[]
    judge: string
  } | null
}

/** M13-16: a special award with the groups' nominations and the decided winner. */
export interface DeliberationAward {
  key: string
  name: string
  /** Teams by number of nominating visits, most first. */
  nominations: { team: string; count: number }[]
  winner: { id: string; team: string; decided_by: string; updated: string } | null
}

export interface DeliberationCorrection {
  id: string
  round: string
  points: number
  reason: string
  created_by: string
  created: string
}

export interface DeliberationTeam {
  id: string
  name: string
  organization: string
  country: string
  visits: DeliberationVisit[]
  corrections: DeliberationCorrection[]
  planned: number
  scored: number
  average: number | null
  correction_total: number
  /** Visits still to come (M13-T05). */
  provisional: boolean
}

export interface DeliberationPayload {
  category: {
    id: string
    name: string
    code: string
    event: string
    format: 'judged'
    results_published_at: string
    /** M13-14: % of ranked teams for gold and silver; absent before M13-14. */
    certificates?: { gold: number; silver: number }
  }
  rounds: { id: string; key: string; name: string; visits: boolean; deliberation?: boolean }[]
  /** Rubrics by ruleset id, as the visits' sheets used them. */
  rulesets: Record<string, RulesetDefinition | null>
  teams: DeliberationTeam[]
  /** M13-16: the category's special awards. */
  awards?: DeliberationAward[]
  ranking: Ranking | null
}

/** Every team's visits side by side, corrections and the live ranking (M13-11). */
export function getDeliberation(categoryId: string) {
  return pb.send<DeliberationPayload>(`/api/categories/${categoryId}/deliberation`, {})
}

export interface VisitsRequest {
  seed?: number
  visits_per_team?: number
  tables?: string[]
  dry_run?: boolean
}

export interface VisitsPreview {
  dry_run: boolean
  kind: 'visits'
  seed: number
  visits_per_team: number
  teams: number
  slots: number
  gaps: { table: string; name: string; session: number }[]
  games: {
    team: { id: string; name: string }
    table: { id: string; name: string }
    sequence: number
    attempt: number
  }[]
}

/** Previews or generates the visits of a judged round (M13-07). */
export function generateVisits(roundId: string, body: VisitsRequest) {
  return pb.send<VisitsPreview>(`/api/rounds/${roundId}/pairing`, { method: 'POST', body })
}

const corrections = () => pb.collection<CorrectionRecord>('corrections')

/** Adds correction points for a team, with the required reason (M13-12). */
export function addCorrection(input: {
  category: string
  round: string
  team: string
  points: number
  reason: string
}) {
  return corrections().create(input)
}

export function deleteCorrection(id: string) {
  return corrections().delete(id)
}

const decisions = () => pb.collection('award_decisions')

/** M13-16: the team that wins the award; replaces an earlier decision. */
export function decideAward(
  categoryId: string,
  award: DeliberationAward,
  team: string,
): Promise<unknown> {
  if (award.winner) return decisions().update(award.winner.id, { team })
  return decisions().create({ category: categoryId, award: award.key, team })
}

/** M13-16: takes the decision back. */
export function clearAward(award: DeliberationAward): Promise<unknown> {
  return award.winner ? decisions().delete(award.winner.id) : Promise.resolve()
}
