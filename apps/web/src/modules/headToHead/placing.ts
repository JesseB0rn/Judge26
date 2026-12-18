import { t } from '@/i18n'
import type { PlacingEntry } from '@judge26/match-engine'

/** How far a team got: "Winner of the final", "Semi-final" … or "Standings" (M15-02). */
export function reachedLabel(entry: PlacingEntry): string {
  if (entry.round === null) return t('headToHead.placing.standings')
  if (entry.round === 2) {
    return entry.won ? t('headToHead.placing.champion') : t('headToHead.placing.final')
  }
  if (entry.round === 4) return t('headToHead.placing.semi')
  if (entry.round === 8) return t('headToHead.placing.quarter')
  return t('headToHead.placing.last', { n: entry.round })
}
