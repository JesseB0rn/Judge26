// The people of a competition day. Each function is one person's visit and mirrors the requests
// of the web app's pages; keep them in step with the files named here.
import { Client, topic } from './client.mjs'

const between = (min, max) => min + Math.random() * (max - min)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
// Both public payloads carry it once; parsing hundreds of kB per viewer would slow this process.
const revisionOf = (text) => Number(/"revision":(\d+)/.exec(text)?.[1] ?? 0)

/** SPREAD_MS in useLiveUpdates.ts: public pages wait up to this long before reloading. */
const SPREAD_MS = 3000

/**
 * Reloads as the app does: never twice at the same time; changes during a reload cause exactly
 * one more (useLiveUpdates.ts).
 */
function reloader(load, wait = async () => {}) {
  let running = false
  let again = false
  return async () => {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      do {
        await wait()
        again = false
        await load()
      } while (again)
    } finally {
      running = false
    }
  }
}

/** Runs `work` in the background; the end of the visit is not an error. */
function background(client, work) {
  work.catch((e) => {
    if (!client.signal.aborted) throw e
  })
}

/** A public screen: `load()` returns the revision shown. Reloads whenever there is a newer one. */
async function watchEvent(client, eventId, load) {
  const { ctx } = client
  let shown = await load()
  let wanted = 0
  const reload = reloader(
    async () => {
      const target = wanted
      const revision = await load()
      if (!revision) return // failed: the old data stays; the next poll tries again
      shown = revision
      if (shown >= target) {
        ctx.metrics.timing('change on screen', performance.now() - ctx.firstSeen.get(target))
      }
    },
    () => client.sleep(Math.random() * SPREAD_MS),
  )
  client.follow(eventId, (revision) => {
    if (!ctx.firstSeen.has(revision)) ctx.firstSeen.set(revision, performance.now())
    if (revision <= shown) return
    wanted = Math.max(wanted, revision)
    background(client, reload())
  })
}

/** LiveEventView.vue: opens the shared link, looks at rankings, leaves after a few minutes. */
export async function viewer(ctx, signal) {
  const client = new Client(ctx, signal)
  const { event, categories } = ctx.manifest
  // Most look at the first category; others arrive from a link to theirs.
  let category = Math.random() < 0.6 ? categories[0] : pick(categories)
  const loadEvent = () => client.request('public event', 'GET', `/api/public/events/${event}`)
  const loadRanking = () =>
    client.request('public ranking', 'GET', `/api/public/categories/${category}/ranking`)
  const oldest = (parts) => (parts.includes(null) ? 0 : Math.min(...parts.map(revisionOf)))

  const leaveAt = performance.now() + between(3, 15) * 60_000
  await client.openApp(`/live/${event}`)
  let first = true
  await watchEvent(client, event, async () => {
    if (!first) return oldest(await Promise.all([loadEvent(), loadRanking()]))
    first = false
    // The page only knows its categories once the event is there.
    return oldest([await loadEvent(), await loadRanking()])
  })
  while (performance.now() < leaveAt) {
    await client.sleep(between(20, 90) * 1000)
    if (Math.random() < 0.3) {
      category = pick(categories)
      await loadRanking()
    }
  }
}

/** TvView.vue: a display in the hall that shows every ranking, all day. */
export async function tv(ctx, signal) {
  const client = new Client(ctx, signal)
  const { event, categories } = ctx.manifest
  await client.openApp(`/live/${event}/tv`)
  await watchEvent(client, event, async () => {
    const parts = [await client.request('public event', 'GET', `/api/public/events/${event}`)]
    parts.push(
      ...(await Promise.all(
        categories.map((c) =>
          client.request('public ranking', 'GET', `/api/public/categories/${c}/ranking`),
        ),
      )),
    )
    return parts.includes(null) ? 0 : Math.min(...parts.map(revisionOf))
  })
  for (;;) await client.sleep(60_000)
}

/** session.ts login(); tries again like a person would. */
async function signIn(client, email) {
  await client.openApp('/')
  for (;;) {
    const auth = await client.json('login', 'POST', '/api/collections/users/auth-with-password', {
      identity: email,
      password: client.ctx.manifest.password,
    })
    if (auth) {
      client.token = auth.token
      const query = new URLSearchParams({
        page: '1',
        perPage: '1000',
        skipTotal: '1',
        filter: `user = '${auth.record.id}'`,
        expand: 'event',
      })
      await client.request('roles', 'GET', `/api/collections/role_assignments/records?${query}`)
      return
    }
    await client.sleep(between(3, 8) * 1000)
  }
}

/** A complete, valid sheet of the example ruleset, filled in one criterion after the other. */
function run() {
  const tower = pick(['none', 'two', 'three'])
  return [
    { flag: Math.random() < 0.7 },
    { blocks: Math.floor(between(0, 7)) },
    { [Math.random() < 0.5 ? 'parkFull' : 'parkPartial']: true },
    { tower },
    ...(tower === 'three' ? [{ bonus: Math.random() < 0.5 }] : []),
    { runA: Math.floor(between(0, 21)) },
    { runB: Math.floor(between(0, 21)) },
    { touches: Math.floor(between(0, 3)) },
  ]
}

