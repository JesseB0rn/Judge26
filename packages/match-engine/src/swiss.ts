import type { Pairing } from './pairing'

// M12-21: Swiss-system pairing (rule 6.3 allows it for large fields). Each round pairs teams of
// similar standing that have not met yet; the standings decide the order.

export interface SwissOptions {
  /** Pairs that already met, in either order. */
  played?: readonly Pairing[]
  /** Teams that already had a bye; they get another only when every team had one. */
  byes?: readonly string[]
}

export interface SwissResult {
  /** Games of the round, best-ranked pairs first; team `a` is the better-ranked one. */
  pairs: Pairing[]
  /** The team without a game this round (odd number of teams), or null. */
  bye: string | null
  /** Pairs that meet again because no pairing without a rematch exists. */
  rematches: Pairing[]
}

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Search steps before giving up on a rematch-free pairing (keeps large fields fast). */
const MAX_STEPS = 200_000

/**
 * Pairs the teams of a Swiss round. `ranked` is the current order (best first; for the first
 * round a random order). With an odd number of teams the lowest-ranked team without a bye sits
 * out. Each team, from the top, meets the best-ranked team it has not played; backtracking
 * avoids rematches whenever a pairing without one exists (within a search budget), else each
 * team takes the best opponent it has not met, and meets one again only when none is left.
 */
export function swissPairs(ranked: readonly string[], options: SwissOptions = {}): SwissResult {
  const met = new Set((options.played ?? []).map((p) => key(p.a, p.b)))
  const hadBye = new Set(options.byes ?? [])
  const teams = [...new Set(ranked)]

  let bye: string | null = null
  if (teams.length % 2 === 1) {
    const candidates = [...teams].reverse()
    bye = candidates.find((t) => !hadBye.has(t)) ?? candidates[0] ?? null
    teams.splice(teams.indexOf(bye as string), 1)
  }

  // Depth-first: pair the best unpaired team with the next opponent it has not met.
  let steps = 0
  const solve = (rest: string[]): Pairing[] | null => {
    if (!rest.length) return []
    const [first, ...others] = rest as [string, ...string[]]
    for (let i = 0; i < others.length; i++) {
      if (++steps > MAX_STEPS) return null
      const opponent = others[i] as string
      if (met.has(key(first, opponent))) continue
      const tail = solve(others.filter((_, j) => j !== i))
      if (tail) return [{ a: first, b: opponent }, ...tail]
    }
    return null
  }

  const clean = solve(teams)
  const pairs = clean ?? greedy(teams, met)
  return {
    pairs,
    bye,
    rematches: pairs.filter((p) => met.has(key(p.a, p.b))),
  }
}

/** Without a rematch-free pairing (or when the search gives up): top-down, rematches last. */
function greedy(teams: readonly string[], met: ReadonlySet<string>): Pairing[] {
  const rest = [...teams]
  const pairs: Pairing[] = []
  while (rest.length > 1) {
    const first = rest.shift() as string
    const i = rest.findIndex((t) => !met.has(key(first, t)))
    const [opponent] = rest.splice(i === -1 ? 0 : i, 1) as [string]
    pairs.push({ a: first, b: opponent })
  }
  return pairs
}
