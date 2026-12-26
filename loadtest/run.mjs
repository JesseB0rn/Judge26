#!/usr/bin/env node
// Plays a competition day against a running Judge26 (docs/operations/load-testing.md).
//
//   pnpm loadtest:run --target https://judge.example.org --confirm judge.example.org \
//     --profile smoke
//
// Needs the test data of `pnpm loadtest:setup`. Exits with 1 if a limit is broken.
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { setTimeout as wait } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import {
  api,
  fail,
  readManifest,
  refuseDuringEvent,
  resolveTarget,
  writeState,
} from './lib/common.mjs'
import { Metrics } from './lib/metrics.mjs'
import { judge, reviewer, tv, viewer } from './lib/people.mjs'
import { PROFILES } from './profiles.mjs'

const { values: args } = parseArgs({
  options: {
    target: { type: 'string' },
    confirm: { type: 'string' },
    profile: { type: 'string' },
    'allow-active-event': { type: 'boolean', default: false },
  },
})
const base = resolveTarget(args.target, args.confirm)
const profile = PROFILES[args.profile]
if (!profile) fail(`Choose a --profile: ${Object.keys(PROFILES).join(', ')}`)
const manifest = readManifest(base)
await refuseDuringEvent(base, args['allow-active-event'])

const metrics = new Metrics()
const ctx = {
  base,
  manifest,
  profile,
  metrics,
  /** revision → when the first of all viewers heard of it. */
  firstSeen: new Map(),
  claimed: new Set(),
  outOfGames: new Set(),
}

const info = await api(base, 'GET', '/api/app/info')
const text = JSON.stringify(await api(base, 'GET', `/api/public/events/${manifest.event}`))
const kb = (n) => `${Math.round(n / 1024)} kB`
const judges = manifest.judges.slice(0, profile.judges)
const reviewers = manifest.reviewers.slice(0, profile.reviewers)
const seconds = profile.steps.reduce((n, s) => n + s.ramp + s.hold, 0)
console.log(
  `${args.profile} on ${base} (version ${info.version}), ${Math.round(seconds / 60)} min: up to ` +
    `${Math.max(...profile.steps.map((s) => s.viewers))} viewers, ${profile.tvs} TVs, ` +
    `${judges.length} judges, ${reviewers.length} head judges\n` +
    `Public event payload: ${kb(text.length)} (${kb(gzipSync(text).length)} compressed). Ctrl+C stops.\n`,
)

const stop = new AbortController()
let stopped = ''
const end = (reason) => {
  if (stop.signal.aborted) return
  stopped = reason
  stop.abort()
}
process.on('SIGINT', () => end('stopped by hand'))
process.on('SIGTERM', () => end('stopped by hand'))

/** Starts a person; whatever ends the visit, a bug in this script must not go unnoticed. */
function start(person, ...rest) {
  const own = new AbortController()
  const signal = AbortSignal.any([stop.signal, own.signal])
  const done = person(ctx, signal, ...rest)
    .catch((e) => {
      if (signal.aborted) return
      console.error(e)
      end(`script error: ${e.message}`)
    })
    // Closes the visitor's realtime connection as well.
    .finally(() => own.abort())
  return { leave: () => own.abort(), done }
}
process.on('unhandledRejection', (e) => {
  if (stop.signal.aborted || e?.name === 'AbortError') return
  console.error(e)
  end(`script error: ${e?.message}`)
})

const loop = monitorEventLoopDelay({ resolution: 10 })
loop.enable()
const startedAt = new Date()
const staff = [
  ...Array.from({ length: profile.tvs }, () => start(tv)),
  ...judges.map((a) => start(judge, a)),
  ...reviewers.map((a) => start(reviewer, a)),
]

const viewers = new Set()
function setViewers(target) {
  while (viewers.size < target) {
    const v = start(viewer)
    viewers.add(v)
    // Whoever leaves is replaced on the next tick: a new visitor, with a full page load.
    void v.done.then(() => viewers.delete(v))
  }
  for (const v of viewers) {
    if (viewers.size <= target) break
    viewers.delete(v)
    v.leave()
  }
}

