/// <reference path="../pb_data/types.d.ts" />

// M5, M8-E: a table has up to `judges_per_table` event judges (of its category, default 2);
// game order is stored per round and table.
onRecordValidate((e) => {
  require(`${__hooks}/lib/schedule.js`).checkTableJudges(e.app, e.record)
  e.next()
}, 'tables')

// M8-32: judge and category changes from the board state the version they were based on.
onRecordUpdateRequest((e) => {
  require(`${__hooks}/lib/concurrency.js`).versionedUpdate(
    e,
    (body) => 'expected_updated' in body,
    'The table was changed by someone else. Reload and try again.',
  )
}, 'tables')

// A table that still hosts scheduled games cannot be deactivated or deleted (M4-11).
onRecordUpdate((e) => {
  const { hasScheduledGames } = require(`${__hooks}/lib/schedule.js`)
  const wasActive = e.record.original().getBool('active')
  if (wasActive && !e.record.getBool('active') && hasScheduledGames(e.app, e.record.id)) {
    const { fieldError } = require(`${__hooks}/lib/errors.js`)
    fieldError('active', 'table_in_use', 'Games are still scheduled on this table.')
  }
  e.next()
}, 'tables')

onRecordDelete((e) => {
  const { hasScheduledGames } = require(`${__hooks}/lib/schedule.js`)
  if (hasScheduledGames(e.app, e.record.id)) {
    throw new BadRequestError('Games are still scheduled on this table. Move them first.', {
      _error: new ValidationError(
        'table_in_use',
        'Games are still scheduled on this table. Move them first.',
      ),
    })
  }
  e.next()
}, 'tables')

// POST /api/events/{id}/schedule/generate  { dry_run?, category? } -> table sequences (200) or a report (409)
routerAdd(
  'POST',
  '/api/events/{id}/schedule/generate',
  (e) => {
    const access = require(`${__hooks}/lib/access.js`)
    const schedule = require(`${__hooks}/lib/schedule.js`)
    const eventId = e.request.pathValue('id')
    if (!access.isVerifiedUser(e.auth) || !access.canManageEvent(e.app, e.auth, eventId)) {
      throw new ForbiddenError('Only event managers and admins can generate schedules.', {
        _error: new ValidationError(
          'managers_only',
          'Only event managers and admins can generate schedules.',
        ),
      })
    }
    const event = e.app.findRecordById('events', eventId)
    if (event.getString('status') === 'archived') {
      throw new BadRequestError('Archived events cannot be scheduled.', {
        _error: new ValidationError('event_archived', 'Archived events cannot be scheduled.'),
      })
    }
    const body = e.requestInfo().body || {}
    const dryRun = !!body.dry_run
    const category = typeof body.category === 'string' ? body.category : ''
    const result = schedule.generate(e.app, eventId, dryRun, category)
    if (!dryRun && result.status === 'complete') {
      const audit = require(`${__hooks}/lib/audit.js`)
      audit.log(e.app, {
        auth: e.auth,
        action: 'schedule.generate',
        collection: 'events',
        record: eventId,
        event: eventId,
        summary: 'Generated the schedule',
        ip: audit.requestIp(e),
      })
    }
    if (result.status === 'complete') return e.json(200, { ...result, dry_run: dryRun })
    return e.json(409, result)
  },
  $apis.requireAuth('users', '_superusers'),
)

// POST /api/events/{id}/schedule/judges { games, add?, remove?, expected } -> { games } (M14)
routerAdd(
  'POST',
  '/api/events/{id}/schedule/judges',
  (e) => {
    const eventId = require(`${__hooks}/lib/board.js`).requireManager(e, true)
    const schedule = require(`${__hooks}/lib/schedule.js`)
    const body = e.requestInfo().body || {}
    let games
    e.app.runInTransaction((tx) => {
      games = schedule.setGameJudges(tx, eventId, body)
    })
    const audit = require(`${__hooks}/lib/audit.js`)
    audit.log(e.app, {
      auth: e.auth,
      action: 'schedule.judges',
      collection: 'games',
      record: games[0].id,
      event: eventId,
      summary: `Changed the judges of ${games.length} ${games.length === 1 ? 'game' : 'games'}`,
      changes: { games: games.map((g) => g.id), add: body.add || [], remove: body.remove || [] },
      ip: audit.requestIp(e),
    })
    return e.json(200, { games })
  },
  $apis.requireAuth('users', '_superusers'),
)

// GET /api/events/{id}/schedule/validation -> every current schedule issue (M4-13)
routerAdd(
  'GET',
  '/api/events/{id}/schedule/validation',
  (e) => {
    const access = require(`${__hooks}/lib/access.js`)
    const schedule = require(`${__hooks}/lib/schedule.js`)
    const eventId = e.request.pathValue('id')
    if (
      !access.isVerifiedUser(e.auth) ||
      !(
        access.isAdmin(e.app, e.auth) ||
        access.hasEventRole(e.app, e.auth, eventId, ['event_manager', 'head_judge', 'judge'])
      )
    ) {
      throw new ForbiddenError('Only event staff can view schedule validation.', {
        _error: new ValidationError('staff_only', 'Only event staff can view schedule validation.'),
      })
    }
    const planner = require(`${__hooks}/lib/planner.js`)
    return e.json(200, {
      issues: schedule.validateEvent(e.app, eventId),
      // Timing warnings of the schedule planner (M4-14-20 – M4-14-24).
      planner_issues: planner.eventIssues(e.app, eventId),
    })
  },
  $apis.requireAuth('users', '_superusers'),
)

// GET /api/events/{id}/judges -> [{ id, name }] of the judges of the event.
// Users and role assignments are not listable by staff, so the schedule reads names from here.
routerAdd(
  'GET',
  '/api/events/{id}/judges',
  (e) => {
    const access = require(`${__hooks}/lib/access.js`)
    const eventId = e.request.pathValue('id')
    if (
      !access.isVerifiedUser(e.auth) ||
      !(
        access.isAdmin(e.app, e.auth) ||
        access.hasEventRole(e.app, e.auth, eventId, ['event_manager', 'head_judge', 'judge'])
      )
    ) {
      throw new ForbiddenError('Only event staff can list judges.', {
        _error: new ValidationError('staff_only', 'Only event staff can list judges.'),
      })
    }
    const assignments = e.app.findRecordsByFilter(
      'role_assignments',
      'event = {:event} && (role = "judge" || role = "head_judge")',
      'created',
      0,
      0,
      { event: eventId },
    )
    const seen = {}
    const judges = []
    for (const assignment of assignments) {
      const id = assignment.getString('user')
      if (seen[id]) continue
      seen[id] = true
      judges.push({ id, name: e.app.findRecordById('users', id).getString('name') })
    }
    return e.json(200, judges)
  },
  $apis.requireAuth('users', '_superusers'),
)
