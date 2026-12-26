// Shared by setup, run and teardown (docs/operations/load-testing.md). Node.js built-ins only.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Marks everything the load test creates. Teardown deletes by these marks and nothing else. */
export const EVENT_PREFIX = '[LOAD TEST] '
/** `.invalid` never resolves (RFC 2606): no email can ever reach anybody. */
export const EMAIL_DOMAIN = 'loadtest.invalid'

export const stateDir = join(dirname(fileURLToPath(import.meta.url)), '..', '.state')
export const manifestPath = join(stateDir, 'manifest.json')

export function fail(message) {
  console.error(`\n${message}`)
  process.exit(1)
}

/**
 * The server to test. Never has a default. Anything but this machine must be confirmed by
 * repeating its host name, so a copied command cannot hit the wrong deployment.
 */
export function resolveTarget(target, confirm) {
  if (!target) fail('Name the server: --target https://judge.example.org')
  let url
  try {
    url = new URL(target)
  } catch {
    fail(`--target is not a URL: ${target}`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (!local && confirm !== url.hostname) {
    fail(`${url.hostname} is not this machine. To go ahead, add: --confirm ${url.hostname}`)
  }
  return url.origin
}

/** JSON request for setup and teardown; throws with the server's message. */
export async function api(base, method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { Authorization: token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text.slice(0, 500)}`)
  return text ? JSON.parse(text) : null
}

export async function superuserToken(base) {
  const { PB_SUPERUSER_EMAIL: identity, PB_SUPERUSER_PASSWORD: password } = process.env
  if (!identity || !password) {
    fail('Set PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD of the target in the environment.')
  }
  const path = '/api/collections/_superusers/auth-with-password'
  return (await api(base, 'POST', path, { body: { identity, password } })).token
}

export async function listAll(base, token, collection, filter) {
  const query = new URLSearchParams({ filter, perPage: '500', skipTotal: '1' })
  const items = []
  for (let page = 1; ; page++) {
    const path = `/api/collections/${collection}/records?${query}&page=${page}`
    const batch = (await api(base, 'GET', path, { token })).items
    items.push(...batch)
    if (batch.length < 500) return items
  }
}

const localDate = (offsetDays) => {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const today = () => localDate(0)

/** Public events other than the load test's that are played between yesterday and tomorrow. */
export async function realEventsNow(base) {
  const near = [localDate(-1), localDate(0), localDate(1)]
  const events = await api(base, 'GET', '/api/public/events')
  return events
    .filter((e) => !e.name.startsWith(EVENT_PREFIX))
    .filter((e) => e.days.some((d) => near.includes(d.date.slice(0, 10))))
    .map((e) => e.name)
}

export async function refuseDuringEvent(base, allowed) {
  const names = await realEventsNow(base)
  if (names.length && !allowed) {
    fail(
      `A real event is on or about to start: ${names.join(', ')}.\n` +
        'Choose another day, or add --allow-active-event if it is not in use.',
    )
  }
}

export function readManifest(base) {
  let manifest
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch {
    fail('No test data yet: run `pnpm loadtest:setup` first.')
  }
  if (manifest.base !== base) {
    fail(`The test data was created on ${manifest.base}, not on ${base}.`)
  }
  return manifest
}

/** The manifest holds the test judges' password: readable by the owner only. */
export function writeState(name, data) {
  mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const path = join(stateDir, name)
  writeFileSync(path, JSON.stringify(data, null, 2), { mode: 0o600 })
  return path
}
