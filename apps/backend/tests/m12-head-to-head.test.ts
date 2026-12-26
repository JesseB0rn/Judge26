import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ClientResponseError, type RecordModel } from 'pocketbase'
import { startPocketBase, type TestServer } from './support/pocketbase'
import { expectFieldError, Fixtures, type TestUser } from './support/fixtures'

// M12: RoboSports head to head (docs/specifications/M12-robosports.md, ROADMAP.md §4).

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

const balls = (ao: number, ap: number, bo: number, bp: number) => ({
  balls: { a: { orange: ao, purple: ap }, b: { orange: bo, purple: bp } },
})
const A_WINS = balls(0, 1, 5, 0)
const TIE = balls(2, 0, 2, 0)
const CHECKED = { a: true, b: true }

interface Ctx {
  event: RecordModel
  category: RecordModel
  round: RecordModel
  manager: TestUser
  judge: TestUser
  headJudge: TestUser
  tables: RecordModel[]
  teams: RecordModel[]
}

describe('M12 RoboSports head to head', () => {
  let server: TestServer
  let fx: Fixtures

  beforeAll(async () => {
    server = await startPocketBase()
    fx = await Fixtures.create(server)
  })
  afterAll(() => server?.dispose())

  async function setup(teamCount = 4, tableCount = 2): Promise<Ctx> {
    const event = await fx.event()
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    const judge = await fx.user({ roles: [{ role: 'judge', event: event.id }] })
    const headJudge = await fx.user({ roles: [{ role: 'head_judge', event: event.id }] })
    const category = await fx.category(event.id, {
      name: 'RoboSports',
      format: 'head_to_head',
      min_age: 11,
      max_age: 19,
    })
    const round = await manager.pb.collection('rounds').create({
      category: category.id,
      key: 'RR',
      name: 'Round robin',
      position: 1,
      check_mode: 'off',
      scoring_minutes: 120,
    })
    const tables: RecordModel[] = []
    for (let i = 0; i < tableCount; i++) {
      tables.push(
        await manager.pb.collection('tables').create({
          event: event.id,
          name: `Field ${i + 1}`,
          active: true,
          position: i + 1,
          judges: [judge.id],
          categories: [category.id],
        }),
      )
    }
    const teams: RecordModel[] = []
    for (let i = 0; i < teamCount; i++) {
      teams.push(
        await fx.team(event.id, category.id, { name: `Team ${'ABCDEFGH'[i]}`, status: 'approved' }),
      )
    }
    return { event, category, round, manager, judge, headJudge, tables, teams }
  }

  const generate = (ctx: Ctx, body: Record<string, unknown> = {}) =>
    ctx.manager.pb.send<{
      games: {
        team: { id: string }
        opponent: { id: string }
        sequence: number
        table: { id: string }
      }[]
      seed: number
      games_per_team: number
      slots: number
      dry_run: boolean
    }>(`/api/rounds/${ctx.round.id}/pairing`, { method: 'POST', body })

  const sheet = (user: TestUser, game: string, method = 'GET', body?: unknown, action = '') =>
    user.pb.send(`/api/games/${game}/sheet${action}`, { method, body })

  async function play(ctx: Ctx, gameId: string, values: unknown) {
    await sheet(
      ctx.judge,
      gameId,
      'POST',
      {
        values,
        team_confirmation: 'confirmed',
        opponent_confirmation: 'confirmed',
      },
      '/submit',
    )
    await sheet(ctx.headJudge, gameId, 'POST', {}, '/approve')
  }

  it('migration: format, configuration, opponent, result, pairing, opponent sign-off, snapshot kind', async () => {
    const fields = async (name: string) =>
      (await fx.su.collections.getOne(name)).fields.map((f) => f.name)
    expect(await fields('categories')).toEqual(expect.arrayContaining(['format', 'head_to_head']))
    expect(await fields('games')).toEqual(expect.arrayContaining(['opponent', 'result']))
    expect(await fields('rounds')).toContain('pairing')
    expect(await fields('score_sheets')).toEqual(
      expect.arrayContaining([
        'opponent_confirmed_at',
        'opponent_refused_at',
        'opponent_refusal_reason',
      ]),
    )
    expect(await fields('ranking_snapshots')).toContain('kind')
  })

  it('M12-04: categories default to runs; the format is copied and locked once games exist', async () => {
    const event = await fx.event()
    const runs = await fx.category(event.id)
    expect(runs.format).toBe('runs')
    const ctx = await setup(2, 1)
    const copy = await fx.su.send<RecordModel>(`/api/categories/${ctx.category.id}/copy`, {
      method: 'POST',
      body: { event: ctx.event.id, code: 'RS2' },
    })
    expect(copy.format).toBe('head_to_head')
    await generate(ctx)
    await expectFieldError(
      ctx.manager.pb.collection('categories').update(ctx.category.id, { format: 'runs' }),
      'format',
    )
  })

  it('M12-06: the head-to-head configuration is validated on save', async () => {
    const event = await fx.event()
    await expectFieldError(
      fx.category(event.id, { format: 'head_to_head', head_to_head: { schemaVersion: 1 } }),
      'head_to_head',
    )
    const ok = await fx.category(event.id, {
      format: 'head_to_head',
      head_to_head: {
        schemaVersion: 1,
        matchesPerGame: 2,
        balls: [{ id: 'tennis', label: 'Tennis', value: 1, count: 5 }],
        gamePoints: { win: 3, tie: 1, loss: 0 },
      },
    })
    expect(ok.head_to_head.matchesPerGame).toBe(2)
  })

  it('M12-05 / M12-T18: opponent rules and one game per team and slot', async () => {
    const ctx = await setup(3, 2)
    const [a, b, c] = ctx.teams as [RecordModel, RecordModel, RecordModel]
    const games = ctx.manager.pb.collection('games')
    const base = { round: ctx.round.id, status: 'scheduled' }
    await expectFieldError(games.create({ ...base, team: a.id }), 'opponent')
    await expectFieldError(games.create({ ...base, team: a.id, opponent: a.id }), 'opponent')
    await games.create({
      ...base,
      team: a.id,
      opponent: b.id,
      table: ctx.tables[0]!.id,
      sequence: 1,
    })
    await expectFieldError(
      games.create({ ...base, team: c.id, opponent: b.id, table: ctx.tables[1]!.id, sequence: 1 }),
      'opponent',
    )
    await games.create({
      ...base,
      team: c.id,
      opponent: b.id,
      table: ctx.tables[1]!.id,
      sequence: 2,
    })

    // Runs categories have no opponent.
    const runs = await fx.category(ctx.event.id)
    const round = await ctx.manager.pb
      .collection('rounds')
      .create({ category: runs.id, key: 'R1', name: 'R1', position: 1, check_mode: 'off' })
    const t1 = await fx.team(ctx.event.id, runs.id, { status: 'approved' })
    const t2 = await fx.team(ctx.event.id, runs.id, { status: 'approved' })
    await expectFieldError(
      games.create({ round: round.id, status: 'scheduled', team: t1.id, opponent: t2.id }),
      'opponent',
    )
  })

  it('M12-07: preview, then generate the round robin across the tables', async () => {
    const ctx = await setup(4, 2)
    const preview = await generate(ctx, { seed: 5, dry_run: true })
    expect(preview).toMatchObject({ dry_run: true, seed: 5, games_per_team: 3 })
    expect(preview.games).toHaveLength(6)
    expect(
      await ctx.manager.pb.collection('games').getFullList({ filter: `round="${ctx.round.id}"` }),
    ).toHaveLength(0)

    const created = await generate(ctx, { seed: 5 })
    expect(created.games).toEqual(preview.games)
    const games = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"`, sort: 'sequence' })
    expect(games).toHaveLength(6)
    const pairs = new Set(games.map((g) => [g.team, g.opponent].sort().join('|')))
    expect(pairs.size).toBe(6)
    const round = await ctx.manager.pb.collection('rounds').getOne(ctx.round.id)
    expect(round.pairing).toMatchObject({ seed: 5, games_per_team: 3 })
    expect(round.check_mode).toBe('off')

    // Regenerating replaces unscored games, but not once one was scored.
    await generate(ctx, { seed: 6 })
    const first = (
      await ctx.manager.pb.collection('games').getFullList({ filter: `round="${ctx.round.id}"` })
    )[0]!
    await sheet(ctx.judge, first.id, 'PUT', { values: { checks: CHECKED, matches: [] } })
    await expectError(generate(ctx, { seed: 7 }), 400, 'games_scored')
  })

  it('M12-07: odd totals are refused; judges cannot generate; runs rounds are not paired', async () => {
    const ctx = await setup(3, 1)
    await expectFieldError(generate(ctx, { games_per_team: 1 }), 'games_per_team')
    await expectError(
      ctx.judge.pb.send(`/api/rounds/${ctx.round.id}/pairing`, { method: 'POST', body: {} }),
      403,
    )
    const runs = await fx.category(ctx.event.id)
    const round = await ctx.manager.pb
      .collection('rounds')
      .create({ category: runs.id, key: 'R1', name: 'R1', position: 1, check_mode: 'off' })
    await expectError(
      ctx.manager.pb.send(`/api/rounds/${round.id}/pairing`, { method: 'POST', body: {} }),
      400,
      'not_head_to_head',
    )
  })

  it('M12-09 / M12-11 / M12-12 / M12-T19: the sheet needs every match, both checks and both teams', async () => {
    const ctx = await setup(2, 1)
    await generate(ctx)
    const [game] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    const payload = await sheet(ctx.judge, game!.id)
    expect(payload).toMatchObject({
      category: { format: 'head_to_head' },
      opponent: { id: game!.opponent },
      ruleset: null,
      head_to_head: { config: { matchesPerGame: 3 } },
    })
    expect(payload.head_to_head.cases).toHaveLength(24)

    const submit = (body: Record<string, unknown>) =>
      sheet(
        ctx.judge,
        game!.id,
        'POST',
        {
          team_confirmation: 'confirmed',
          opponent_confirmation: 'confirmed',
          ...body,
        },
        '/submit',
      )
    await expectFieldError(
      submit({ values: { checks: CHECKED, matches: [A_WINS, TIE] } }),
      'values',
    )
    await expectFieldError(submit({ values: { matches: [A_WINS, TIE, TIE] } }), 'values')
    await expectFieldError(
      submit({
        values: { checks: CHECKED, matches: [A_WINS, TIE, TIE] },
        opponent_confirmation: '',
      }),
      'opponent_confirmation',
    )
    await expectFieldError(
      submit({ values: { checks: CHECKED, matches: [A_WINS, TIE, TIE] }, outcome: 'absent' }),
      'outcome',
    )
    const submitted = await submit({ values: { checks: CHECKED, matches: [A_WINS, TIE, TIE] } })
    expect(submitted.sheet).toMatchObject({ status: 'submitted', points: 0 })
    expect(submitted.sheet.opponent_confirmed_at).not.toBe('')
  })

  it('M12-13 / M12-T20: approval computes the result; a correction changes the standings', async () => {
    const ctx = await setup(2, 1)
    await generate(ctx)
    const [game] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    await play(ctx, game!.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
    const scored = await ctx.manager.pb.collection('games').getOne(game!.id)
    expect(scored).toMatchObject({
      status: 'completed',
      result: { winner: 'a', points: { a: 3, b: 0 }, wins: { a: 1, b: 0 }, ties: 2 },
    })

    const standings = () =>
      ctx.manager.pb.send<{
        result: { entries: { team: string; points: number; rank: number }[] }
      }>(`/api/categories/${ctx.category.id}/standings`, {})
    const before = await standings()
    expect(before.result.entries.map((e) => [e.team, e.points])).toEqual([
      [game!.team, 3],
      [game!.opponent, 0],
    ])

    await sheet(
      ctx.headJudge,
      game!.id,
      'POST',
      {
        reason: 'Ball count was wrong',
        values: { checks: CHECKED, matches: [TIE, TIE, TIE] },
      },
      '/correct',
    )
    const after = await standings()
    expect(after.result.entries.map((e) => e.points)).toEqual([1, 1])
    const audit = await fx.su
      .collection('score_audit')
      .getFullList({ filter: `game="${game!.id}"`, sort: 'created' })
    expect(audit.map((a) => a.action)).toEqual(['submitted', 'approved', 'corrected'])
    expect(audit[2]!.before.result.points).toEqual({ a: 3, b: 0 })
    expect(audit[2]!.after.result.points).toEqual({ a: 1, b: 1 })

    // A re-run replays the whole game: the result stops counting.
    await sheet(ctx.headJudge, game!.id, 'POST', { reason: 'Field fault' }, '/mulligan')
    const replay = await ctx.manager.pb.collection('games').getOne(game!.id)
    expect(replay).toMatchObject({ status: 'scheduled', result: null })
  })

  it('M12-11: a failed robot check is recorded as a forfeit', async () => {
    const ctx = await setup(2, 1)
    await generate(ctx)
    const [game] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    await play(ctx, game!.id, {
      checks: { a: true, b: false },
      forfeit: { case: 'robot_check', team: 'b' },
      matches: [],
    })
    const scored = await ctx.manager.pb.collection('games').getOne(game!.id)
    expect(scored.result).toMatchObject({
      points: { a: 3, b: 0 },
      violations: { a: 0, b: 1 },
      forfeit: { case: 'robot_check', team: 'b' },
    })
  })

  it('M12-14 / M12-16 / M12-T22: public standings, results grid and an immutable standings snapshot', async () => {
    const ctx = await setup(4, 2)
    await generate(ctx, { seed: 11 })
    const games = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"`, sort: 'sequence,table' })
    // Team "a" of every game wins its first match; the rest are ties.
    for (const g of games) await play(ctx, g.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
    await ctx.manager.pb.collection('categories').update(ctx.category.id, { public_live: true })

    const pub = await server.client().send(`/api/public/categories/${ctx.category.id}/ranking`, {})
    expect(pub.category.format).toBe('head_to_head')
    expect(pub.games).toHaveLength(6)
    expect(pub.games.every((g: { state: string }) => g.state === 'done')).toBe(true)
    const wins: Record<string, number> = {}
    for (const g of games) wins[g.team] = (wins[g.team] ?? 0) + 1
    const expected = ctx.teams
      .map((t) => wins[t.id] ?? 0)
      .map((w) => w * 3)
      .sort((x, y) => y - x)
    expect(pub.live.result.entries.map((e: { points: number }) => e.points)).toEqual(expected)
    expect(Object.keys(pub.live.result.entries[0])).not.toContain('input')

    const snapshot = await ctx.manager.pb.send<RecordModel>(
      `/api/categories/${ctx.category.id}/ranking/snapshots`,
      { method: 'POST', body: { title: 'Final standings' } },
    )
    expect(snapshot).toMatchObject({ kind: 'standings' })
    expect(snapshot.result.entries).toHaveLength(4)
    await ctx.manager.pb.collection('categories').update(ctx.category.id, {
      published_snapshot: snapshot.id,
      results_published_at: new Date().toISOString(),
    })
    const official = await server
      .client()
      .send(`/api/public/categories/${ctx.category.id}/ranking`, {})
    expect(official.official).toMatchObject({ kind: 'standings', title: 'Final standings' })

    const event = await server.client().send(`/api/public/events/${ctx.event.id}`, {})
    const row = event.games.find((g: { id: string }) => g.id === games[0]!.id)
    expect(row.opponent.id).toBe(games[0]!.opponent)
    expect(event.categories[0].format).toBe('head_to_head')
  })

  it('M12-15: the live page shows the match-by-match score of a game in play, once results are live', async () => {
    const ctx = await setup(2, 1)
    await generate(ctx, { seed: 3 })
    const [game] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    await sheet(ctx.judge, game!.id, 'PUT', { values: { checks: CHECKED, matches: [A_WINS] } })
    const liveOf = async () => {
      const event = await server.client().send(`/api/public/events/${ctx.event.id}`, {})
      return event.games.find((g: { id: string }) => g.id === game!.id)
    }
    // Live results off: only the state.
    expect(await liveOf()).toMatchObject({ state: 'scoring', live: null })

    await ctx.manager.pb.collection('categories').update(ctx.category.id, { public_live: true })
    const row = await liveOf()
    expect(row.live.wins).toEqual({ a: 1, b: 0 })
    expect(row.live.matches).toHaveLength(3)
    expect(row.live.matches[0]).toMatchObject({ winner: 'a' })
    expect(row.live.matches.slice(1)).toEqual([null, null])
    // No ball counts or other sheet details.
    expect(Object.keys(row.live.matches[0]).sort()).toEqual(['score', 'winner'])

    // A further draft shows at once, although drafts do not raise the revision.
    await sheet(ctx.judge, game!.id, 'PUT', {
      values: { checks: CHECKED, matches: [A_WINS, A_WINS] },
      client_saved_at: Date.now(),
    })
    expect((await liveOf()).live.wins).toEqual({ a: 2, b: 0 })

    // Once final, the result replaces the live score.
    await play(ctx, game!.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
    expect(await liveOf()).toMatchObject({ state: 'done', live: null })
  })

  it('M12-08: the board does not place head-to-head teams; the event generator leaves them alone', async () => {
    const ctx = await setup(2, 1)
    await expectError(
      ctx.manager.pb.send(`/api/events/${ctx.event.id}/board/teams`, {
        method: 'POST',
        body: { team: ctx.teams[0]!.id, table: ctx.tables[0]!.id },
      }),
      400,
    )
    const result = await ctx.manager.pb.send(`/api/events/${ctx.event.id}/schedule/generate`, {
      method: 'POST',
      body: {},
    })
    expect(result.status).toBe('complete')
    expect(
      await ctx.manager.pb.collection('games').getFullList({ filter: `round="${ctx.round.id}"` }),
    ).toHaveLength(0)
  })

  it('M12-20: event templates keep the format and configuration', async () => {
    const ctx = await setup(2, 1)
    const template = await ctx.manager.pb.send(`/api/events/${ctx.event.id}/template`, {})
    const category = template.categories.find((c: { code: string }) => c.code === ctx.category.code)
    expect(category.format).toBe('head_to_head')
  })

  it('M12-21: Swiss rounds pair from the standings without rematches while possible', async () => {
    const ctx = await setup(5, 2)
    type Preview = {
      kind: string
      byes: string[]
      rematches: number
      games: { team: { id: string }; opponent: { id: string } }[]
    }
    const swiss = (round: RecordModel, body: Record<string, unknown> = {}) =>
      ctx.manager.pb.send<Preview>(`/api/rounds/${round.id}/pairing`, {
        method: 'POST',
        body: { kind: 'swiss', seed: 5, ...body },
      })
    const met = new Set<string>()
    const key = (a: string, b: string) => [a, b].sort().join('|')
    const byes: string[] = []
    let round = ctx.round
    for (let n = 1; n <= 4; n++) {
      if (n > 1) {
        round = await ctx.manager.pb.collection('rounds').create({
          category: ctx.category.id,
          key: `S${n}`,
          name: `Swiss ${n}`,
          position: n,
          check_mode: 'off',
        })
      }
      const generated = await swiss(round)
      expect(generated.kind).toBe('swiss')
      expect(generated.games).toHaveLength(2)
      expect(generated.rematches).toBe(0)
      // Five teams: one bye per round, never twice for the same team.
      expect(generated.byes).toHaveLength(1)
      expect(byes).not.toContain(generated.byes[0])
      byes.push(generated.byes[0]!)
      for (const g of generated.games) {
        expect(met.has(key(g.team.id, g.opponent.id))).toBe(false)
        met.add(key(g.team.id, g.opponent.id))
      }
      const games = await ctx.manager.pb
        .collection('games')
        .getFullList({ filter: `round="${round.id}"` })
      if (n === 1) {
        // Later rounds wait for final standings.
        const next = await ctx.manager.pb.collection('rounds').create({
          category: ctx.category.id,
          key: 'SX',
          name: 'Too early',
          position: 9,
          check_mode: 'off',
        })
        await play(ctx, games[0]!.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
        await expectError(swiss(next), 400, 'not_final')
        await ctx.manager.pb.collection('rounds').delete(next.id)
        await play(ctx, games[1]!.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
      } else {
        for (const g of games) {
          await play(ctx, g.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
        }
      }
    }
    // Swiss games count for the standings like any round.
    const { result } = await ctx.manager.pb.send<{
      result: { entries: { played: number }[] }
    }>(`/api/categories/${ctx.category.id}/standings`, {})
    expect(result.entries.map((e) => e.played).reduce((x, y) => x + y, 0)).toBe(16)
  })

  it('M12-19: tie-break games for teams still equal order them without points', async () => {
    const ctx = await setup(2, 1)
    await generate(ctx, { seed: 3 })
    const [game] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    await play(ctx, game!.id, { checks: CHECKED, matches: [TIE, TIE, TIE] })
    type Entry = { team: string; rank: number; points: number; decidedBy: string | null }
    const table = async () =>
      (
        await ctx.manager.pb.send<{ result: { entries: Entry[] } }>(
          `/api/categories/${ctx.category.id}/standings`,
          {},
        )
      ).result.entries
    expect((await table()).map((e) => e.rank)).toEqual([1, 1])

    const extra = await ctx.manager.pb.collection('rounds').create({
      category: ctx.category.id,
      key: 'TB',
      name: 'Tie-break',
      position: 2,
      check_mode: 'off',
    })
    const pair = () =>
      ctx.manager.pb.send<{ kind: string; games: { team: { id: string } }[] }>(
        `/api/rounds/${extra.id}/pairing`,
        { method: 'POST', body: { kind: 'tiebreak' } },
      )
    const generated = await pair()
    expect(generated.kind).toBe('tiebreak')
    expect(generated.games).toHaveLength(1)
    const [tiebreak] = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${extra.id}"` })

    // One match ahead is not enough; the sheet asks for additional matches only.
    const sheetOf = await sheet(ctx.judge, tiebreak!.id)
    expect(sheetOf.head_to_head.tiebreak).toBe(true)
    await expectFieldError(
      sheet(
        ctx.judge,
        tiebreak!.id,
        'POST',
        { values: { matches: [], extra: [A_WINS] } },
        '/submit',
      ),
      'values',
    )
    await play(ctx, tiebreak!.id, { matches: [], extra: [A_WINS, TIE, A_WINS] })

    const entries = await table()
    expect(entries.map((e) => [e.team, e.rank, e.points, e.decidedBy])).toEqual([
      [tiebreak!.team, 1, 1, null],
      [tiebreak!.opponent, 2, 1, 'additionalMatches'],
    ])
    // Nothing left to break.
    await expectError(pair(), 400, 'no_ties')
  })

  it('M12-18: a knock-out stage is seeded from the standings and needs a winner', async () => {
    const ctx = await setup(4, 2)
    await generate(ctx, { seed: 3 })
    const games = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${ctx.round.id}"` })
    for (const g of games) await play(ctx, g.id, { checks: CHECKED, matches: [A_WINS, TIE, TIE] })
    const { result } = await ctx.manager.pb.send<{
      result: { entries: { team: string }[] }
    }>(`/api/categories/${ctx.category.id}/standings`, {})
    const ranked = result.entries.map((e) => e.team)

    const semi = await ctx.manager.pb.collection('rounds').create({
      category: ctx.category.id,
      key: 'SF',
      name: 'Semi-finals',
      position: 2,
      check_mode: 'off',
    })
    const pair = (round: RecordModel, body: Record<string, unknown>) =>
      ctx.manager.pb.send<{ games: { team: { id: string }; opponent: { id: string } }[] }>(
        `/api/rounds/${round.id}/pairing`,
        { method: 'POST', body: { kind: 'knockout', ...body } },
      )
    await expectFieldError(pair(semi, { size: 3 }), 'size')
    const generated = await pair(semi, { size: 4 })
    expect(generated.games.map((g) => [g.team.id, g.opponent.id])).toEqual([
      [ranked[0], ranked[3]],
      [ranked[1], ranked[2]],
    ])

    // In bracket order: the winners of games 1 and 2 meet in the final.
    const semiRecords = await ctx.manager.pb
      .collection('games')
      .getFullList({ filter: `round="${semi.id}"` })
    const semis = generated.games.map((g) => semiRecords.find((r) => r.team === g.team.id)!)
    // Equal after matches, violations and ball scores: an additional match is needed.
    const EVEN = [
      A_WINS,
      { balls: { a: { orange: 5, purple: 0 }, b: { orange: 0, purple: 1 } } },
      TIE,
    ]
    await expectFieldError(
      sheet(
        ctx.judge,
        semis[0]!.id,
        'POST',
        {
          values: { checks: CHECKED, matches: EVEN },
          team_confirmation: 'confirmed',
          opponent_confirmation: 'confirmed',
        },
        '/submit',
      ),
      'values',
    )
    await play(ctx, semis[0]!.id, { checks: CHECKED, matches: EVEN, extra: [TIE, A_WINS] })
    const decided = await ctx.manager.pb.collection('games').getOne(semis[0]!.id)
    expect(decided.result.knockout).toEqual({ winner: 'a', decidedBy: 'extra' })

    const final = await ctx.manager.pb.collection('rounds').create({
      category: ctx.category.id,
      key: 'F',
      name: 'Final',
      position: 3,
      check_mode: 'off',
    })
    await expectError(pair(final, { from_round: semi.id }), 400, 'not_final')
    await play(ctx, semis[1]!.id, { checks: CHECKED, matches: [TIE, A_WINS, TIE] })
    const finalGames = await pair(final, { from_round: semi.id })
    expect(finalGames.games.map((g) => [g.team.id, g.opponent.id])).toEqual([
      [semis[0]!.team, semis[1]!.team],
    ])

    // Knock-out games do not change the standings.
    const after = await ctx.manager.pb.send<{ result: { entries: { team: string }[] } }>(
      `/api/categories/${ctx.category.id}/standings`,
      {},
    )
    expect(after.result.entries.map((e) => e.team)).toEqual(ranked)
  })

  it('M12-20: the RoboSports template creates a head-to-head category with its rounds and fields', async () => {
    const admin = await fx.admin()
    const content = readFileSync(
      join(__dirname, '../../../templates/wro-2026-robosports.json'),
      'utf8',
    )
    const stored = await admin.pb.send<RecordModel>('/api/event-templates', {
      method: 'POST',
      body: { content, name: 'WRO 2026 RoboSports' },
    })
    const event = await admin.pb.send<RecordModel>(`/api/event-templates/${stored.id}/events`, {
      method: 'POST',
      body: { name: 'RoboSports Cup', first_day: '2027-05-01' },
    })
    const [category] = await fx.su
      .collection('categories')
      .getFullList({ filter: `event="${event.id}"` })
    expect(category).toMatchObject({ code: 'RS', format: 'head_to_head', min_age: 11, max_age: 19 })
    const rounds = await fx.su
      .collection('rounds')
      .getFullList({ filter: `category="${category!.id}"`, sort: 'position' })
    expect(rounds.map((r) => r.key)).toEqual(['RR', 'SF', 'F'])
    const tables = await fx.su.collection('tables').getFullList({ filter: `event="${event.id}"` })
    expect(tables.map((t) => t.name).sort()).toEqual(['Field 1', 'Field 2'])
  })
})
