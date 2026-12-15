import type { Issue } from './types'

export interface Pairing {
  a: string
  b: string
}

/** A set of games in which no team plays twice; they can run at the same time. */
export interface Rotation {
  games: Pairing[]
  /** Teams without a game in this rotation. */
  byes: string[]
}

export interface RoundRobinOptions {
  /**
   * Seed for the random pairing (rule 6.3: "pairing of the teams is random"). The same seed
   * and teams always give the same result. Absent: teams keep their given order.
   */
  seed?: number
  /**
   * Games per team for a partial round robin ("as many other teams as possible"). Absent or
   * `teams − 1`: everyone plays everyone once.
   */
  gamesPerTeam?: number
}

export type RoundRobinResult =
  | { ok: true; rotations: Rotation[]; gamesPerTeam: number; issues: [] }
  | { ok: false; issues: Issue[] }

/** Small, fast, seedable PRNG (mulberry32); deterministic across platforms. */
export function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], seed: number): T[] {
  const next = random(seed)
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j] as T, out[i] as T]
  }
  return out
}

/** Circle method: n − 1 rotations (n even) or n rotations with one bye each (n odd). */
function circle(teams: readonly string[], rotations: number): Rotation[] {
  const BYE = null
  const ring: (string | null)[] = teams.length % 2 === 0 ? [...teams] : [...teams, BYE]
  const n = ring.length
  const out: Rotation[] = []
  for (let r = 0; r < rotations; r++) {
    const games: Pairing[] = []
    const byes: string[] = []
    for (let i = 0; i < n / 2; i++) {
      const x = ring[i] as string | null
      const y = ring[n - 1 - i] as string | null
      if (x === BYE || y === BYE) {
        byes.push((x ?? y) as string)
        continue
      }
      // Alternate halves so no team is always on the same side.
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 1
      games.push(swap ? { a: y, b: x } : { a: x, b: y })
    }
    out.push({ games, byes })
    // Keep ring[0] fixed, rotate the rest clockwise.
    ring.splice(1, 0, ring.pop() as string | null)
  }
  return out
}

/**
 * Odd number of teams, even number of games each: the circulant graph where each team meets the
 * k/2 nearest teams on either side of a ring, packed greedily into rotations.
 */
function circulant(teams: readonly string[], k: number): Rotation[] {
  const n = teams.length
  const pairs: Pairing[] = []
  for (let d = 1; d <= k / 2; d++) {
    for (let i = 0; i < n; i++) {
      const j = (i + d) % n
      pairs.push(
        d % 2 === 1
          ? { a: teams[i] as string, b: teams[j] as string }
          : { a: teams[j] as string, b: teams[i] as string },
      )
    }
  }
  const rotations: { games: Pairing[]; busy: Set<string> }[] = []
  for (const p of pairs) {
    let slot = rotations.find((r) => !r.busy.has(p.a) && !r.busy.has(p.b))
    if (!slot) {
      slot = { games: [], busy: new Set() }
      rotations.push(slot)
    }
    slot.games.push(p)
    slot.busy.add(p.a)
    slot.busy.add(p.b)
  }
  return rotations.map((r) => ({ games: r.games, byes: teams.filter((t) => !r.busy.has(t)) }))
}

/**
 * Pairs teams for a round robin (rule 6.3): each team plays every other team once, or, for a
 * partial round robin, every team plays the same number of games against different teams.
 * Games are grouped in rotations in which no team plays twice.
 */
export function roundRobin(
  teams: readonly string[],
  options: RoundRobinOptions = {},
): RoundRobinResult {
  const issues: Issue[] = []
  const n = teams.length
  if (new Set(teams).size !== n) {
    issues.push({ path: 'teams', code: 'duplicate_team', message: 'Every team can be listed once' })
  }
  if (n < 2) {
    issues.push({ path: 'teams', code: 'too_few_teams', message: 'At least two teams are needed' })
  }
  const k = options.gamesPerTeam ?? n - 1
  if (!Number.isInteger(k) || k < 1 || k > n - 1) {
    issues.push({
      path: 'gamesPerTeam',
      code: 'range',
      message: `Games per team must be a whole number from 1 to ${Math.max(1, n - 1)}`,
    })
  } else if ((n * k) % 2 === 1) {
    issues.push({
      path: 'gamesPerTeam',
      code: 'odd_total',
      message: `${n} teams cannot each play ${k} games: every game needs two teams. Choose ${k - 1} or ${k + 1}.`,
    })
  }
  if (options.seed !== undefined && !Number.isInteger(options.seed)) {
    issues.push({ path: 'seed', code: 'type', message: 'The seed must be a whole number' })
  }
  if (issues.length > 0) return { ok: false, issues }

  const order = options.seed === undefined ? [...teams] : shuffle(teams, options.seed)
  const full = k === n - 1
  const rotations =
    full || n % 2 === 0 ? circle(order, full ? (n % 2 === 0 ? n - 1 : n) : k) : circulant(order, k)
  return { ok: true, rotations, gamesPerTeam: k, issues: [] }
}

