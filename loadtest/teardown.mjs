#!/usr/bin/env node
// Lists (default) or deletes (--yes) everything the load test created. It searches by the test's
// marks, not by the manifest, so it also cleans up after an interrupted setup.
//
//   PB_SUPERUSER_EMAIL=… PB_SUPERUSER_PASSWORD=… \
//     pnpm loadtest:teardown --target https://judge.example.org --confirm judge.example.org --yes
import { rmSync } from 'node:fs'
import { parseArgs } from 'node:util'
import {
  EMAIL_DOMAIN,
  EVENT_PREFIX,
  api,
  listAll,
  manifestPath,
  resolveTarget,
  superuserToken,
} from './lib/common.mjs'

const { values: args } = parseArgs({
  options: {
    target: { type: 'string' },
    confirm: { type: 'string' },
    yes: { type: 'boolean', default: false },
  },
})
const base = resolveTarget(args.target, args.confirm)
const token = await superuserToken(base)

// The filter narrows the search; the exact check decides.
const find = async () => ({
  events: (await listAll(base, token, 'events', `name ~ "${EVENT_PREFIX}%"`)).filter((e) =>
    e.name.startsWith(EVENT_PREFIX),
  ),
  users: (await listAll(base, token, 'users', `email ~ "%@${EMAIL_DOMAIN}"`)).filter((u) =>
    u.email.endsWith(`@${EMAIL_DOMAIN}`),
  ),
})
const remove = (collection, id) =>
  api(base, 'DELETE', `/api/collections/${collection}/records/${id}`, { token })

const { events, users } = await find()
console.log(`On ${base}: ${events.length} test event(s), ${users.length} test account(s).`)
for (const e of events) console.log(`  ${e.name} (${e.id})`)
if (!args.yes) {
  if (events.length || users.length) console.log('Nothing deleted. Add --yes to delete them.')
  process.exit(0)
}

for (const event of events) {
  // Team by team: each deletion is a short transaction, so other writes are never held up long.
  for (const team of await listAll(base, token, 'teams', `event = "${event.id}"`)) {
    await remove('teams', team.id)
  }
  await remove('events', event.id)
}
for (const user of users) await remove('users', user.id)

const left = await find()
if (left.events.length || left.users.length) {
  console.error(`Still there: ${left.events.length} event(s), ${left.users.length} account(s).`)
  process.exit(1)
}
rmSync(manifestPath, { force: true })
console.log('All test data deleted. The audit log keeps its entries about it.')
