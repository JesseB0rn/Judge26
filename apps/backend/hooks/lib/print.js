/// <reference path="../../pb_data/types.d.ts" />

// M10-31 – M10-34: data of the print center. One request returns what every printout needs:
// approved teams with their games, the rounds with their planner phases, and the active tables
// with their judges. Event managers, head judges and admins only (team names of draft events
// and judge names are not public). See docs/specifications/M10-setup-print-live.md.

function findById(app, collection, id) {
  if (!id) return null
  try {
    return app.findRecordById(collection, id)
  } catch (_) {
    return null
  }
}

function forbidden() {
  throw new ForbiddenError('Only event managers and head judges can use the print center.', {
    _error: new ValidationError(
      'print_not_allowed',
      'Only event managers and head judges can use the print center.',
    ),
  })
}

function canPrint(app, auth, eventId) {
  const a = require(`${__hooks}/lib/access.js`)
  return (
    a.isVerifiedUser(auth) &&
    (a.isAdmin(app, auth) || a.hasEventRole(app, auth, eventId, ['event_manager', 'head_judge']))
  )
}

/** GET /api/events/{id}/print */
function printData(app, auth, eventId) {
  const event = findById(app, 'events', eventId)
  if (!event) {
    throw new NotFoundError('The event was not found.', {
      _error: new ValidationError('event_not_found', 'The event was not found.'),
    })
  }
  if (!canPrint(app, auth, eventId)) forbidden()
  const params = { e: eventId }
  const list = (collection, filter, sort) =>
    app.findRecordsByFilter(collection, filter, sort || '', 0, 0, params)

  const names = {}
  const userName = (id) => {
    if (!(id in names)) {
      const user = findById(app, 'users', id)
      names[id] = user ? user.getString('name') || user.getString('email') : ''
    }
    return names[id]
  }

  const tables = require(`${__hooks}/lib/board.js`).orderTables(
    app,
    eventId,
    list('tables', 'event = {:e} && active = true'),
  )
  const phases = {}
  list('round_phases', 'round.category.event = {:e}').forEach((p) => {
    const round = p.getString('round')
    ;(phases[round] = phases[round] || []).push({
      phase: p.getString('phase'),
      day: p.getString('day'),
      starts_at: p.getString('day') ? p.getString('starts_at') : '',
      duration_minutes: p.getInt('duration_minutes'),
    })
  })
  const order = ['maintenance', 'check', 'scoring']
  const games = {}
  list('games', 'team.event = {:e}', 'attempt,sequence').forEach((g) => {
    const team = g.getString('team')
    const opponent = g.getString('opponent')
    const entry = (other, second) => ({
      id: g.id,
      round: g.getString('round'),
      attempt: g.getInt('attempt'),
      table: g.getString('table'),
      sequence: g.getInt('sequence'),
      // M12-08: head to head, the other team of the game ("" for runs).
      opponent: other,
      second,
    })
    ;(games[team] = games[team] || []).push(entry(opponent, false))
    // A head-to-head game is also on the opponent's schedule.
    if (opponent) (games[opponent] = games[opponent] || []).push(entry(team, true))
  })

  return {
    event: {
      id: event.id,
      name: event.getString('name'),
      season: event.getInt('season'),
      venue: event.getString('venue'),
      status: event.getString('status'),
    },
    /** The event's custom print template (HTML/CSS), or "" for none. */
    template: event.getString('print_template'),
    can_edit_template: require(`${__hooks}/lib/access.js`).canManageEvent(app, auth, eventId),
    days: list('competition_days', 'event = {:e}', 'date').map((d) => ({
      id: d.id,
      date: d.getString('date'),
      label: d.getString('label'),
    })),
    categories: list('categories', 'event = {:e}', 'code,name').map((c) => {
      const h2h = require(`${__hooks}/lib/head_to_head.js`)
      const headToHead = h2h.isHeadToHead(c)
      const config = headToHead ? h2h.configOf(c) : null
      return {
        id: c.id,
        name: c.getString('name'),
        code: c.getString('code'),
        format: h2h.formatOf(c),
        // M13-14: certificates (gold, silver, bronze) from the published official ranking of a
        // judged category; null before publication.
        certificates: certificatesOf(app, c),
        // M12-17: what a printed game sheet asks for: the matches and the ball kinds.
        head_to_head: config
          ? {
              matches: config.matchesPerGame,
              balls: config.balls.map((b) => ({ id: b.id, label: b.label, value: b.value })),
            }
          : null,
      }
    }),
    rounds: list('rounds', 'category.event = {:e}', 'position,key').map((r) => ({
      id: r.id,
      category: r.getString('category'),
      key: r.getString('key'),
      name: r.getString('name'),
      position: r.getInt('position'),
      day: r.getString('day'),
      phases: (phases[r.id] || []).sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase)),
    })),
    tables: tables.map((t) => ({
      id: t.id,
      name: t.getString('name'),
      categories: t.getStringSlice('categories'),
      judges: t
        .getStringSlice('judges')
        .map((id) => ({ id, name: userName(id) }))
        .filter((j) => j.name),
    })),
    teams: list('teams', 'event = {:e} && status = "approved"', 'name').map((t) => ({
      id: t.id,
      name: t.getString('name'),
      organization: t.getString('organization'),
      country: t.getString('country'),
      category: t.getString('category'),
      games: games[t.id] || [],
    })),
  }
}

