import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ClientResponseError, RecordModel } from 'pocketbase'
import { startPocketBase, type TestServer } from './support/pocketbase'
import { expectFieldError, Fixtures, type TestUser } from './support/fixtures'

// M14: judges assigned to single matches (docs/specifications/M14-match-judges.md).

interface Ctx {
  event: RecordModel
  category: RecordModel
  round: RecordModel
  manager: TestUser
  alma: TestUser
  ben: TestUser
  tables: RecordModel[]
  games: RecordModel[]
}
interface Changed {
  games: { id: string; judges: string[]; updated: string }[]
}

describe('M14 judges per match', () => {
  let server: TestServer
  let fx: Fixtures
  beforeAll(async () => {
    server = await startPocketBase()
    fx = await Fixtures.create(server)
  })
  afterAll(() => server?.dispose())

  /** A head-to-head round robin of four teams on two tables without any judge. */
  async function setup(): Promise<Ctx> {
    const event = await fx.event()
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    const alma = await fx.user({ name: 'Alma', roles: [{ role: 'judge', event: event.id }] })
    const ben = await fx.user({ name: 'Ben', roles: [{ role: 'judge', event: event.id }] })
    const category = await fx.category(event.id, { format: 'head_to_head' })
    const round = await manager.pb.collection('rounds').create({
      category: category.id,
      key: 'RR',
      name: 'Round robin',
      position: 1,
      check_mode: 'off',
      scoring_minutes: 60,
    })
    const tables: RecordModel[] = []
    for (const name of ['Field 1', 'Field 2']) {
      tables.push(
        await manager.pb.collection('tables').create({
          event: event.id,
          name,
          active: true,
          position: tables.length + 1,
          categories: [category.id],
        }),
      )
    }
    for (let i = 0; i < 4; i++) await fx.team(event.id, category.id, { status: 'approved' })
    await manager.pb.send(`/api/rounds/${round.id}/pairing`, {
      method: 'POST',
      body: { seed: 1, rest: 0 },
    })
    const games = await manager.pb.collection('games').getFullList({
      filter: `round = "${round.id}"`,
      sort: 'sequence',
    })
    return { event, category, round, manager, alma, ben, tables, games }
  }

  const change = (
    ctx: Ctx,
    games: RecordModel[],
    body: { add?: string[]; remove?: string[] },
    user: TestUser = ctx.manager,
  ) =>
    user.pb.send<Changed>(`/api/events/${ctx.event.id}/schedule/judges`, {
      method: 'POST',
      body: {
        games: games.map((g) => g.id),
        expected: Object.fromEntries(games.map((g) => [g.id, g.updated])),
        ...body,
      },
    })
  const issues = async (ctx: Ctx) =>
    (
      await ctx.manager.pb.send<{
        issues: { code: string; gameId: string; judges?: string[] }[]
      }>(`/api/events/${ctx.event.id}/schedule/validation`, {})
    ).issues
  const status = (promise: Promise<unknown>) =>
    promise.then(
      () => 200,
      (e: ClientResponseError) => e.status,
    )

  it('games are generated on tables without judges; each is reported until it has one', async () => {
    const ctx = await setup()
    expect(ctx.games).toHaveLength(6)
    expect((await issues(ctx)).filter((i) => i.code === 'missing_table_judge')).toHaveLength(6)
    await change(ctx, [ctx.games[0]!], { add: [ctx.alma.id] })
    const left = (await issues(ctx)).filter((i) => i.code === 'missing_table_judge')
    expect(left.map((i) => i.gameId)).not.toContain(ctx.games[0]!.id)
    expect(left).toHaveLength(5)
  })

  it('a judge of a match sees and scores that match only', async () => {
    const ctx = await setup()
    const [first, second] = ctx.games as [RecordModel, RecordModel]
    const sheet = (id: string) => ctx.alma.pb.send(`/api/games/${id}/sheet`, {})
    expect(await status(sheet(first.id))).toBe(403)
    await change(ctx, [first], { add: [ctx.alma.id] })

    const rows = await ctx.alma.pb.send<{ id: string }[]>('/api/judging/assignments', {})
    expect(rows.map((r) => r.id)).toEqual([first.id])
    await ctx.alma.pb.send(`/api/games/${first.id}/sheet`, { method: 'PUT', body: { values: {} } })
    expect(await status(sheet(second.id))).toBe(403)
    // The record API shows the sheet to the match's judge, not to others.
    const sheets = (user: TestUser) =>
      user.pb.collection('score_sheets').getFullList({ filter: `game = "${first.id}"` })
    expect(await sheets(ctx.alma)).toHaveLength(1)
    expect(await sheets(ctx.ben)).toHaveLength(0)
  })

  it('judges of the table keep all its matches; a match judge comes in addition', async () => {
    const ctx = await setup()
    const table = ctx.tables[0]!
    await ctx.manager.pb.collection('tables').update(table.id, { judges: [ctx.ben.id] })
    const atTable = ctx.games.filter((g) => g.table === table.id)
    await change(ctx, [atTable[0]!], { add: [ctx.alma.id, ctx.ben.id] })
    const rows = await ctx.ben.pb.send<{ id: string }[]>('/api/judging/assignments', {})
    expect(rows.map((r) => r.id).sort()).toEqual(atTable.map((g) => g.id).sort())
  })

  it('several matches change as one write; stale versions and other people are refused', async () => {
    const ctx = await setup()
    const { games } = await change(ctx, ctx.games, { add: [ctx.alma.id] })
    expect(games.every((g) => g.judges.join() === ctx.alma.id)).toBe(true)
    // ctx.games still has the old versions.
    expect(await status(change(ctx, ctx.games, { remove: [ctx.alma.id] }))).toBe(409)
    const fresh = await ctx.manager.pb.collection('games').getFullList({
      filter: `round = "${ctx.round.id}"`,
    })
    expect(await status(change(ctx, fresh, { add: [ctx.ben.id] }, ctx.alma))).toBe(403)
    const outsider = await fx.user()
    await expectFieldError(change(ctx, fresh, { add: [outsider.id] }), 'judges', 'invalid_judge')
    const after = await change(ctx, fresh, {
      add: [ctx.ben.id],
      remove: [ctx.alma.id],
    })
    expect(after.games.every((g) => g.judges.join() === ctx.ben.id)).toBe(true)
  })

  it('a match of another event cannot be changed', async () => {
    const ctx = await setup()
    const other = await setup()
    expect(await status(change(ctx, [other.games[0]!], { add: [ctx.alma.id] }))).toBe(400)
  })

  it('reports a judge needed at two tables in the same slot', async () => {
    const ctx = await setup()
    const slot = ctx.games.filter((g) => g.sequence === 1)
    expect(slot).toHaveLength(2)
    await change(ctx, slot, { add: [ctx.alma.id] })
    const double = (await issues(ctx)).filter((i) => i.code === 'judge_double_booked')
    expect(double.map((i) => i.gameId).sort()).toEqual(slot.map((g) => g.id).sort())
    expect(double[0]!.judges).toEqual(['Alma'])
  })

  it('the setup checklist is done with generated games and judges on the matches', async () => {
    const ctx = await setup()
    type Step = { key: string; done: boolean; placed?: number; expected?: number }
    const steps = async () => {
      const r = await ctx.manager.pb.send<{ steps: Step[] }>(
        `/api/events/${ctx.event.id}/setup`,
        {},
      )
      return Object.fromEntries(r.steps.map((s) => [s.key, s]))
    }
    const before = await steps()
    expect(before.categories!.done).toBe(true)
    expect(before.tables!.done).toBe(false)
    expect(before.schedule).toMatchObject({ placed: 6, expected: 6 })
    await change(ctx, ctx.games, { add: [ctx.alma.id] })
    expect((await steps()).tables!.done).toBe(true)
  })

  // --- Meaningful refusals ------------------------------------------------------------------

  const generate = (ctx: Ctx, body: Record<string, unknown> = {}) =>
    ctx.manager.pb.send(`/api/rounds/${ctx.round.id}/pairing`, {
      method: 'POST',
      body: { seed: 2, rest: 0, ...body },
    })
  const refusal = (promise: Promise<unknown>) =>
    promise.then(
      () => null,
      (e: ClientResponseError) =>
        (e.response.data as Record<string, { code: string; message: string; params?: object }>)
          ._error,
    )

  it('a preview changes nothing: games, judges and round stay as they are', async () => {
    const ctx = await setup()
    await change(ctx, [ctx.games[0]!], { add: [ctx.alma.id] })
    const read = async () => [
      await ctx.manager.pb
        .collection('games')
        .getFullList({ filter: `round = "${ctx.round.id}"`, sort: 'id' }),
      await ctx.manager.pb.collection('rounds').getOne(ctx.round.id),
    ]
    const before = await read()
    expect(await generate(ctx, { dry_run: true })).toMatchObject({ dry_run: true })
    expect(await read()).toEqual(before)
  })

  it('says how many teams are approved when there are too few', async () => {
    const ctx = await setup()
    const category = await fx.category(ctx.event.id, { format: 'head_to_head' })
    const round = await ctx.manager.pb
      .collection('rounds')
      .create({ category: category.id, key: 'RR', name: 'Round robin', position: 1 })
    await fx.team(ctx.event.id, category.id, { status: 'approved' })
    await fx.team(ctx.event.id, category.id, { status: 'submitted' })
    expect(await refusal(generate({ ...ctx, round }))).toMatchObject({
      code: 'too_few_teams',
      params: { approved: 1, waiting: 1 },
    })
  })

  it('refuses to replace scored games, already in the preview', async () => {
    const ctx = await setup()
    await change(ctx, [ctx.games[0]!], { add: [ctx.alma.id] })
    await ctx.alma.pb.send(`/api/games/${ctx.games[0]!.id}/sheet`, {
      method: 'PUT',
      body: { values: {} },
    })
    for (const dry_run of [true, false]) {
      expect(await refusal(generate(ctx, { dry_run })), `dry run ${dry_run}`).toMatchObject({
        code: 'games_scored',
        params: { scored: 1, count: 6 },
      })
    }
  })

  it('names the cause when the database misses the head-to-head update, or refuses a game', async () => {
    // Its own database: the index cannot be narrowed while others have round robins.
    const own = await startPocketBase()
    const shared = fx
    try {
      fx = await Fixtures.create(own)
      const ctx = await setup()
      for (const g of ctx.games) await ctx.manager.pb.collection('games').delete(g.id)
      const { indexes } = await fx.su.collections.getOne('games')
      const withIndexes = (list: string[]) => fx.su.collections.update('games', { indexes: list })

      await withIndexes(
        indexes.map((i: string) =>
          i.includes('idx_games_round_team_attempt') ? i.replace(/`opponent`,\s*/, '') : i,
        ),
      )
      for (const dry_run of [true, false]) {
        expect(await refusal(generate(ctx, { dry_run }))).toMatchObject({
          code: 'database_outdated',
        })
      }
      await withIndexes([...indexes, 'CREATE UNIQUE INDEX `idx_test_team` ON `games` (`team`)'])
      const refused = await refusal(generate(ctx, { dry_run: true }))
      expect(refused).toMatchObject({
        code: 'game_not_saved',
        params: { place: expect.stringMatching(/^Field \d, #\d$/), reason: expect.any(String) },
      })
      expect(refused!.message).toMatch(/could not be saved: .*unique/i)
      await withIndexes(indexes)
      expect(await generate(ctx)).toMatchObject({ dry_run: false })
    } finally {
      fx = shared
      await own.dispose()
    }
  })
})
