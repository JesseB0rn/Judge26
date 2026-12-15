/// <reference path="../pb_data/types.d.ts" />

// M13: judged categories (hooks/lib/judged.js). Deliberation corrections (M13-12):
onRecordCreateRequest((e) => {
  const auth = e.auth
  e.record.set('created_by', auth && !auth.isSuperuser() ? auth.id : '')
  e.next()
}, 'corrections')

onRecordValidate((e) => {
  require(`${__hooks}/lib/judged.js`).validateCorrection(e.app, e.record)
  e.next()
}, 'corrections')

// GET /api/categories/{id}/deliberation (M13-11): visits side by side, for head judges.
routerAdd(
  'GET',
  '/api/categories/{id}/deliberation',
  (e) => {
    const lib = require(`${__hooks}/lib/judged.js`)
    return e.json(200, lib.deliberation(e.app, e.auth, e.request.pathValue('id')))
  },
  $apis.requireAuth('users', '_superusers'),
)
