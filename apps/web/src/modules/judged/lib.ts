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

export type Certificate = 'gold' | 'silver' | 'bronze'

/**
 * Certificate thresholds (M13-14, Future Innovators 7.11) as "best X % of the teams": the best
 * 25 % get gold (better than 75 %), the next 25 % silver, the others bronze.
 */
export const DEFAULT_CERTIFICATES = { gold: 25, silver: 50 }

/** The certificate of the team on `rank` of `count` ranked teams. */
export function certificate(
  rank: number,
  count: number,
  thresholds: { gold: number; silver: number } = DEFAULT_CERTIFICATES,
): Certificate {
  const best = (rank / count) * 100
  if (best <= thresholds.gold + 1e-9) return 'gold'
  if (best <= thresholds.silver + 1e-9) return 'silver'
  return 'bronze'
}

/** Rounds a value for display, at most two decimals. */
export const formatPoints = (value: number | null | undefined) =>
  value === null || value === undefined ? '–' : String(Math.round(value * 100) / 100)
