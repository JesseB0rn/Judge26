import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ClientResponseError, type RecordModel } from 'pocketbase'
import { startPocketBase, type TestServer } from './support/pocketbase'
import { Fixtures, type TestUser } from './support/fixtures'

// M13: Future Innovators judging (docs/specifications/M13-future-innovators.md, ROADMAP.md §5).

async function expectError(promise: Promise<unknown>, status: number, code?: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ClientResponseError)
  const e = error as ClientResponseError
  expect(e.status).toBe(status)
  if (code) {
    const data = e.response.data as Record<string, { code: string }>
    expect(Object.values(data).map((d) => d.code)).toContain(code)
  }
  return e
}

const TEMPLATE = readFileSync(
  join(__dirname, '../../../templates/wro-2026-future-innovators.json'),
  'utf8',
)

interface Criterion {
  id: string
  type: string
  children?: Criterion[]
}
/** Every grade criterion of the Elementary sheet. */
const GRADES = (() => {
  const template = JSON.parse(TEMPLATE)
  const ids: string[] = []
  const walk = (n: Criterion) =>
    n.type === 'grade' ? ids.push(n.id) : (n.children ?? []).forEach(walk)
  walk(template.categories[0].game_rules[0].ruleset.definition.root)
  return ids
})()
/** All criteria graded g: g ÷ 10 × 200 points. */
const graded = (g: number) => Object.fromEntries(GRADES.map((id) => [id, g]))

interface Visit {
  team: { id: string }
  table: { id: string }
  sequence: number
  attempt: number
}

interface Ctx {
  event: RecordModel
  category: RecordModel
  visitsRound: RecordModel
  deliberationRound: RecordModel
  admin: TestUser
  headJudge: TestUser
  judges: TestUser[]
  groups: RecordModel[]
  teams: RecordModel[]
}

