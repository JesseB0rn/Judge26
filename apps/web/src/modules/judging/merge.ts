import type { ScoreSheet, SheetInput } from './types'

// Combining two versions of a score sheet that two devices changed at the same time (M15-01).

/** Parts of a sheet that only make sense together, e.g. how a match ended and whose fault it was. */
const ATOMIC = new Set(['draw', 'end', 'forfeit'])

type Dict = Record<string, unknown>
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v)
const isList = (v: unknown): v is unknown[] => Array.isArray(v)

/** Equal values, whatever the order of the keys; an absent entry equals null. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b || (a ?? null) === (b ?? null)) return true
  if (isList(a) && isList(b)) {
    return a.length === b.length && a.every((x, i) => same(x, b[i]))
  }
  if (isDict(a) && isDict(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]))
  }
  return false
}

/**
 * Three-way merge: what only one side changed since `base` is taken from that side. Where both
 * changed the same entry, the stored one stays and `clash` is called.
 */
function merge(
  base: unknown,
  mine: unknown,
  stored: unknown,
  key: string,
  clash: () => void,
): unknown {
  if (same(mine, stored) || same(base, mine)) return stored
  if (same(base, stored)) return mine
  if (!ATOMIC.has(key)) {
    if (isDict(mine) && isDict(stored)) {
      const from = isDict(base) ? base : {}
      const out: Dict = {}
      for (const k of new Set([...Object.keys(stored), ...Object.keys(mine)])) {
        const value = merge(from[k], mine[k], stored[k], k, clash)
        if (value !== undefined) out[k] = value
      }
      return out
    }
    if (isList(mine) && isList(stored)) {
      // Matches of a head-to-head game, by their number.
      const from = isList(base) ? base : []
      return Array.from(
        { length: Math.max(mine.length, stored.length) },
        (_, i) => merge(from[i], mine[i], stored[i], key, clash) ?? null,
      )
    }
  }
  clash()
  return stored
}

/** The scored fields of a stored sheet. `manual`: points are entered by hand (no ruleset). */
export function sheetInput(sheet: ScoreSheet, manual: boolean): SheetInput {
  return {
    outcome: sheet.outcome,
    values: sheet.values ?? {},
    time_ms: sheet.time_ms,
    points: manual ? sheet.points : null,
    ...(sheet.comment ? { comment: sheet.comment } : {}),
    ...(sheet.nominations?.length ? { nominations: sheet.nominations } : {}),
  }
}

/** Combines this device's version with the stored one; `clashes`: both changed the same entry. */
export function mergeInputs(
  base: SheetInput,
  mine: SheetInput,
  stored: SheetInput,
): { input: SheetInput; clashes: boolean } {
  let clashes = false
  const clash = () => (clashes = true)
  const field = <K extends keyof SheetInput>(key: K) =>
    merge(base[key], mine[key], stored[key], key, clash) as SheetInput[K]
  const before = new Set(base.nominations ?? [])
  const nominations = [
    ...new Set([...(stored.nominations ?? []), ...(mine.nominations ?? [])]),
  ].filter(
    // Nominated by one side and taken back by neither.
    (k) =>
      !before.has(k) ||
      ((mine.nominations ?? []).includes(k) && (stored.nominations ?? []).includes(k)),
  )
  const comment = field('comment')
  return {
    input: {
      outcome: field('outcome'),
      values: field('values') ?? {},
      time_ms: field('time_ms'),
      points: field('points'),
      ...(comment === undefined ? {} : { comment }),
      ...(mine.nominations || stored.nominations ? { nominations } : {}),
    },
    clashes,
  }
}
