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

// M13-16: special awards. The category's list, and the winners head judges decide on.
onRecordValidate((e) => {
  const judged = require(`${__hooks}/lib/judged.js`)
  judged.validateAwards(e.record)
  // M13-14: certificate thresholds.
  judged.validateCertificates(e.record)
  e.next()
}, 'categories')

onRecordCreateRequest((e) => {
  const auth = e.auth
  e.record.set('decided_by', auth && !auth.isSuperuser() ? auth.id : '')
  e.next()
}, 'award_decisions')

onRecordUpdateRequest((e) => {
  const auth = e.auth
  e.record.set('decided_by', auth && !auth.isSuperuser() ? auth.id : '')
  e.next()
}, 'award_decisions')

onRecordValidate((e) => {
  require(`${__hooks}/lib/judged.js`).validateAwardDecision(e.app, e.record)
  e.next()
}, 'award_decisions')

// M13-15: a team's own sheet must be a game rule of its category.
onRecordValidate((e) => {
  const rule = e.record.getString('game_rule')
  if (rule) {
    let category = ''
    try {
      category = e.app.findRecordById('game_rules', rule).getString('category')
    } catch (_) {
      category = ''
    }
    if (category !== e.record.getString('category')) {
      require(`${__hooks}/lib/errors.js`).fieldError(
        'game_rule',
        'invalid_sheet',
        'Choose a scoring sheet of the team’s category.',
      )
    }
  }
  e.next()
}, 'teams')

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
