// Latency samples and errors per kind of request, overall and per step of the profile.
import { ABORT, LIMITS } from '../profiles.mjs'

export function percentile(sorted, p) {
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : 0
}

export class Metrics {
  /** { at, step, name, ms, error } of every request; `error` is '' or a short reason. */
  samples = []
  counters = {}
  bytes = 0
  step = 0

  add(name, ms, error = '') {
    this.samples.push({ at: performance.now(), step: this.step, name, ms, error })
  }

  /** Something that is timed but is not a request (e.g. "change on screen"). */
  timing(name, ms) {
    this.samples.push({
      at: performance.now(),
      step: this.step,
      name,
      ms,
      error: '',
      derived: true,
    })
  }

  count(name, n = 1) {
    this.counters[name] = (this.counters[name] ?? 0) + n
  }

  /** Requests, error rate and p95 of the last `ms`. */
  recent(ms) {
    const from = performance.now() - ms
    const window = []
    for (let i = this.samples.length - 1; i >= 0 && this.samples[i].at >= from; i--) {
      if (!this.samples[i].derived) window.push(this.samples[i])
    }
    const times = window.map((s) => s.ms).sort((a, b) => a - b)
    const errors = window.filter((s) => s.error).length
    return {
      requests: window.length,
      rps: window.length / (ms / 1000),
      errorRate: window.length ? errors / window.length : 0,
      p95: percentile(times, 0.95),
    }
  }

  inTrouble() {
    const r = this.recent(15_000)
    if (r.requests < ABORT.minRequests) return ''
    if (r.errorRate > ABORT.errorRate) return `${(r.errorRate * 100).toFixed(0)} % errors`
    if (r.p95 > ABORT.p95) return `p95 ${Math.round(r.p95)} ms`
    return ''
  }

  /** Per name: count, errors, percentiles; of one step or the whole run. */
  summary(step) {
    const groups = new Map()
    for (const s of this.samples) {
      if (step !== undefined && s.step !== step) continue
      if (!groups.has(s.name)) groups.set(s.name, { times: [], errors: {}, derived: !!s.derived })
      const g = groups.get(s.name)
      if (s.error) g.errors[s.error] = (g.errors[s.error] ?? 0) + 1
      // A failed request is slow or fast for other reasons; it counts as an error instead.
      else g.times.push(s.ms)
    }
    return [...groups].map(([name, { times, errors, derived }]) => {
      times.sort((a, b) => a - b)
      const failed = Object.values(errors).reduce((a, b) => a + b, 0)
      return {
        name,
        derived,
        count: times.length + failed,
        failed,
        errors,
        p50: percentile(times, 0.5),
        p95: percentile(times, 0.95),
        p99: percentile(times, 0.99),
        max: times.at(-1) ?? 0,
      }
    })
  }

  /** Broken limits of one step or the whole run, as sentences. */
  violations(step) {
    const rows = this.summary(step)
    const requests = rows.filter((r) => !r.derived)
    const total = requests.reduce((n, r) => n + r.count, 0)
    const failed = requests.reduce((n, r) => n + r.failed, 0)
    const broken = []
    if (total && failed / total > LIMITS.errorRate) {
      broken.push(`${((failed / total) * 100).toFixed(1)} % of requests failed`)
    }
    for (const r of rows) {
      const limit = LIMITS.p95[r.name]
      if (limit && r.p95 > limit) {
        broken.push(`${r.name}: p95 ${Math.round(r.p95)} ms (limit ${limit} ms)`)
      }
    }
    return broken
  }
}
