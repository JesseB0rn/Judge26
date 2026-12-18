import type { DeliberationPayload, DeliberationTeam } from './api'
import type { RankingConfig } from '@judge26/ranking-engine'
import {
  DEFAULT_GRADE_SCALE,
  type RulesetDefinition,
  type ScoringNode,
} from '@judge26/scoring-engine'

// Helpers of judged categories (M13).

/** A gradable criterion of a rubric with its section, for the side-by-side grades (M13-11). */
export interface CriterionRow {
  id: string
  label: string
  section: string
  /** Maximum points; for grades also the scale. */
  points: number | null
  scale: number | null
}

/** The criteria of a rubric in sheet order, each with the label of its top-level section. */
export function criteria(definition: RulesetDefinition | null | undefined): CriterionRow[] {
  const rows: CriterionRow[] = []
  const walk = (node: ScoringNode, section: string) => {
    if (node.type === 'group') {
      node.children.forEach((child) =>
        walk(child, section || (node.id === 'root' ? '' : node.label)),
      )
      return
    }
    rows.push({
      id: node.id,
      label: node.label,
      section,
      points: node.type === 'grade' || node.type === 'boolean' ? node.points : null,
      scale: node.type === 'grade' ? (node.scale ?? DEFAULT_GRADE_SCALE) : null,
    })
  }
  if (definition?.root) walk(definition.root, '')
  return rows
}

/**
 * M15-09: keys of the rounds whose attempts the ranking adds up: the deliberation, which takes
 * corrections and no visits. The server has the same rule (hooks/lib/judged.js).
 */
export function deliberationKeys(config: RankingConfig | null | undefined): string[] {
  const rounds = config?.rounds ?? []
  const keys = rounds.filter((r) => r.attempts?.op === 'ADD').map((r) => r.key)
  return keys.length < rounds.length ? keys : []
}

export type Certificate = 'gold' | 'silver' | 'bronze'

/**
 * Certificate thresholds (M13-14, Future Innovators 7.11) as "best X % of the teams": the best
 * 25 % get gold (better than 75 %), the next 25 % silver, the others bronze. The first always gets
 * gold.
 */
export const DEFAULT_CERTIFICATES = { gold: 25, silver: 50 }

/** The certificate of the team on `rank` of `count` ranked teams. */
export function certificate(
  rank: number,
  count: number,
  thresholds: { gold: number; silver: number } = DEFAULT_CERTIFICATES,
): Certificate {
  // M15-20: the best team gets gold, also among fewer than four teams.
  if (rank === 1) return 'gold'
  const best = (rank / count) * 100
  if (best <= thresholds.gold + 1e-9) return 'gold'
  if (best <= thresholds.silver + 1e-9) return 'silver'
  return 'bronze'
}

/** Rounds a value for display, at most two decimals. */
export const formatPoints = (value: number | null | undefined) =>
  value === null || value === undefined ? '–' : String(Math.round(value * 100) / 100)

/** The deliberation's teams in ranking order with rank, total and certificate (M13-11, M13-14). */
export function rankedTeams(data: DeliberationPayload): {
  team: DeliberationTeam
  rank: number | null
  total: number | null
  certificate: Certificate | null
}[] {
  const entries = new Map((data.ranking?.entries ?? []).map((e) => [e.team, e]))
  const ranked = (data.ranking?.entries ?? []).filter((e) => e.rank !== null).length
  return [...data.teams]
    .map((team) => {
      const entry = entries.get(team.id)
      const rank = entry?.rank ?? null
      return {
        team,
        rank,
        total: entry?.values[0] ?? null,
        certificate: rank && ranked ? certificate(rank, ranked, data.category.certificates) : null,
      }
    })
    .sort(
      (a, b) =>
        (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
        a.team.name.localeCompare(b.team.name),
    )
}

/**
 * M13-16: a stable key for a new award from its name ("Team Spirit Award" → "team_spirit_award"),
 * made unique among `taken`.
 */
export function awardKey(name: string, taken: readonly string[]): string {
  const base =
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'award'
  let key = base
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`
  return key
}

/** M13-16: the award list to store: named rows only, new ones with a fresh key. */
export function awardsToSave(rows: readonly { key: string; name: string }[]) {
  const taken = rows.map((r) => r.key).filter(Boolean)
  return rows
    .filter((r) => r.name.trim())
    .map((r) => {
      const key = r.key || awardKey(r.name, taken)
      if (!r.key) taken.push(key)
      return { key, name: r.name.trim() }
    })
}
