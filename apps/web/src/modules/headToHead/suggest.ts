import type { RoundRecord } from '@/shared/types/records'

/** What the generate dialog offers first for a round (M15-06, M15-07). */
export interface PairingSuggestion {
  kind: 'round_robin' | 'knockout' | 'tiebreak' | 'swiss'
  /** Places of a knock-out from the standings. */
  size: number
  /** The knock-out round whose winners play, or "" for the standings. */
  from: string
}

const KNOCKOUT_KEY = /^(F|SF|QF|HF|VF|KO\d*|R16)$/i
const REGULAR_KEY = /^(RR|R|G)\d*$/i

/**
 * Suggests what a round most likely is from the rounds before it: the winners of a knock-out
 * round nobody follows yet; a knock-out after the regular games, with two teams per round still
 * to come (final 2, semi-final 4, quarter-final 8); a regular round otherwise.
 */
export function suggestPairing(
  round: RoundRecord,
  rounds: readonly RoundRecord[],
  teamCount: number,
): PairingSuggestion {
  const largest = teamCount < 2 ? 2 : 2 ** Math.floor(Math.log2(teamCount))
  const stored = round.pairing
  if (stored) {
    const kind = stored.kind && stored.kind !== 'visits' ? stored.kind : 'round_robin'
    return { kind, size: stored.size ?? largest, from: stored.from_round ?? '' }
  }
  const sorted = [...rounds].sort((a, b) => a.position - b.position || a.key.localeCompare(b.key))
  const index = sorted.findIndex((r) => r.id === round.id)
  const earlier = sorted.slice(0, index).filter((r) => r.pairing && r.pairing.kind !== 'tiebreak')
  const later = sorted.slice(index + 1).filter((r) => !r.pairing).length
  const size = Math.min(largest, 2 ** (later + 1))

  const followed = new Set(sorted.map((r) => r.pairing?.from_round).filter(Boolean))
  const open = [...earlier]
    .reverse()
    .find(
      (r) => r.pairing!.kind === 'knockout' && (r.pairing!.size ?? 4) > 2 && !followed.has(r.id),
    )
  if (open) return { kind: 'knockout', size, from: open.id }

  const last = earlier.at(-1)?.pairing
  if (!last) return { kind: 'round_robin', size, from: '' }
  const regular =
    last.kind === 'swiss'
      ? !KNOCKOUT_KEY.test(round.key)
      : last.kind !== 'knockout' && REGULAR_KEY.test(round.key)
  if (regular) return { kind: last.kind === 'swiss' ? 'swiss' : 'round_robin', size, from: '' }
  return { kind: 'knockout', size, from: '' }
}
