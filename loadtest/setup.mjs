#!/usr/bin/env node
// Creates an isolated event for the load test: teams, tables, judges and games of today.
//
//   PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=… \
//     pnpm loadtest:setup --target https://judge.example.org --confirm judge.example.org
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
// Node strips TypeScript types natively; example.ts has no runtime dependencies.
import { EXAMPLE_RULESET } from '../packages/scoring-engine/src/example.ts'
import { EXAMPLE_RANKING_CONFIG } from '../packages/ranking-engine/src/example.ts'
import {
  EMAIL_DOMAIN,
  EVENT_PREFIX,
  api,
  fail,
  listAll,
  refuseDuringEvent,
  resolveTarget,
  superuserToken,
  today,
  writeState,
} from './lib/common.mjs'

const { values: args } = parseArgs({
  options: {
    target: { type: 'string' },
    confirm: { type: 'string' },
    'allow-active-event': { type: 'boolean', default: false },
    categories: { type: 'string', default: '3' },
    teams: { type: 'string', default: '24' }, // per category
    tables: { type: 'string', default: '4' }, // per category, one judge each
    rounds: { type: 'string', default: '3' },
    reviewers: { type: 'string', default: '3' },
  },
})
const count = (name) => {
  const n = Number(args[name])
  if (!Number.isInteger(n) || n < 1) fail(`--${name} must be a whole number above 0.`)
  return n
}
const size = Object.fromEntries(
  ['categories', 'teams', 'tables', 'rounds', 'reviewers'].map((k) => [k, count(k)]),
)

const base = resolveTarget(args.target, args.confirm)
await refuseDuringEvent(base, args['allow-active-event'])
const token = await superuserToken(base)

const existing = await listAll(base, token, 'events', `name ~ "${EVENT_PREFIX}%"`)
if (existing.length) fail('Test data already exists there: run `pnpm loadtest:teardown` first.')

const settings = await api(base, 'GET', '/api/settings', { token })
if (settings.rateLimits?.enabled) {
  console.warn(
    'Warning: rate limits are enabled in PocketBase. The load comes from one address, so they\n' +
      'will refuse requests (429) that real visitors with their own addresses would get through.',
  )
}

const create = (collection, body) =>
  api(base, 'POST', `/api/collections/${collection}/records`, { token, body })

const run = randomBytes(3).toString('hex')
const password = randomBytes(18).toString('base64url')
const season = new Date().getFullYear()

console.log(`Creating the test event on ${base} …`)
// A draft until everything exists: it is public only once it is complete.
const event = await create('events', {
  name: `${EVENT_PREFIX}${run}`,
  season,
  venue: 'Load test',
  description: 'Automated load test, not a real event. It is deleted afterwards.',
  status: 'draft',
})
const day = await create('competition_days', { event: event.id, date: today(), label: 'Day 1' })

async function account(kind, n, role) {
  const email = `${kind}-${n}-${run}@${EMAIL_DOMAIN}`
  const user = await create('users', {
    email,
    name: `Load ${kind} ${n}`,
    password,
    passwordConfirm: password,
    verified: true,
    language: 'en',
  })
  await create('role_assignments', { user: user.id, role, event: event.id })
  return { id: user.id, email }
}

const reviewers = []
for (let i = 1; i <= size.reviewers; i++) {
  reviewers.push(await account('reviewer', i, 'head_judge'))
}

const judges = []
const categories = []
let games = 0
for (let c = 1; c <= size.categories; c++) {
  const category = await create('categories', {
    event: event.id,
    name: `Load category ${c}`,
    code: `LT${c}`,
    min_age: 8,
    max_age: 19,
    min_team_size: 2,
    max_team_size: 3,
    ranking: EXAMPLE_RANKING_CONFIG,
    public_live: true,
  })
  categories.push(category.id)
  await create('rulesets', {
    category: category.id,
    status: 'published',
    definition: EXAMPLE_RULESET,
    notes: 'Load test',
  })
  const tables = []
  for (let t = 1; t <= size.tables; t++) {
    const judge = await account('judge', judges.length + 1, 'judge')
    judges.push(judge)
    tables.push(
      await create('tables', {
        event: event.id,
        name: `LT${c}-${t}`,
        active: true,
        position: judges.length,
        judges: [judge.id],
      }),
    )
  }
  const teams = []
  for (let t = 1; t <= size.teams; t++) {
    teams.push(
      await create('teams', {
        event: event.id,
        category: category.id,
        name: `Load Team ${c}-${String(t).padStart(2, '0')}`,
        organization: `Load School ${t}`,
        country: 'CH',
        status: 'approved',
        members: [
          { first_name: 'Load', last_name: 'One', birth_year: season - 13 },
          { first_name: 'Load', last_name: 'Two', birth_year: season - 13 },
        ],
      }),
    )
  }
  for (let r = 1; r <= size.rounds; r++) {
    const round = await create('rounds', {
      category: category.id,
      key: `R${r}`,
      name: `Round ${r}`,
      position: r,
      day: day.id,
      // Without robot checks: scoring is open from the start.
      check_mode: 'off',
      testing_minutes: 30,
      scoring_minutes: 60,
    })
    for (const [i, team] of teams.entries()) {
      await create('games', {
        round: round.id,
        team: team.id,
        attempt: 1,
        status: 'scheduled',
        table: tables[i % tables.length].id,
        sequence: Math.floor(i / tables.length) + 1,
      })
      games++
    }
  }
  console.log(`  category ${c}/${size.categories}`)
}

await api(base, 'PATCH', `/api/collections/events/records/${event.id}`, {
  token,
  body: { status: 'published' },
})

const path = writeState('manifest.json', {
  base,
  event: event.id,
  categories,
  judges,
  reviewers,
  password,
  games,
})
console.log(
  `Done: ${categories.length * size.teams} teams, ${judges.length} tables with a judge each, ${games} games.\n` +
    `Public page: ${base}/live/${event.id}\nAccounts of the test: ${path}\n` +
    'Afterwards, delete everything with `pnpm loadtest:teardown`.',
)
