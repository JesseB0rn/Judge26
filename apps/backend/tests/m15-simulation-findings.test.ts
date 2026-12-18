import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ClientResponseError, type RecordModel } from 'pocketbase'
import { startPocketBase, type TestServer } from './support/pocketbase'
import { expectDenied, expectFieldError, Fixtures, type TestUser } from './support/fixtures'

// M15: findings of the simulated competition day
// (docs/specifications/M15-simulation-findings.md, ROADMAP.md §7).

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(ClientResponseError)
  const e = error as ClientResponseError
  expect(e.status, JSON.stringify(e.response)).toBe(status)
  const data = e.response.data as Record<string, { code: string }>
  expect(Object.values(data).map((d) => d.code)).toContain(code)
  return e
}

const template = (name: string) =>
  readFileSync(join(__dirname, `../../../templates/${name}.json`), 'utf8')
const FUTURE_INNOVATORS = template('wro-2026-future-innovators')
const ROBOSPORTS = template('wro-2026-robosports')

const balls = (ao: number, ap: number, bo: number, bp: number) => ({
  balls: { a: { orange: ao, purple: ap }, b: { orange: bo, purple: bp } },
})
const A_WINS = balls(0, 1, 5, 0)
const B_WINS = balls(5, 0, 0, 1)
const TIE = balls(2, 0, 2, 0)
const won = (side: 'a' | 'b') => ({
  checks: { a: true, b: true },
  matches: [side === 'a' ? A_WINS : B_WINS, TIE, TIE],
})

interface Game {
  team: { id: string }
  opponent: { id: string } | null
  table: { id: string }
}

