import { t, te } from '@/i18n'
import type { BallKind, DecisiveCase } from '@judge26/match-engine'

/** A decisive case in the user's language; the engine's English label for unknown cases. */
export function caseLabel(c: Pick<DecisiveCase, 'id' | 'label'>): string {
  const key = `headToHead.cases.${c.id}`
  return te(key) ? t(key) : c.label
}

/** A ball kind in the user's language: WRO ball ids are translated, configured labels kept. */
export function ballLabel(ball: Pick<BallKind, 'id' | 'label'>): string {
  const key = `headToHead.balls.${ball.id}`
  return te(key) ? t(key) : ball.label
}