describe('M13 Future Innovators', () => {
  let server: TestServer
  let fx: Fixtures

  beforeAll(async () => {
    server = await startPocketBase()
    fx = await Fixtures.create(server)
  })
  afterAll(() => server?.dispose())

  /** An event from the template: Elementary category, `groupCount` groups of one judge each. */
  async function setup(
    teamCount = 4,
    groupCount = 2,
    teamData: (i: number) => Record<string, unknown> = () => ({}),
  ): Promise<Ctx> {
    const admin = await fx.admin()
    const stored = await admin.pb.send<RecordModel>('/api/event-templates', {
      method: 'POST',
      body: { content: TEMPLATE, name: 'WRO 2026 Future Innovators' },
    })
    const created = await admin.pb.send<RecordModel>(`/api/event-templates/${stored.id}/events`, {
      method: 'POST',
      body: { name: 'Future Innovators Day', first_day: '2027-05-01' },
    })
    const event = await fx.su.collection('events').update(created.id, { status: 'published' })
    const category = (
      await fx.su
        .collection('categories')
        .getFullList({ filter: `event="${event.id}" && code="FIE"` })
    )[0]!
    const rounds = await fx.su
      .collection('rounds')
      .getFullList({ filter: `category="${category.id}"`, sort: 'position' })
    const headJudge = await fx.user({ roles: [{ role: 'head_judge', event: event.id }] })
    const judges: TestUser[] = []
    const groups = (
      await fx.su
        .collection('tables')
        .getFullList({ filter: `event="${event.id}"`, sort: 'position' })
    ).slice(0, groupCount)
    for (const group of groups) {
      const judge = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
      judges.push(judge)
      await fx.su.collection('tables').update(group.id, { judges: [judge.id] })
    }
    const all = await fx.su.collection('tables').getFullList({ filter: `event="${event.id}"` })
    for (const extra of all.filter((t) => !groups.some((g) => g.id === t.id))) {
      await fx.su.collection('tables').update(extra.id, { active: false })
    }
    const teams: RecordModel[] = []
    for (let i = 0; i < teamCount; i++) {
      teams.push(
        await fx.team(event.id, category.id, {
          name: `Team ${'ABCDEFGHIJKL'[i]}`,
          status: 'approved',
          // Elementary: 8 – 12 years old in the event's season (2027).
          members: [
            { first_name: 'Ada', last_name: `Team ${i}`, birth_year: 2017 },
            { first_name: 'Ben', last_name: `Team ${i}`, birth_year: 2016 },
          ],
          ...teamData(i),
        }),
      )
    }
    return {
      event,
      category,
      visitsRound: rounds[0]!,
      deliberationRound: rounds[1]!,
      admin,
      headJudge,
      judges,
      groups,
      teams,
    }
  }

  const generate = (ctx: Ctx, body: Record<string, unknown> = {}) =>
    ctx.admin.pb.send<{ games: Visit[]; slots: number; kind: string; visits_per_team: number }>(
      `/api/rounds/${ctx.visitsRound.id}/pairing`,
      { method: 'POST', body },
    )

  async function visitsOf(ctx: Ctx) {
    return fx.su
      .collection('games')
      .getFullList({ filter: `round="${ctx.visitsRound.id}"`, sort: 'sequence,attempt' })
  }

  /** The group's judge grades the visit, the head judge approves it. */
  async function grade(ctx: Ctx, game: RecordModel, g: number, comment = '') {
    const judge = ctx.judges[ctx.groups.findIndex((t) => t.id === game.table)]!
    await judge.pb.send(`/api/games/${game.id}/sheet/submit`, {
      method: 'POST',
      body: { values: graded(g), comment },
    })
    await ctx.headJudge.pb.send(`/api/games/${game.id}/sheet/approve`, { method: 'POST', body: {} })
  }

  const deliberation = (ctx: Ctx, user: TestUser = ctx.headJudge) =>
    user.pb.send<{
      teams: {
        id: string
        planned: number
        scored: number
        average: number | null
        correction_total: number
        provisional: boolean
        visits: {
          points: number | null
          conflict: string[]
          sheet: { comment: string; values: object } | null
        }[]
      }[]
      ranking: { entries: { team: string; rank: number; values: (number | null)[] }[] } | null
      rulesets: Record<string, unknown>
      category: { certificates: { gold: number; silver: number } }
    }>(`/api/categories/${ctx.category.id}/deliberation`, {})

  const correct = (ctx: Ctx, team: string, points: number, reason: string) =>
    ctx.headJudge.pb.collection('corrections').create({
      category: ctx.category.id,
      round: ctx.deliberationRound.id,
      team,
      points,
      reason,
    })

  it('migration: judge organization and country, sheet comment, document kind, corrections', async () => {
    const fields = async (name: string) =>
      (await fx.su.collections.getOne(name)).fields.map((f) => f.name)
    expect(await fields('users')).toEqual(expect.arrayContaining(['organization', 'country']))
    expect(await fields('score_sheets')).toContain('comment')
    expect(await fields('team_documents')).toContain('kind')
    expect(await fields('categories')).toContain('documents_due')
    expect(await fields('corrections')).toEqual(
      expect.arrayContaining(['category', 'round', 'team', 'points', 'reason', 'created_by']),
    )
    const file = (await fx.su.collections.getOne('team_documents')).fields.find(
      (f) => f.name === 'file',
    ) as unknown as { maxSize: number; mimeTypes: string[] }
    expect(file.maxSize).toBe(100 * 1024 * 1024)
    expect(file.mimeTypes).toContain('video/mp4')
  })

  it('M13-03: the template creates three judged age groups with their 200-point sheets', async () => {
    const ctx = await setup(1, 1)
    const categories = await fx.su
      .collection('categories')
      .getFullList({ filter: `event="${ctx.event.id}"`, sort: 'code' })
    expect(categories.map((c) => [c.code, c.format])).toEqual([
      ['FIE', 'judged'],
      ['FIJ', 'judged'],
      ['FIS', 'judged'],
    ])
    expect(ctx.visitsRound.key).toBe('V')
    expect(ctx.deliberationRound.key).toBe('D')
  })

  it('M13-T06: 12 teams, 4 groups, 2 visits each: two different groups, no clash', async () => {
    const ctx = await setup(12, 4)
    const result = await generate(ctx, { seed: 5 })
    expect(result).toMatchObject({ kind: 'visits', visits_per_team: 2, slots: 6 })
    const games = await visitsOf(ctx)
    expect(games).toHaveLength(24)
    for (const team of ctx.teams) {
      const own = games.filter((g) => g.team === team.id)
      expect(own.map((g) => g.attempt).sort()).toEqual([1, 2])
      expect(new Set(own.map((g) => g.table)).size).toBe(2)
      expect(new Set(own.map((g) => g.sequence)).size).toBe(2)
    }
    const slots = games.map((g) => `${g.table}@${g.sequence}`)
    expect(new Set(slots).size).toBe(slots.length)
    // The run scheduler leaves the visits as they are.
    const round = await fx.su.collection('rounds').getOne(ctx.visitsRound.id)
    expect(round.pairing).toMatchObject({ kind: 'visits', seed: 5 })
  })

  it('M13-T07: a group whose judge shares a team’s country never visits that team', async () => {
    const ctx = await setup(6, 3, (i) => ({ country: i < 3 ? 'Switzerland' : 'Italy' }))
    await ctx.judges[0]!.pb.collection('users').update(ctx.judges[0]!.id, {
      country: 'switzerland',
    })
    await ctx.judges[1]!.pb.collection('users').update(ctx.judges[1]!.id, {
      organization: ctx.teams[4]!.organization || 'School X',
    })
    if (!ctx.teams[4]!.organization) {
      await fx.su.collection('teams').update(ctx.teams[4]!.id, { organization: 'School X' })
    }
    await generate(ctx, { seed: 1 })
    const games = await visitsOf(ctx)
    for (const g of games) {
      if (g.table === ctx.groups[0]!.id)
        expect(ctx.teams.slice(0, 3).map((t) => t.id)).not.toContain(g.team)
      if (g.table === ctx.groups[1]!.id) expect(g.team).not.toBe(ctx.teams[4]!.id)
    }
    // M13-08: a judge whose country changes after planning makes their visits conflicts.
    await ctx.judges[1]!.pb.collection('users').update(ctx.judges[1]!.id, {
      country: 'Switzerland',
    })
    const d = await deliberation(ctx)
    for (const team of ctx.teams.slice(0, 3)) {
      // Group 1 (Swiss judge) cannot have planned them, so groups 2 and 3 did: one now conflicts.
      const flagged = d.teams.find((t) => t.id === team.id)!.visits.filter((v) => v.conflict.length)
      expect(flagged).toHaveLength(1)
    }
    // The planner and board list the same conflicts (schedule issues).
    const { issues } = await ctx.admin.pb.send<{
      issues: { code: string; judges?: string[] }[]
    }>(`/api/events/${ctx.event.id}/schedule/validation`, {})
    const coi = issues.filter((i) => i.code === 'conflict_of_interest')
    expect(coi).toHaveLength(3)
    expect(coi[0]!.judges).toHaveLength(1)
    // With only one other group, two visits per team are impossible for the Swiss teams.
    await ctx.judges[1]!.pb.collection('users').update(ctx.judges[1]!.id, {
      country: 'Switzerland',
    })
    await expectError(generate(ctx, { seed: 1 }), 400, 'not_enough_groups')
  })

  it('M13-06: a visit has a comment for the deliberation and no team sign-off', async () => {
    const ctx = await setup(2, 2)
    await generate(ctx)
    const [game] = await visitsOf(ctx)
    await grade(ctx, game!, 5, 'Strong research, weak demo.')
    const sheet = await ctx.headJudge.pb.send<{ sheet: { comment: string; points: number } }>(
      `/api/games/${game!.id}/sheet`,
      {},
    )
    expect(sheet.sheet).toMatchObject({ comment: 'Strong research, weak demo.', points: 100 })
    // Sheets are not public: the comment never reaches the public ranking.
    const pub = await fetch(`${server.url}/api/public/categories/${ctx.category.id}/ranking`)
    expect(await pub.text()).not.toContain('weak demo')
  })

  it('M13-09: a booth check stays on the generated round and gates scoring until done', async () => {
    const ctx = await setup(2, 2)
    await fx.su.collection('rounds').update(ctx.visitsRound.id, { check_mode: 'asynchronous' })
    await generate(ctx)
    expect((await fx.su.collection('rounds').getOne(ctx.visitsRound.id)).check_mode).toBe(
      'asynchronous',
    )
    const [game] = await visitsOf(ctx)
    const judge = ctx.judges[ctx.groups.findIndex((t) => t.id === game!.table)]!
    await expectError(
      judge.pb.send(`/api/games/${game!.id}/sheet/submit`, {
        method: 'POST',
        body: { values: graded(5) },
      }),
      409,
    )
    await judge.pb.send(`/api/rounds/${ctx.visitsRound.id}/checks`, {
      method: 'PUT',
      body: { team: game!.team, checked: true, client_saved_at: Date.now() },
    })
    await grade(ctx, game!, 5)
    // The team's booth check counts for every judging group of the round.
    const other = (await visitsOf(ctx)).find((g) => g.team === game!.team && g.id !== game!.id)!
    await grade(ctx, other, 6)
  })

  it('M13-15: a mixed category grades each team on its own age group’s sheet', async () => {
    const ctx = await setup(2, 2)
    const senior = JSON.parse(TEMPLATE).categories[2].game_rules[0].ruleset.definition
    const rule = await ctx.admin.pb
      .collection('game_rules')
      .create({ category: ctx.category.id, key: 'senior', name: 'Senior sheet', position: 2 })
    await ctx.admin.pb.collection('rulesets').create({
      category: ctx.category.id,
      game_rule: rule.id,
      status: 'published',
      definition: senior,
    })
    const [a, b] = ctx.teams
    await ctx.admin.pb.collection('teams').update(b!.id, { game_rule: rule.id })
    // A sheet of another category is refused.
    const other = await fx.su
      .collection('game_rules')
      .getFirstListItem(`category.event="${ctx.event.id}" && category.code="FIJ"`)
    const refused = await expectError(
      ctx.admin.pb.collection('teams').update(a!.id, { game_rule: other.id }),
      400,
    )
    expect(Object.keys(refused.response.data)).toContain('game_rule')

    await generate(ctx)
    const games = await visitsOf(ctx)
    const sheetOf = async (team: string) => {
      const game = games.find((g) => g.team === team)!
      const judge = ctx.judges[ctx.groups.findIndex((t) => t.id === game.table)]!
      return judge.pb.send<{
        ruleset: { definition: { root: { children: { children: { id: string }[] }[] } } }
      }>(`/api/games/${game.id}/sheet`, {})
    }
    const ids = async (team: string) =>
      (await sheetOf(team)).ruleset.definition.root.children[0]!.children.map((c) => c.id)
    expect(await ids(a!.id)).toContain('usage')
    expect(await ids(b!.id)).toContain('next_steps')
    // The Senior sheet, all grades 10: still 200 points.
    const game = games.find((g) => g.team === b!.id)!
    const judge = ctx.judges[ctx.groups.findIndex((t) => t.id === game.table)]!
    const all: Record<string, number> = {}
    const walk = (n: Criterion) =>
      n.type === 'grade' ? (all[n.id] = 10) : (n.children ?? []).forEach(walk)
    walk(senior.root)
    const submitted = await judge.pb.send<{ sheet: { points: number } }>(
      `/api/games/${game.id}/sheet/submit`,
      { method: 'POST', body: { values: all } },
    )
    expect(submitted.sheet.points).toBe(200)
  })

  it('M13-16: judges nominate teams for special awards, head judges decide the winner', async () => {
    const ctx = await setup(2, 2)
    expect(ctx.category.awards).toEqual([
      { key: 'team_spirit', name: 'Team Spirit Award' },
      { key: 'team_award', name: 'Team Award' },
    ])
    await generate(ctx)
    const games = await visitsOf(ctx)
    const [a, b] = ctx.teams
    const judgeOf = (g: RecordModel) => ctx.judges[ctx.groups.findIndex((t) => t.id === g.table)]!

    // The sheet offers the category's awards; unknown awards are refused.
    const first = games.find((g) => g.team === a!.id)!
    const sheet = await judgeOf(first).pb.send<{ category: { awards: unknown[] } }>(
      `/api/games/${first.id}/sheet`,
      {},
    )
    expect(sheet.category.awards).toHaveLength(2)
    await expectError(
      judgeOf(first).pb.send(`/api/games/${first.id}/sheet/submit`, {
        method: 'POST',
        body: { values: graded(5), nominations: ['best_robot'] },
      }),
      400,
      'invalid_award',
    )
    // Both groups nominate team A for team spirit; one nominates B.
    for (const g of games) {
      const nominations = g.team === a!.id ? ['team_spirit', 'team_spirit'] : []
      if (g.team === b!.id && g.attempt === 1) nominations.push('team_spirit')
      await judgeOf(g).pb.send(`/api/games/${g.id}/sheet/submit`, {
        method: 'POST',
        body: { values: graded(5), nominations },
      })
    }
    const before = await ctx.headJudge.pb.send<{
      awards: { key: string; nominations: { team: string; count: number }[]; winner: unknown }[]
    }>(`/api/categories/${ctx.category.id}/deliberation`, {})
    expect(before.awards[0]!.nominations).toEqual([
      { team: a!.id, count: 2 },
      { team: b!.id, count: 1 },
    ])
    expect(before.awards[1]!.nominations).toEqual([])
    expect(before.awards[0]!.winner).toBeNull()

    // Judges cannot decide; head judges can, once per award; only teams of the category.
    await expectError(
      ctx.judges[0]!.pb.collection('award_decisions').create({
        category: ctx.category.id,
        award: 'team_spirit',
        team: a!.id,
      }),
      400,
    )
    const decided = await ctx.headJudge.pb
      .collection('award_decisions')
      .create({ category: ctx.category.id, award: 'team_spirit', team: a!.id })
    expect(decided.decided_by).toBe(ctx.headJudge.id)
    await expectError(
      ctx.headJudge.pb
        .collection('award_decisions')
        .create({ category: ctx.category.id, award: 'team_spirit', team: b!.id }),
      400,
    )
    await expectError(
      ctx.headJudge.pb
        .collection('award_decisions')
        .create({ category: ctx.category.id, award: 'best_robot', team: b!.id }),
      400,
      'invalid_award',
    )
    const after = await ctx.headJudge.pb.send<{
      awards: { winner: { team: string; decided_by: string } | null }[]
    }>(`/api/categories/${ctx.category.id}/deliberation`, {})
    expect(after.awards[0]!.winner).toMatchObject({ team: a!.id })

    // A malformed award list is refused; a runs category has none.
    await expectError(
      ctx.admin.pb
        .collection('categories')
        .update(ctx.category.id, { awards: [{ key: 'Bad Key', name: 'x' }] }),
      400,
      'invalid_awards',
    )
    const runs = await fx.category(ctx.event.id)
    await expectError(
      ctx.admin.pb.collection('categories').update(runs.id, { awards: [{ key: 'x', name: 'X' }] }),
      400,
      'not_judged',
    )
  })

  it('M13-T05: missing visits are left out of the average and make it provisional', async () => {
    const ctx = await setup(2, 3)
    await generate(ctx, { visits_per_team: 3 })
    const games = (await visitsOf(ctx)).filter((g) => g.team === ctx.teams[0]!.id)
    await grade(ctx, games[0]!, 7) // 140
    await grade(ctx, games[1]!, 8) // 160
    const d = await deliberation(ctx)
    const row = d.teams.find((t) => t.id === ctx.teams[0]!.id)!
    expect(row).toMatchObject({ planned: 3, scored: 2, average: 150, provisional: true })
    const entry = d.ranking!.entries.find((e) => e.team === ctx.teams[0]!.id)!
    expect(entry.values[0]).toBe(150)
  })

  it('M13-T08, M13-12: corrections need a reason and reduce a score by at most 50 %', async () => {
    const ctx = await setup(2, 2)
    await generate(ctx)
    const games = await visitsOf(ctx)
    for (const g of games) await grade(ctx, g, g.team === ctx.teams[0]!.id ? 6 : 8)
    const [a, b] = ctx.teams
    await expectError(correct(ctx, a!.id, 5, ''), 400)
    await expectError(correct(ctx, a!.id, -61, 'Coach built the robot'), 400, 'reduction_limit')
    await correct(ctx, a!.id, -60, 'Coach built the robot') // 50 % of 120
    await expectError(correct(ctx, a!.id, -1, 'More'), 400, 'reduction_limit')
    await correct(ctx, b!.id, 2.5, 'Deliberation: ahead of team C')
    // Judges cannot enter corrections.
    await expectError(
      ctx.judges[0]!.pb.collection('corrections').create({
        category: ctx.category.id,
        round: ctx.deliberationRound.id,
        team: b!.id,
        points: 1,
        reason: 'Not mine to give',
      }),
      400,
    )
    const d = await deliberation(ctx)
    const ranked = Object.fromEntries(d.ranking!.entries.map((e) => [e.team, e.values[0]]))
    expect(ranked[a!.id]).toBe(60)
    expect(ranked[b!.id]).toBe(162.5)
    expect(d.teams.find((t) => t.id === b!.id)!.correction_total).toBe(2.5)
    // Judges do not see the deliberation.
    await expectError(deliberation(ctx, ctx.judges[0]!), 403)
    // Audited.
    const log = await fx.su
      .collection('audit_log')
      .getFullList({ filter: `collection="corrections"` })
    expect(log.length).toBeGreaterThanOrEqual(2)
  })

  it('M13-T09: the public sees no scores of a judged category before publication', async () => {
    const ctx = await setup(2, 2)
    await generate(ctx)
    for (const g of await visitsOf(ctx)) await grade(ctx, g, 9)
    await fx.su.collection('categories').update(ctx.category.id, { public_live: true })
    const res = await fetch(`${server.url}/api/public/categories/${ctx.category.id}/ranking`)
    const body = (await res.json()) as {
      live: unknown
      official: unknown
      category: { format: string }
    }
    expect(body).toMatchObject({ live: null, official: null, category: { format: 'judged' } })
  })

  it('M13-14: certificates print from the published ranking, with the category’s thresholds', async () => {
    const ctx = await setup(4, 2)
    await generate(ctx, { seed: 2 })
    const games = await visitsOf(ctx)
    for (const [i, g] of games.entries()) await grade(ctx, g, 4 + (i % 5))
    // Thresholds: gold below silver, whole percentages.
    await expectError(
      ctx.admin.pb
        .collection('categories')
        .update(ctx.category.id, { settings: { certificates: { gold: 60, silver: 50 } } }),
      400,
      'invalid_certificates',
    )
    await ctx.admin.pb
      .collection('categories')
      .update(ctx.category.id, { settings: { certificates: { gold: 50, silver: 75 } } })
    expect((await deliberation(ctx)).category.certificates).toEqual({ gold: 50, silver: 75 })

    type Print = {
      categories: {
        id: string
        certificates: {
          thresholds: unknown
          teams: { team: string; rank: number; certificate: string }[]
        } | null
      }[]
    }
    const print = async () =>
      (await ctx.headJudge.pb.send<Print>(`/api/events/${ctx.event.id}/print`, {})).categories.find(
        (c) => c.id === ctx.category.id,
      )!.certificates
    expect(await print()).toBeNull()

    const snapshot = await ctx.admin.pb.send<RecordModel>(
      `/api/categories/${ctx.category.id}/ranking/snapshots`,
      { method: 'POST', body: { title: 'Official' } },
    )
    await ctx.admin.pb.collection('categories').update(ctx.category.id, {
      published_snapshot: snapshot.id,
      results_published_at: new Date().toISOString(),
    })
    const certificates = (await print())!
    expect(certificates.thresholds).toEqual({ gold: 50, silver: 75 })
    const byRank = [...certificates.teams].sort((a, b) => a.rank - b.rank)
    expect(byRank.map((x) => x.certificate)).toEqual(
      byRank.map((x) => (x.rank <= 2 ? 'gold' : x.rank <= 3 ? 'silver' : 'bronze')),
    )
    expect(certificates.teams).toHaveLength(4)
  })

  it('M13-T10: two groups visit four teams, the head judge corrects one: average + corrections', async () => {
    const ctx = await setup(4, 2)
    await generate(ctx, { seed: 2 })
    const games = await visitsOf(ctx)
    expect(games).toHaveLength(8)
    const grades: Record<string, number[]> = {}
    for (const [i, g] of games.entries()) {
      const value = 4 + (i % 5)
      ;(grades[g.team] ??= []).push(value * 20)
      await grade(ctx, g, value)
    }
    await correct(ctx, ctx.teams[3]!.id, 10, 'Deliberation: best demonstration of the day')
    const d = await deliberation(ctx)
    for (const team of ctx.teams) {
      const own = grades[team.id]!
      const average = own.reduce((s, p) => s + p, 0) / own.length
      const extra = team.id === ctx.teams[3]!.id ? 10 : 0
      const entry = d.ranking!.entries.find((e) => e.team === team.id)!
      expect(entry.values[0]).toBe(average + extra)
      expect(d.teams.find((t) => t.id === team.id)!.provisional).toBe(false)
    }
    expect(Object.keys(d.rulesets)).toHaveLength(1)
  })
})

