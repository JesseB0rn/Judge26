import { describe, expect, it } from 'vitest'
import { planVisits, visitConflict, type VisitGroup, type VisitTeam } from '../src'

// M13-07: visits of judging groups to the teams' booths.
const teams = (n: number, extra: (i: number) => Partial<VisitTeam> = () => ({})): VisitTeam[] =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, ...extra(i) }))
const groups = (n: number, extra: (i: number) => Partial<VisitGroup> = () => ({})): VisitGroup[] =>
  Array.from({ length: n }, (_, i) => ({ id: `g${i + 1}`, ...extra(i) }))

function check(plan: ReturnType<typeof planVisits>, teamList: VisitTeam[], perTeam: number) {
  if (!plan.ok) throw new Error(plan.issues[0]!.message)
  for (const team of teamList) {
    const own = plan.visits.filter((v) => v.team === team.id)
    expect(own).toHaveLength(perTeam)
    expect(new Set(own.map((v) => v.group)).size).toBe(perTeam)
    expect(new Set(own.map((v) => v.session)).size).toBe(perTeam)
    expect(own.map((v) => v.visit)).toEqual(Array.from({ length: perTeam }, (_, i) => i + 1))
  }
  const slots = plan.visits.map((v) => `${v.group}@${v.session}`)
  expect(new Set(slots).size).toBe(slots.length)
  return plan
}

describe('planVisits (M13-07)', () => {
  it('M13-T06: 12 teams, 4 groups, 2 visits each: every team twice, by two groups, no clash', () => {
    const list = teams(12)
    const plan = check(planVisits(list, groups(4), { seed: 7 }), list, 2)
    expect(Object.values(plan.load)).toEqual([6, 6, 6, 6])
    expect(plan.sessions).toBe(6)
    expect(plan.gaps).toEqual([])
  })

  it('M13-T07: a group never visits a team of its judges’ country or organization', () => {
    const list = teams(10, (i) => ({
      country: i < 5 ? 'CH' : 'DE',
      organization: `School ${i % 3}`,
    }))
    const groupList = groups(4, (i) =>
      i === 0 ? { countries: ['ch'] } : i === 1 ? { organizations: ['School 1'] } : {},
    )
    const plan = check(planVisits(list, groupList, { seed: 3 }), list, 2)
    for (const v of plan.visits) {
      const team = list.find((t) => t.id === v.team)!
      const group = groupList.find((g) => g.id === v.group)!
      expect(visitConflict(team, group)).toBe(false)
    }
  })

  it('is repeatable for a seed and varies across seeds', () => {
    const list = teams(9)
    const a = planVisits(list, groups(3), { seed: 1, visitsPerTeam: 3 })
    expect(planVisits(list, groups(3), { seed: 1, visitsPerTeam: 3 })).toEqual(a)
    check(a, list, 3)
    const seeds = new Set(
      [1, 2, 3, 4, 5].map((seed) => JSON.stringify(planVisits(list, groups(3), { seed }))),
    )
    expect(seeds.size).toBeGreaterThan(1)
  })

  it('handles uneven loads and a single visit', () => {
    for (const n of [1, 5, 7, 13]) {
      const list = teams(n)
      check(planVisits(list, groups(3), { seed: n }), list, 2)
      check(planVisits(list, groups(2), { seed: n, visitsPerTeam: 1 }), list, 1)
    }
  })

  it('refuses impossible plans', () => {
    expect(planVisits(teams(4), groups(1))).toMatchObject({
      ok: false,
      issues: [{ code: 'not_enough_groups', path: 'visitsPerTeam' }],
    })
    expect(planVisits(teams(4), groups(3), { visitsPerTeam: 0 })).toMatchObject({
      ok: false,
      issues: [{ code: 'invalid_visits' }],
    })
    const blocked = planVisits(
      [{ id: 'x', country: 'IT' }],
      groups(2, () => ({ countries: ['IT'] })),
    )
    expect(blocked).toMatchObject({
      ok: false,
      issues: [{ code: 'not_enough_groups', path: 'teams.x' }],
    })
  })

  it('reports a group waiting between visits', () => {
    // g1 must see both teams, g2 and g3 one each: in session 0 g1 and another group compete.
    const plan = planVisits(teams(2), groups(3), { seed: 1, visitsPerTeam: 2 })
    if (!plan.ok) throw new Error('plan failed')
    for (const gap of plan.gaps) {
      expect(plan.visits.some((v) => v.group === gap.group && v.session === gap.session)).toBe(
        false,
      )
    }
    expect(planVisits([], groups(2)).ok && planVisits([], groups(2))).toMatchObject({ sessions: 0 })
  })
})
