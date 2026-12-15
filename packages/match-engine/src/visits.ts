import { shuffle } from './pairing'
import type { Issue } from './types'

// M13-07: visits of judging groups to the teams' booths (WRO Future Innovators 7.9, 8.3).
// Every team is seen by `visitsPerTeam` different groups; a group never sees a team from the
// organization or country of one of its judges; a team and a group are in one visit per
// session at most; a group's visits follow each other where the teams allow it.

export interface VisitTeam {
  id: string
  organization?: string
  country?: string
}

export interface VisitGroup {
  id: string
  /** Organizations and countries of the group's judges. */
  organizations?: string[]
  countries?: string[]
}

export interface VisitOptions {
  /** Default 2 (8.3: teams are judged several times by different groups). */
  visitsPerTeam?: number
  seed?: number
}

export interface Visit {
  team: string
  group: string
  /** 0-based session. */
  session: number
  /** 1-based number of the team's visit, in session order. */
  visit: number
}

export type VisitPlan =
  | {
      ok: true
      visits: Visit[]
      sessions: number
      visitsPerTeam: number
      /** Visits per group. */
      load: Record<string, number>
      /** Sessions in which a group waits between two of its visits. */
      gaps: { group: string; session: number }[]
      issues: []
    }
  | { ok: false; issues: Issue[] }

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase()

/** A judge of the group shares the team's organization or country (7.9). */
export function visitConflict(team: VisitTeam, group: VisitGroup): boolean {
  const org = norm(team.organization)
  const country = norm(team.country)
  return (
    (org !== '' && (group.organizations ?? []).some((o) => norm(o) === org)) ||
    (country !== '' && (group.countries ?? []).some((c) => norm(c) === country))
  )
}

export function planVisits(
  teams: readonly VisitTeam[],
  groups: readonly VisitGroup[],
  options: VisitOptions = {},
): VisitPlan {
  const perTeam = options.visitsPerTeam ?? 2
  const seed = options.seed ?? 1
  if (!Number.isInteger(perTeam) || perTeam < 1) {
    return fail('visitsPerTeam', 'invalid_visits', 'Visits per team must be a whole number ≥ 1.')
  }
  if (groups.length < perTeam) {
    return fail(
      'visitsPerTeam',
      'not_enough_groups',
      `${perTeam} visits per team need at least ${perTeam} judging groups.`,
    )
  }

  // 1. Which groups see which team: the most constrained teams first, each to the least busy
  //    groups it may see. The seed breaks ties.
  const groupOrder = shuffle(
    groups.map((g) => g.id),
    seed,
  )
  const rank = new Map(groupOrder.map((id, i) => [id, i]))
  const load = new Map(groups.map((g) => [g.id, 0]))
  const allowed = new Map(
    teams.map((t) => [t.id, groups.filter((g) => !visitConflict(t, g)).map((g) => g.id)]),
  )
  const teamOrder = shuffle(
    teams.map((t) => t.id),
    seed + 1,
  ).sort((a, b) => allowed.get(a)!.length - allowed.get(b)!.length)
  const assigned = new Map<string, string[]>()
  for (const team of teamOrder) {
    const options = allowed.get(team)!
    if (options.length < perTeam) {
      return fail(
        `teams.${team}`,
        'not_enough_groups',
        `Only ${options.length} judging group(s) may see team ${team} (organization or country).`,
      )
    }
    const chosen = [...options]
      .sort((a, b) => load.get(a)! - load.get(b)! || rank.get(a)! - rank.get(b)!)
      .slice(0, perTeam)
    chosen.forEach((g) => load.set(g, load.get(g)! + 1))
    assigned.set(team, chosen)
  }

  // 2. Sessions: in every session each group takes one of its waiting teams that is free, the
  //    team with the most visits left first (it is the bottleneck).
  const waiting = new Map(groupOrder.map((g) => [g, [] as string[]]))
  for (const team of teamOrder) for (const g of assigned.get(team)!) waiting.get(g)!.push(team)
  const left = new Map(teamOrder.map((t) => [t, perTeam]))
  const raw: Omit<Visit, 'visit'>[] = []
  let remaining = teams.length * perTeam
  for (let session = 0; remaining > 0; session++) {
    const busy = new Set<string>()
    const byWork = [...groupOrder].sort(
      (a, b) => waiting.get(b)!.length - waiting.get(a)!.length || rank.get(a)! - rank.get(b)!,
    )
    for (const group of byWork) {
      const queue = waiting.get(group)!
      let best = -1
      queue.forEach((team, i) => {
        if (busy.has(team)) return
        if (best === -1 || left.get(team)! > left.get(queue[best]!)!) best = i
      })
      if (best === -1) continue
      const team = queue.splice(best, 1)[0]!
      busy.add(team)
      left.set(team, left.get(team)! - 1)
      raw.push({ team, group, session })
      remaining--
    }
  }

  const count = new Map<string, number>()
  const visits = raw
    .sort((a, b) => a.session - b.session || rank.get(a.group)! - rank.get(b.group)!)
    .map((v) => {
      const visit = (count.get(v.team) ?? 0) + 1
      count.set(v.team, visit)
      return { ...v, visit }
    })
  const sessions = visits.length ? visits[visits.length - 1]!.session + 1 : 0
  const gaps: { group: string; session: number }[] = []
  for (const group of groupOrder) {
    const own = new Set(visits.filter((v) => v.group === group).map((v) => v.session))
    const last = Math.max(-1, ...own)
    for (let s = 0; s < last; s++) if (!own.has(s)) gaps.push({ group, session: s })
  }
  return {
    ok: true,
    visits,
    sessions,
    visitsPerTeam: perTeam,
    load: Object.fromEntries(load),
    gaps,
    issues: [],
  }
}

function fail(path: string, code: string, message: string): VisitPlan {
  return { ok: false, issues: [{ path, code, message }] }
}
