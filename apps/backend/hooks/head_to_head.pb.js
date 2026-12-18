/// <reference path="../pb_data/types.d.ts" />

// M12: category format and head-to-head configuration (hooks/lib/head_to_head.js).
onRecordValidate((e) => {
  require(`${__hooks}/lib/head_to_head.js`).validateCategory(e.app, e.record)
  e.next()
}, 'categories')

// POST /api/rounds/{id}/pairing { seed?, games_per_team?, tables?, rest?, dry_run? } (M12-07)
routerAdd(
  'POST',
  '/api/rounds/{id}/pairing',
  (e) => {
    const lib = require(`${__hooks}/lib/head_to_head.js`)
    const result = lib.generateRound(
      e.app,
      e.auth,
      e.request.pathValue('id'),
      e.requestInfo().body || {},
    )
    return e.json(result.dry_run ? 200 : 201, result)
  },
  $apis.requireAuth('users', '_superusers'),
)

// DELETE /api/rounds/{id}/pairing (M15-09): removes the round's games until one is scored.
routerAdd(
  'DELETE',
  '/api/rounds/{id}/pairing',
  (e) => {
    const lib = require(`${__hooks}/lib/head_to_head.js`)
    return e.json(200, lib.clearRound(e.app, e.auth, e.request.pathValue('id')))
  },
  $apis.requireAuth('users', '_superusers'),
)

// GET /api/categories/{id}/standings (M12-14): live standings and games for event staff.
routerAdd(
  'GET',
  '/api/categories/{id}/standings',
  (e) => {
    const lib = require(`${__hooks}/lib/head_to_head.js`)
    return e.json(200, lib.standingsPayload(e.app, e.auth, e.request.pathValue('id')))
  },
  $apis.requireAuth('users', '_superusers'),
)