export interface PlacedGame extends Pairing {
  /** 0-based index of the table (field). */
  table: number
  /** 0-based time slot; games in one slot run at the same time on different tables. */
  slot: number
  /** 0-based rotation the game came from. */
  rotation: number
}

export interface PlaceOptions {
  /**
   * Slots a team rests between two games (rule 6.11: practice time between games). Default 1.
   * Relaxed for a slot only when no game could run in it otherwise.
   */
  rest?: number
}

/**
 * Places games on tables in time slots (M12-07): games keep their rotation order as far as
 * possible, a slot never has a team twice, and a team rests `rest` slots between games when
 * the table count allows it.
 */
export function placeOnTables(
  rotations: readonly Rotation[],
  tables: number,
  options: PlaceOptions = {},
): PlacedGame[] {
  if (!Number.isInteger(tables) || tables < 1) throw new RangeError('At least one table is needed')
  const rest = Math.max(0, Math.floor(options.rest ?? 1))
  const queue = rotations.flatMap((r, rotation) => r.games.map((g) => ({ ...g, rotation })))
  const lastSlot = new Map<string, number>()
  const placed: PlacedGame[] = []
  for (let slot = 0; queue.length > 0; slot++) {
    const busy = new Set<string>()
    const rested = (team: string) => {
      const last = lastSlot.get(team)
      return last === undefined || slot - last > rest
    }
    const pick = (strict: boolean) => {
      for (let i = 0; i < queue.length && busy.size / 2 < tables; i++) {
        const g = queue[i] as (typeof queue)[number]
        if (busy.has(g.a) || busy.has(g.b)) continue
        if (strict && !(rested(g.a) && rested(g.b))) continue
        queue.splice(i--, 1)
        busy.add(g.a)
        busy.add(g.b)
        placed.push({ ...g, table: busy.size / 2 - 1, slot })
      }
    }
    pick(true)
    if (busy.size === 0) pick(false)
    for (const team of busy) lastSlot.set(team, slot)
  }
  return placed
}

/**
 * Seed order of a knock-out bracket of `size` places (a power of two): 1, 8, 4, 5, 2, 7, 3, 6
 * for eight. Seeds 1 and 2 can only meet in the final.
 */
export function bracketOrder(size: number): number[] {
  if (!Number.isInteger(size) || size < 2 || (size & (size - 1)) !== 0) {
    throw new RangeError('A knock-out bracket has 2, 4, 8, … places')
  }
  let order = [1, 2]
  while (order.length < size) {
    const n = order.length * 2 + 1
    order = order.flatMap((seed) => [seed, n - seed])
  }
  return order
}

/**
 * The first knock-out round (M12-18): the best `size` teams of the standings, in ranking order,
 * paired 1 – n, n/2 – n/2+1, … in bracket order, so that the winners of consecutive games meet
 * in the next round (see nextKnockoutRound).
 */
export function knockoutRound(ranked: readonly string[], size: number): Pairing[] {
  if (ranked.length < size) throw new RangeError(`${size} teams are needed, ${ranked.length} given`)
  const order = bracketOrder(size)
  const games: Pairing[] = []
  for (let i = 0; i < order.length; i += 2) {
    games.push({ a: ranked[order[i]! - 1]!, b: ranked[order[i + 1]! - 1]! })
  }
  return games
}

/** The next knock-out round: the winners of games 1 and 2 meet, then of 3 and 4, and so on. */
export function nextKnockoutRound(winners: readonly string[]): Pairing[] {
  if (winners.length < 2 || winners.length % 2 !== 0) {
    throw new RangeError('The previous round must have an even number of games, at least two')
  }
  const games: Pairing[] = []
  for (let i = 0; i < winners.length; i += 2) games.push({ a: winners[i]!, b: winners[i + 1]! })
  return games
}
