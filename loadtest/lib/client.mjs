// One simulated browser: requests like the PocketBase SDK, and its realtime connection.
import { setTimeout as wait } from 'node:timers/promises'

// Constant, so PocketBase never sees a "new device" and sends no sign-in alerts.
const USER_AGENT = 'judge26-loadtest'
const TIMEOUT_MS = 30_000
/** Browsers open at most 6 connections to a server (HTTP/1.1); further requests wait. */
const MAX_PARALLEL = 6
const RECONNECT_MS = [200, 300, 500, 1000, 1200, 1500, 2000]
export const POLL_MS = 20_000 // useLiveUpdates.ts

export class Client {
  token = ''
  #busy = 0
  #queue = []

  /** `signal` ends the browser: its requests, realtime connection and pauses. */
  constructor(ctx, signal) {
    this.ctx = ctx
    this.signal = signal
  }

  sleep(ms) {
    return wait(ms, undefined, { signal: this.signal })
  }

  /** Like a real page, a failed request is recorded and the visitor carries on (returns null). */
  async request(name, method, path, body) {
    this.signal.throwIfAborted()
    if (this.#busy >= MAX_PARALLEL) await new Promise((resolve) => this.#queue.push(resolve))
    else this.#busy++
    try {
      return await this.#send(name, method, path, body)
    } finally {
      // Hands the free place to the next in line.
      const next = this.#queue.shift()
      if (next) next()
      else this.#busy--
    }
  }

  async #send(name, method, path, body) {
    this.signal.throwIfAborted()
    const started = performance.now()
    const { metrics, base } = this.ctx
    try {
      const res = await fetch(base + path, {
        method,
        headers: {
          'User-Agent': USER_AGENT,
          ...(this.token ? { Authorization: this.token } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.any([this.signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
      const text = await res.text()
      metrics.bytes += text.length
      metrics.add(name, performance.now() - started, res.ok ? '' : `HTTP ${res.status}`)
      return res.ok ? text : null
    } catch (e) {
      this.signal.throwIfAborted()
      const reason = e.name === 'TimeoutError' ? 'timeout' : (e.cause?.code ?? e.name)
      metrics.add(name, performance.now() - started, reason)
      return null
    }
  }

  async json(name, method, path, body) {
    const text = await this.request(name, method, path, body)
    return text === null ? null : JSON.parse(text)
  }

  /** Opens index.html and the scripts and styles it names. */
  async openApp(path) {
    const html = await this.request('page', 'GET', path)
    if (!html) return
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
    await Promise.all([...new Set(assets)].map((a) => this.request('assets', 'GET', a)))
  }

  /**
   * useLiveUpdates.ts: subscribes to the event's revision and also polls it every 20 s. Calls
   * `onRevision(revision)` for each sign of life, until `stop()`.
   */
  follow(eventId, onRevision, extraTopics = []) {
    const own = new AbortController()
    const signal = AbortSignal.any([this.signal, own.signal])
    const filter = `event = '${eventId}'`
    const topics = [topic('live_revisions', filter), ...extraTopics]
    const poll = async () => {
      const query = new URLSearchParams({ page: '1', perPage: '1', filter })
      const page = await this.json(
        'poll revision',
        'GET',
        `/api/collections/live_revisions/records?${query}`,
      )
      if (page && !signal.aborted) onRevision(page.items[0]?.revision ?? 0)
    }
    const quiet = (p) =>
      p.catch((e) => {
        if (!signal.aborted) throw e
      })
    void quiet(this.#realtime(topics, onRevision, signal))
    void quiet(
      (async () => {
        await poll()
        for (;;) {
          await wait(POLL_MS, undefined, { signal })
          await poll()
        }
      })(),
    )
    return () => own.abort()
  }

  async #realtime(topics, onRevision, signal) {
    const { metrics, base } = this.ctx
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted()
      const started = performance.now()
      let connected = false
      try {
        const res = await fetch(`${base}/api/realtime`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'text/event-stream' },
          signal,
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        for await (const message of messages(res.body)) {
          if (message.event === 'PB_CONNECT') {
            metrics.add('realtime connect', performance.now() - started)
            const ok = await this.request('realtime subscribe', 'POST', '/api/realtime', {
              clientId: message.id,
              subscriptions: topics,
            })
            if (ok === null) throw new Error('not subscribed')
            connected = true
            attempt = 0
            metrics.count('realtime open')
          } else if (message.event === topics[0]) {
            metrics.count('realtime messages')
            onRevision(JSON.parse(message.data).record.revision)
          }
        }
      } catch (e) {
        if (signal.aborted) return
        if (!connected) metrics.add('realtime connect', performance.now() - started, e.message)
      } finally {
        if (connected) metrics.count('realtime open', -1)
      }
      // PocketBase closes idle connections after 5 minutes; browsers just connect again.
      metrics.count('realtime reconnects')
      await wait(RECONNECT_MS[Math.min(attempt, RECONNECT_MS.length - 1)], undefined, { signal })
    }
  }
}

/** Topic of a filtered `subscribe('*')`, as the PocketBase SDK writes it. */
export function topic(collection, filter) {
  return `${collection}/*?options=${encodeURIComponent(JSON.stringify({ query: { filter } }))}`
}

async function* messages(body) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let end
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const message = { id: '', event: '', data: '' }
      for (const line of buffer.slice(0, end).split('\n')) {
        const colon = line.indexOf(':')
        const field = line.slice(0, colon)
        if (field in message) message[field] += line.slice(colon + 1).trimStart()
      }
      buffer = buffer.slice(end + 2)
      yield message
    }
  }
}