const steps = []
let health = ''
let ticks = 0
async function tick(step) {
  await wait(1000, undefined, { signal: stop.signal })
  const trouble = metrics.inTrouble()
  if (trouble) end(`server in trouble (${trouble} in the last 15 s)`)
  if (++ticks % 10) return
  // Not awaited: a slow answer must not slow down the ramp.
  void fetch(`${base}/api/app/health`, { signal: AbortSignal.timeout(20_000) })
    .then((r) => r.json())
    .then((h) => {
      if (health && h.status !== health) metrics.count(`health became ${h.status}`)
      health = h.status
      if (health === 'down') end('the server reports that it is down')
    })
    .catch(() => (health = 'no answer'))
  const r = metrics.recent(10_000)
  console.log(
    `${String(ticks).padStart(5)} s  step ${step + 1}/${profile.steps.length}  ` +
      `${String(viewers.size).padStart(4)} viewers  ${r.rps.toFixed(0).padStart(4)} req/s  ` +
      `p95 ${String(Math.round(r.p95)).padStart(5)} ms  ${(r.errorRate * 100).toFixed(1)} % errors  ` +
      `${metrics.counters['scores approved'] ?? 0} scores  health ${health || '…'}`,
  )
}

try {
  let from = 0
  for (const [i, { viewers: to, ramp, hold }] of profile.steps.entries()) {
    metrics.step = i
    for (let s = 1; s <= ramp + hold; s++) {
      setViewers(Math.round(from + (to - from) * Math.min(1, s / ramp)))
      await tick(i)
    }
    from = to
    const broken = metrics.violations(i)
    steps.push({ viewers: to, broken })
    if (profile.stopAtLimit && broken.length) {
      end(`limit reached at ${to} viewers`)
      break
    }
  }
  end('')
} catch (e) {
  if (!stop.signal.aborted) throw e
  // The step it was stopped in.
  const i = metrics.step
  steps.push({ viewers: profile.steps[i].viewers, broken: [stopped, ...metrics.violations(i)] })
}
await Promise.race([
  Promise.all([...staff, ...viewers].map((p) => p.done)),
  wait(5000, undefined, { ref: false }),
])
loop.disable()

// --- Report ----------------------------------------------------------------

const rows = metrics.summary()
const ms = (n) => String(Math.round(n)).padStart(7)
console.log(`\n${''.padEnd(20)}  count   p50 ms  p95 ms  p99 ms  max ms  errors`)
for (const r of rows.sort((a, b) => a.name.localeCompare(b.name))) {
  const errors = Object.entries(r.errors).map(([reason, n]) => `${n}× ${reason}`)
  console.log(
    `${r.name.padEnd(20)}${String(r.count).padStart(7)}  ${ms(r.p50)} ${ms(r.p95)} ${ms(r.p99)} ${ms(r.max)}  ${errors.join(', ')}`,
  )
}
const { 'realtime open': _, ...counters } = metrics.counters
console.log(
  `\n${Object.entries(counters)
    .map(([k, n]) => `${k}: ${n}`)
    .join(', ')}`,
)
console.log(`Received ${Math.round(metrics.bytes / 1024 / 1024)} MB (uncompressed).`)
if (steps.length > 1) {
  for (const s of steps) {
    console.log(`  ${String(s.viewers).padStart(5)} viewers: ${s.broken.join('; ') || 'ok'}`)
  }
}

const lag = loop.percentile(99) / 1e6
if (lag > 100) {
  console.log(
    `\nWarning: this machine was the bottleneck at times (event loop p99 ${Math.round(lag)} ms).\n` +
      'The latencies are too high; use a faster machine or fewer viewers.',
  )
}
if (ctx.outOfGames.size) {
  console.log(
    `\nNote: ${ctx.outOfGames.size} judge(s) ran out of games, so fewer scores changed than planned.\n` +
      'Tear down and set up again, with more --teams, for the next run.',
  )
}

const broken = metrics.violations()
const path = writeState(`result-${startedAt.toISOString().replace(/[:.]/g, '-')}.json`, {
  base,
  version: info.version,
  commit: info.commit,
  profile: args.profile,
  startedAt,
  finishedAt: new Date(),
  stopped,
  broken,
  steps,
  counters,
  generatorLagMs: lag,
  requests: rows,
})
console.log(`\nResult: ${path}`)
if (stopped) console.log(`Stopped early: ${stopped}.`)
console.log(broken.length ? `FAILED\n  ${broken.join('\n  ')}` : stopped ? 'Incomplete.' : 'PASSED')
process.exit(broken.length || stopped ? 1 : 0)