/** JudgeDashboardView.vue and ScoreGameView.vue: scores the games of a table, one by one. */
export async function judge(ctx, signal, account) {
  const client = new Client(ctx, signal)
  const { event } = ctx.manifest
  // Judges sign in at the briefing, not all in the same second.
  await client.sleep(between(0, Math.min(30, ctx.profile.gameSeconds)) * 1000)
  await signIn(client, account.email)

  let games = []
  const loadDashboard = async () => {
    const [list] = await Promise.all([
      client.json('judge games', 'GET', '/api/judging/assignments'),
      client.request('judge parts checks', 'GET', '/api/judging/parts-checks'),
    ])
    if (list) games = list.filter((g) => g.event.id === event)
  }

  for (;;) {
    // Dashboard: every change of the event reloads the list.
    await loadDashboard()
    let known
    const reload = reloader(loadDashboard)
    const leave = client.follow(event, (revision) => {
      if (known !== undefined && revision !== known) background(client, reload())
      known = revision
    })
    await client.sleep(ctx.profile.gameSeconds * between(0.2, 0.4) * 1000)
    const open = (g) =>
      g.status === 'scheduled' && !['submitted', 'finalized'].includes(g.sheet?.status)
    // Returned sheets first: the team is waiting.
    const next = games.find((g) => g.sheet?.status === 'rejected') ?? games.find(open)
    if (!next) {
      if (games.length && !games.some(open)) ctx.outOfGames.add(account.id)
      leave()
      await client.sleep(5000)
      continue
    }
    leave()
    await scoreGame(client, next.id)
  }
}

async function scoreGame(client, id) {
  const { ctx } = client
  const path = `/api/games/${id}/sheet`
  const load = () => client.json('open sheet', 'GET', path)
  const page = await load()
  if (!page) return client.sleep(3000)

  // While the sheet is open, changes of the event reload it at most every 4 s (REFRESH_MS).
  let known
  let refresh = Promise.resolve()
  let waiting = false
  let left = false
  let refreshedAt = 0
  const leave = client.follow(
    ctx.manifest.event,
    (revision) => {
      const changed = known !== undefined && revision !== known
      known = revision
      if (!changed || waiting) return
      waiting = true
      refresh = (async () => {
        await client.sleep(Math.max(0, refreshedAt + 4000 - performance.now()))
        waiting = false
        refreshedAt = performance.now()
        if (!left) await load()
      })()
      background(client, refresh)
    },
    [topic('score_sheets', `game = '${id}'`)],
  )
  try {
    const versions = [page.sheet?.client_saved_at ?? 0]
    const input = { outcome: 'completed', values: {}, time_ms: 0, points: null }
    const version = () => ({
      client_saved_at: Math.max(Date.now(), versions.at(-1) + 1),
      known_versions: versions.slice(-20),
    })
    const save = async () => {
      const body = { ...input, ...version(), mulligans: page.sheet?.mulligans ?? 0 }
      if (await client.request('autosave draft', 'PUT', path, body)) {
        versions.push(body.client_saved_at)
      }
    }
    const steps = run()
    const pause = () =>
      client.sleep(
        ((ctx.profile.gameSeconds * 0.65) / (steps.length + 2)) * between(0.5, 1.5) * 1000,
      )
    for (const values of steps) {
      await pause()
      input.values = { ...input.values, ...values }
      await save()
    }
    await pause()
    input.time_ms = Math.round(between(40_000, 120_000))
    await save()
    await pause() // the team confirms the result
    const body = { ...input, ...version(), team_confirmation: 'confirmed' }
    if (await client.request('submit score', 'POST', `${path}/submit`, body)) {
      ctx.metrics.count('scores submitted')
    }
    await load()
  } finally {
    left = true
    leave()
  }
}

/** ReviewQueue.vue: a head judge who approves what the tables submit (1 in 20 is returned). */
export async function reviewer(ctx, signal, account) {
  const client = new Client(ctx, signal)
  const { event } = ctx.manifest
  await client.sleep(between(0, 15) * 1000)
  await signIn(client, account.email)

  let queue = []
  const load = async () => {
    const list = await client.json('review queue', 'GET', `/api/events/${event}/judging`)
    if (list) queue = list.filter((g) => g.sheet?.status === 'submitted')
  }
  const badge = () => client.request('review count', 'GET', '/api/judging/review-count')
  background(
    client,
    (async () => {
      for (;;) {
        await badge()
        await client.sleep(60_000)
      }
    })(),
  )
  await load()
  let known
  const reload = reloader(load)
  client.follow(event, (revision) => {
    if (known !== undefined && revision !== known) background(client, reload())
    known = revision
  })

  const pace = Math.min(1, ctx.profile.gameSeconds / 60)
  for (;;) {
    await client.sleep(between(2, 5) * 1000 * pace)
    // Head judges agree on who takes which sheet.
    const next = queue.find((g) => !ctx.claimed.has(g.id))
    if (!next) continue
    ctx.claimed.add(next.id)
    const path = `/api/games/${next.id}/sheet`
    await client.request('open sheet', 'GET', path)
    await client.sleep(between(5, 15) * 1000 * pace)
    if (Math.random() < 0.05) {
      await client.request('return score', 'POST', `${path}/reject`, { reason: 'Load test' })
    } else if (await client.request('approve score', 'POST', `${path}/approve`)) {
      ctx.metrics.count('scores approved')
    }
    ctx.claimed.delete(next.id)
    await Promise.all([client.request('open sheet', 'GET', path), badge(), load()])
  }
}