describe('M15 findings of the simulated day', () => {
  let server: TestServer
  let fx: Fixtures
  let admin: TestUser

  beforeAll(async () => {
    server = await startPocketBase()
    fx = await Fixtures.create(server)
    admin = await fx.admin()
  })
  afterAll(() => server?.dispose())

  async function storeTemplate(content: string) {
    return admin.pb.send<RecordModel>('/api/event-templates', {
      method: 'POST',
      body: { content },
    })
  }
  async function fromTemplate(content: string) {
    const stored = await storeTemplate(content)
    const event = await admin.pb.send<RecordModel>(`/api/event-templates/${stored.id}/events`, {
      method: 'POST',
      body: { name: 'Day', first_day: '2027-05-01' },
    })
    await fx.su.collection('events').update(event.id, { status: 'published' })
    return event
  }
  const list = (collection: string, filter: string, sort = '') =>
    fx.su.collection(collection).getFullList({ filter, ...(sort ? { sort } : {}) })
  const category = async (event: string, code: string) =>
    (await list('categories', `event="${event}" && code="${code}"`))[0]!
  const roundOf = async (category: string, key: string) =>
    (await list('rounds', `category="${category}" && key="${key}"`))[0]!
  const pairing = (round: string, body: Record<string, unknown> = {}, method = 'POST') =>
    admin.pb.send<{ games: Game[]; removed: number }>(`/api/rounds/${round}/pairing`, {
      method,
      ...(method === 'POST' ? { body } : {}),
    })
  const elementary = (i: number) => ({
    status: 'approved',
    members: [
      { first_name: 'Ada', last_name: `Team ${i}`, birth_year: 2017 },
      { first_name: 'Ben', last_name: `Team ${i}`, birth_year: 2016 },
    ],
  })
  async function addTeams(event: string, category: string, names: string[]) {
    const teams: RecordModel[] = []
    for (const [i, name] of names.entries()) {
      teams.push(await fx.team(event, category, { name, ...elementary(i) }))
    }
    return teams
  }
  async function score(game: string, values: unknown) {
    const body = {
      values,
      team_confirmation: 'confirmed',
      opponent_confirmation: 'confirmed',
    }
    await admin.pb.send(`/api/games/${game}/sheet/submit`, { method: 'POST', body })
    await admin.pb.send(`/api/games/${game}/sheet/approve`, { method: 'POST', body: {} })
  }

  describe('M15-01 two judges on one sheet', () => {
    interface Draft {
      sheet: { client_saved_at: number; points: number }
      stale: boolean
    }
    async function game() {
      const { event, category } = await fx.scheduledTeam()
      const round = (await list('rounds', `category="${category.id}"`))[0]!
      const g = (await list('games', `round="${round.id}"`))[0]!
      const table = g.table || (await list('tables', `event="${event.id}"`))[0]?.id
      const judge = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
      const other = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
      if (table) await fx.su.collection('tables').update(table, { judges: [judge.id, other.id] })
      else await fx.su.collection('games').update(g.id, { judges: [judge.id, other.id] })
      await fx.su.collection('rounds').update(round.id, { check_mode: 'off' })
      return { id: g.id, judge, other }
    }
    const save = (user: TestUser, id: string, points: number, at: number, known: number[]) =>
      user.pb.send<Draft>(`/api/games/${id}/sheet`, {
        method: 'PUT',
        body: { outcome: 'completed', points, client_saved_at: at, known_versions: known },
      })

    it('a change based on an outdated version is not saved over the newer one', async () => {
      const { id, judge, other } = await game()
      expect((await save(judge, id, 30, 1000, [0])).stale).toBe(false)
      // The other device opened the sheet before: it knows no version yet.
      const refused = await save(other, id, 4, 2000, [0])
      expect(refused).toMatchObject({ stale: true, sheet: { points: 30, client_saved_at: 1000 } })
      // After combining, it knows the stored version. Its clock may be behind.
      expect((await save(other, id, 34, 900, [0, 1000])).stale).toBe(false)
      expect((await save(judge, id, 30, 3000, [0, 1000])).stale).toBe(true)
    })

    it('two devices starting the sheet at the same moment do not overwrite each other', async () => {
      const { id, judge, other } = await game()
      const answers = await Promise.all([
        save(judge, id, 30, 1000, [0]),
        save(other, id, 4, 1000, [0]),
      ])
      expect(answers.map((a) => a.stale).sort()).toEqual([false, true])
      expect(answers[0]!.sheet.points).toBe(answers[1]!.sheet.points)
    })

    it('a resent draft whose answer was lost is saved', async () => {
      const { id, judge } = await game()
      await save(judge, id, 10, 1000, [0])
      expect((await save(judge, id, 12, 1500, [0, 1000])).stale).toBe(false)
    })

    it('a submission based on an outdated version is refused', async () => {
      const { id, judge, other } = await game()
      await save(judge, id, 30, 1000, [0])
      const submit = (known: number[]) =>
        other.pb.send(`/api/games/${id}/sheet/submit`, {
          method: 'POST',
          body: {
            outcome: 'completed',
            points: 4,
            client_saved_at: 2000,
            known_versions: known,
            team_confirmation: 'confirmed',
          },
        })
      await expectError(submit([0]), 409, 'sheet_changed')
      await submit([0, 1000])
    })
  })

  it('M15-02, M15-08: the final decides the placing; a tie at the cut-off is reported', async () => {
    const event = await fromTemplate(ROBOSPORTS)
    const rs = await category(event.id, 'RS')
    await fx.su.collection('categories').update(rs.id, { min_age: 0, max_age: 0 })
    await addTeams(event.id, rs.id, ['A', 'B', 'C', 'D', 'E'])
    const rr = await roundOf(rs.id, 'RR')
    const sf = await roundOf(rs.id, 'SF')
    const final = await roundOf(rs.id, 'F')
    await pairing(rr.id, { seed: 1 })
    const games = await list('games', `round="${rr.id}"`)
    const names = new Map((await list('teams', `category="${rs.id}"`)).map((x) => [x.id, x.name]))
    for (const g of games) {
      // A beats everyone, B all but A, C the others; D and E are equal.
      const [a, b] = [names.get(g.team)!, names.get(g.opponent)!]
      const tie = [a, b].every((n) => n === 'D' || n === 'E')
      await score(
        g.id,
        tie ? { checks: { a: true, b: true }, matches: [TIE, TIE, TIE] } : won(a < b ? 'a' : 'b'),
      )
    }
    const standings = () =>
      admin.pb.send<{
        result: {
          entries: { name: string; rank: number }[]
          placing?: { name: string; rank: number; provisional: boolean }[]
        }
      }>(`/api/categories/${rs.id}/standings`, {})
    const before = await standings()
    expect(before.result.placing).toBeUndefined()
    expect(before.result.entries.map((e) => e.rank)).toEqual([1, 2, 3, 4, 4])

    const error = await expectError(
      pairing(sf.id, { kind: 'knockout', size: 4 }),
      400,
      'cutoff_tie',
    )
    expect(error.response.message).toContain('D, E share place 4')
    await pairing(sf.id, { kind: 'knockout', size: 4, accept_tie: true })

    const play = async (round: string, winner: (a: string, b: string) => 'a' | 'b') => {
      for (const g of await list('games', `round="${round}"`)) {
        await score(g.id, won(winner(names.get(g.team)!, names.get(g.opponent)!)))
      }
    }
    await play(sf.id, (a, b) => (a < b ? 'a' : 'b'))
    await pairing(final.id, { kind: 'knockout', from_round: sf.id })
    await play(final.id, (a) => (a === 'B' ? 'a' : 'b'))

    const { result } = await standings()
    expect(result.entries[0]!.name).toBe('A')
    expect(result.placing!.slice(0, 3).map((p) => [p.rank, p.name, p.provisional])).toEqual([
      [1, 'B', false],
      [2, 'A', false],
      [3, 'C', false],
    ])
    // M15-05: the snapshot has it too.
    const snapshot = await admin.pb.send<RecordModel>(
      `/api/categories/${rs.id}/ranking/snapshots`,
      { method: 'POST', body: { title: 'Official' } },
    )
    expect(snapshot.result.placing[0].name).toBe('B')
    expect(snapshot.inputs.knockout).toHaveLength(3)
  })

  it('M15-04: games are not placed at tables of another format', async () => {
    const event = await fromTemplate(FUTURE_INNOVATORS)
    // Tables of the template belong to its categories.
    const groups = await list('tables', `event="${event.id}"`)
    expect(groups.every((g) => g.categories.length === 3)).toBe(true)

    // Tables for every category, as events created before have them.
    for (const g of groups) await fx.su.collection('tables').update(g.id, { categories: [] })
    const fie = await category(event.id, 'FIE')
    await addTeams(event.id, fie.id, ['A', 'B', 'C', 'D'])
    await pairing((await roundOf(fie.id, 'V')).id, { seed: 1 })

    const runs = await fx.category(event.id, {
      name: 'RoboMission',
      code: 'RM',
      min_age: 0,
      max_age: 0,
    })
    await fx.su
      .collection('rounds')
      .create({ category: runs.id, key: 'R1', name: 'R1', position: 1 })
    await addTeams(event.id, runs.id, ['X', 'Y', 'Z'])
    const schedule = (dry = false) =>
      admin.pb.send<{ status: string; unplaced?: { reasons: string[] }[] }>(
        `/api/events/${event.id}/schedule/generate`,
        { method: 'POST', body: { dry_run: dry, category: runs.id } },
      )
    const refused = await schedule(true).catch((e: ClientResponseError) => e.response)
    expect(refused).toMatchObject({
      status: 'infeasible',
      unplaced: [{}, {}, {}].map(() => ({ reasons: ['no_compatible_table'] })),
    })
    const missing = async () =>
      (
        await admin.pb.send<{ steps: { key: string; missing?: string[] }[] }>(
          `/api/events/${event.id}/setup`,
          {},
        )
      ).steps.find((s) => s.key === 'tables')!.missing
    // M15-15: the judged categories can use the tables for every category.
    expect(await missing()).toEqual(['RM'])

    const own = await fx.su
      .collection('tables')
      .create({ event: event.id, name: 'Table 1', active: true, categories: [runs.id] })
    expect((await schedule()).status).toBe('complete')
    expect((await list('games', `round.category="${runs.id}"`)).map((g) => g.table)).toEqual([
      own.id,
      own.id,
      own.id,
    ])
    expect(await missing()).toEqual([])
  })

  it('M15-03, M15-09, M15-10: complete sheets, no visits in the deliberation, neutral marks', async () => {
    const event = await fromTemplate(FUTURE_INNOVATORS)
    const fie = await category(event.id, 'FIE')
    const visits = await roundOf(fie.id, 'V')
    const deliberation = await roundOf(fie.id, 'D')
    const teams = await addTeams(event.id, fie.id, ['A', 'B', 'C', 'D'])
    await expectError(pairing(deliberation.id), 400, 'deliberation_round')

    // Generated games can be removed until one is scored.
    expect((await pairing(visits.id, { seed: 1, visits_per_team: 1 })).games).toHaveLength(4)
    expect((await pairing(visits.id, {}, 'DELETE')).removed).toBe(4)
    expect(await list('games', `round="${visits.id}"`)).toHaveLength(0)
    expect((await roundOf(fie.id, 'V')).pairing).toBeNull()
    await pairing(visits.id, { seed: 1, visits_per_team: 1 })

    const sheet = JSON.parse(FUTURE_INNOVATORS).categories[0].game_rules[0].ruleset.definition
    const ids = sheet.root.children.flatMap((s: { children: { id: string }[] }) =>
      s.children.map((c) => c.id),
    ) as string[]
    const graded = (g: number) => Object.fromEntries(ids.map((id) => [id, g]))
    const games = await list('games', `round="${visits.id}"`)
    const submit = admin.pb.send(`/api/games/${games[0]!.id}/sheet/submit`, {
      method: 'POST',
      body: { values: { idea: 10, research: 8, booth: 9 } },
    })
    await expectFieldError(submit, 'values')
    for (const g of games) {
      await score(
        g.id,
        graded({ A: 9, B: 8, C: 7, D: 6 }[teams.find((x) => x.id === g.team)!.name as string]!),
      )
    }
    await expectError(pairing(visits.id, {}, 'DELETE'), 400, 'games_scored')

    await admin.pb.collection('corrections').create({
      category: fie.id,
      round: deliberation.id,
      team: teams[1]!.id,
      points: 2,
      reason: 'Agreed',
    })
    const snapshot = await admin.pb.send<RecordModel>(
      `/api/categories/${fie.id}/ranking/snapshots`,
      { method: 'POST', body: { title: 'Official' } },
    )
    const entries = snapshot.result.entries as { name: string; provisional: boolean }[]
    expect(entries.map((e) => [e.name, e.provisional])).toEqual([
      ['A', false],
      ['B', false],
      ['C', false],
      ['D', false],
    ])
    await fx.su.collection('categories').update(fie.id, { published_snapshot: snapshot.id })
    const shown = await server
      .client()
      .send<{ official: { result: { keys: unknown[]; entries: Record<string, unknown>[] } } }>(
        `/api/public/categories/${fie.id}/ranking`,
        {},
      )
    expect(shown.official.result.keys).toHaveLength(1)
    expect(shown.official.result.entries[1]).toMatchObject({
      name: 'B',
      values: [162],
      results: {},
    })

    // M15-20: gold for the best of few teams.
    const print = await admin.pb.send(`/api/events/${event.id}/print`, {})
    expect(JSON.stringify(print)).toContain('"certificate":"gold"')
  })

  it('M15-11: a copied category keeps its awards and round settings', async () => {
    const event = await fromTemplate(FUTURE_INNOVATORS)
    const source = await category(event.id, 'FIJ')
    const copy = await admin.pb.send<RecordModel>(`/api/categories/${source.id}/copy`, {
      method: 'POST',
      body: { event: event.id, code: 'FIJ2' },
    })
    expect(copy.awards).toEqual(source.awards)
    expect(source.awards.length).toBeGreaterThan(0)
    const modes = async (id: string) =>
      (await list('rounds', `category="${id}"`, 'position')).map((r) => r.check_mode)
    expect(await modes(copy.id)).toEqual(await modes(source.id))
  })

  it('M15-14: the checklist names categories without a ranking', async () => {
    const event = await fx.event()
    const runs = await fx.category(event.id, { name: 'RoboMission', code: 'RM' })
    await fx.su
      .collection('rounds')
      .create({ category: runs.id, key: 'R1', name: 'R1', position: 1 })
    const { steps } = await admin.pb.send<{
      steps: { key: string; done: boolean; missing_ranking?: string[] }[]
    }>(`/api/events/${event.id}/setup`, {})
    expect(steps.find((s) => s.key === 'rounds')).toMatchObject({
      // A warning: the other steps do not wait for it.
      done: true,
      missing_ranking: ['RM'],
    })
  })

  it('M15-16: managers add the categories of a template to an event', async () => {
    const stored = await storeTemplate(FUTURE_INNOVATORS)
    const event = await fromTemplate(ROBOSPORTS)
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    const judge = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
    const path = `/api/events/${event.id}/template-categories`
    const add = (user: TestUser, body: Record<string, unknown>) =>
      user.pb.send<{ categories: string[] }>(path, { method: 'POST', body })

    const offered = await manager.pb.send<{ id: string; categories: { code: string }[] }[]>(
      path,
      {},
    )
    expect(offered.find((x) => x.id === stored.id)!.categories.map((c) => c.code)).toEqual([
      'FIE',
      'FIJ',
      'FIS',
    ])
    await expectDenied(judge.pb.send(path, {}))
    await expectDenied(add(judge, { template: stored.id }))

    expect(await add(manager, { template: stored.id, categories: ['FIE', 'FIS'] })).toEqual({
      categories: ['FIE', 'FIS'],
    })
    const codes = (await list('categories', `event="${event.id}"`, 'code')).map((c) => c.code)
    expect(codes).toEqual(['FIE', 'FIS', 'RS'])
    const fie = await category(event.id, 'FIE')
    const fis = await category(event.id, 'FIS')
    expect(fie.awards.length).toBeGreaterThan(0)
    expect(await list('rounds', `category="${fie.id}"`)).toHaveLength(2)
    expect(await list('rulesets', `category="${fie.id}" && status="published"`)).toHaveLength(1)
    const groups = await list('tables', `event="${event.id}" && name~"Judging group"`)
    expect(groups).toHaveLength(4)
    for (const g of groups) expect([...g.categories].sort()).toEqual([fie.id, fis.id].sort())

    await expectError(
      add(manager, { template: stored.id, categories: ['FIE', 'FIJ'] }),
      400,
      'code_in_use',
    )
    expect(await list('categories', `event="${event.id}" && code="FIJ"`)).toHaveLength(0)
  })

  it('M15-16: only admins delete a draft event', async () => {
    const event = await fx.event({ status: 'draft' })
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    await fx.category(event.id)
    await expectDenied(manager.pb.collection('events').delete(event.id))
    expect(await admin.pb.collection('events').delete(event.id)).toBe(true)
  })
})