describe('M13-10 report and video', () => {
  let server: TestServer
  let fx: Fixtures

  beforeAll(async () => {
    server = await startPocketBase()
    fx = await Fixtures.create(server)
  })
  afterAll(() => server?.dispose())

  const upload = (
    user: TestUser,
    team: string,
    kind: string,
    name: string,
    type: string,
    size: number,
  ) => {
    const data = new FormData()
    data.append('team', team)
    data.append('title', name)
    data.append('kind', kind)
    // PocketBase checks the type from the content: start with the format's signature.
    const bytes = new Uint8Array(size)
    const header =
      type === 'application/pdf'
        ? new TextEncoder().encode('%PDF-1.4\n')
        : new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
    bytes.set(header)
    data.append('file', new Blob([bytes], { type }), name)
    return user.pb.collection('team_documents').create(data)
  }

  it('a report is a PDF of at most 15 MB; a video is a video of at most 100 MB', async () => {
    const event = await fx.event()
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    const category = await fx.category(event.id, { format: 'judged' })
    const team = await fx.team(event.id, category.id, { status: 'approved' })
    const report = await upload(manager, team.id, 'report', 'report.pdf', 'application/pdf', 1000)
    expect(report.kind).toBe('report')
    await expectError(
      upload(manager, team.id, 'report', 'report.mp4', 'video/mp4', 1000),
      400,
      'invalid_kind',
    )
    await expectError(
      upload(manager, team.id, 'report', 'big.pdf', 'application/pdf', 16 * 1024 * 1024),
      400,
      'too_large',
    )
    const video = await upload(
      manager,
      team.id,
      'video',
      'pitch.mp4',
      'video/mp4',
      30 * 1024 * 1024,
    )
    expect(video.kind).toBe('video')
    await expectError(
      upload(manager, team.id, 'other', 'clip.pdf', 'application/pdf', 21 * 1024 * 1024),
      400,
      'too_large',
    )
    // The category's judges read the documents before the event.
    const judge = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
    const seen = await judge.pb
      .collection('team_documents')
      .getFullList({ filter: `team="${team.id}"` })
    expect(seen.map((d) => d.kind).sort()).toEqual(['report', 'video'])
  })
})
