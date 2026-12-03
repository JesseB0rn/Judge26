import { onScopeDispose, ref, watch } from 'vue'

/**
 * What changed in a ranking since the viewer last saw it (E2-03, ANI-72 / ANI-85 in
 * docs/design-review/POLISH-ROADMAP.md): rank moves (▲ 2) and teams whose ranked value changed,
 * a new score. Paper can only show the state; the screen can show the change.
 */

export interface RankedEntry {
  team: string
  rank: number | null
  values: readonly unknown[]
}

export interface RankChange {
  /** Places moved up (positive) or down (negative); 0 if the rank stayed. */
  moved: number
  /** The value the ranking is decided by first changed: a new score. */
  scored: boolean
}

interface Seen {
  rank: number | null
  first: string
}

/** Changes between two states of a ranking; teams that are new or unchanged are left out. */
export function diffRanking(
  before: ReadonlyMap<string, Seen>,
  entries: readonly RankedEntry[],
): Map<string, RankChange> {
  const changes = new Map<string, RankChange>()
  for (const e of entries) {
    const was = before.get(e.team)
    if (!was) continue
    const moved = was.rank !== null && e.rank !== null ? was.rank - e.rank : 0
    const scored = was.first !== JSON.stringify(e.values[0] ?? null)
    if (moved !== 0 || scored) changes.set(e.team, { moved, scored })
  }
  return changes
}

function snapshot(entries: readonly RankedEntry[]): Map<string, Seen> {
  return new Map(
    entries.map((e) => [e.team, { rank: e.rank, first: JSON.stringify(e.values[0] ?? null) }]),
  )
}

/** How long a change stays marked. */
export const CHANGE_HOLD_MS = 10_000

// Per ranking (category), for the whole page: the TV remounts its ranking on every slide, and
// a change that arrives while another slide shows must still be marked when it comes round.
const seen = new Map<string, Map<string, Seen>>()
const marked = new Map<string, Map<string, RankChange & { until: number }>>()

/**
 * Tracks the changes of the ranking `key`. The first state is the baseline: nothing is marked
 * on page load. Each change stays marked for CHANGE_HOLD_MS.
 */
export function useRankChanges(
  key: () => string | undefined,
  entries: () => readonly RankedEntry[] | undefined,
  now: () => number = Date.now,
) {
  const tick = ref(0)
  let timer: ReturnType<typeof setTimeout> | undefined

  function schedule(k: string) {
    if (timer) clearTimeout(timer)
    const until = Math.min(...[...(marked.get(k)?.values() ?? [])].map((c) => c.until))
    if (Number.isFinite(until))
      timer = setTimeout(() => (tick.value++, schedule(k)), Math.max(0, until - now()))
  }

  watch(
    [key, entries],
    ([k, list]) => {
      if (!k || !list) return
      const before = seen.get(k)
      if (before) {
        const changes = diffRanking(before, list)
        if (changes.size) {
          const map = marked.get(k) ?? new Map()
          for (const [team, c] of changes) map.set(team, { ...c, until: now() + CHANGE_HOLD_MS })
          marked.set(k, map)
          tick.value++
        }
      }
      seen.set(k, snapshot(list))
      schedule(k)
    },
    { immediate: true },
  )

  onScopeDispose(() => timer && clearTimeout(timer))

  /** The change of `team`, while it is marked. */
  function change(team: string): RankChange | undefined {
    void tick.value
    const k = key()
    const c = k ? marked.get(k)?.get(team) : undefined
    return c && c.until > now() ? { moved: c.moved, scored: c.scored } : undefined
  }

  return { change }
}

/** For tests: forget every ranking seen on this page. */
export function resetRankChanges() {
  seen.clear()
  marked.clear()
}