/** Longest print template accepted, in characters (also the field's limit). */
const MAX_TEMPLATE = 200000

/**
 * PUT /api/events/{id}/print-template { content }: stores the event's custom print template;
 * empty content removes it. Event managers and admins only.
 */
function setTemplate(e, eventId, content) {
  const app = e.app
  const access = require(`${__hooks}/lib/access.js`)
  const event = findById(app, 'events', eventId)
  if (!event) {
    throw new NotFoundError('The event was not found.', {
      _error: new ValidationError('event_not_found', 'The event was not found.'),
    })
  }
  if (!access.isVerifiedUser(e.auth) || !access.canManageEvent(app, e.auth, eventId)) {
    throw new ForbiddenError('Only event managers and admins can change the print template.', {
      _error: new ValidationError(
        'print_template_not_allowed',
        'Only event managers and admins can change the print template.',
      ),
    })
  }
  if (content === undefined || content === null) content = ''
  if (typeof content !== 'string') {
    throw new BadRequestError('The print template must be text.', {
      _error: new ValidationError('print_template_invalid', 'The print template must be text.'),
    })
  }
  if (content.length > MAX_TEMPLATE) {
    throw new BadRequestError('The print template is too large.', {
      _error: new ValidationError('print_template_too_large', 'The print template is too large.'),
    })
  }
  event.set('print_template', content)
  app.save(event)
  const audit = require(`${__hooks}/lib/audit.js`)
  audit.log(app, {
    auth: e.auth,
    action: content ? 'print_template.save' : 'print_template.remove',
    collection: 'events',
    record: eventId,
    event: eventId,
    summary: content
      ? `Saved the print template of “${event.getString('name')}” (${content.length} characters)`
      : `Removed the print template of “${event.getString('name')}”`,
    ip: audit.requestIp(e),
  })
  return { template: content }
}

/**
 * M13-14: each ranked team's certificate from the category's published official ranking (rule
 * 9.3), with the thresholds; null for other categories or before the ranking is published.
 */
function certificatesOf(app, category) {
  const judged = require(`${__hooks}/lib/judged.js`)
  if (!judged.isJudged(category) || !category.getString('results_published_at')) return null
  const id = category.getString('published_snapshot')
  if (!id) return null
  let result
  try {
    result = JSON.parse(app.findRecordById('ranking_snapshots', id).getString('result'))
  } catch (_) {
    return null
  }
  const ranked = ((result && result.entries) || []).filter((e) => e.rank !== null)
  const thresholds = judged.certificateThresholds(category)
  return {
    thresholds,
    teams: ranked.map((e) => ({
      team: e.team,
      rank: e.rank,
      certificate: judged.certificateFor(e.rank, ranked.length, thresholds),
    })),
  }
}

module.exports = { printData, canPrint, setTemplate, MAX_TEMPLATE }
