/// <reference path="../../pb_data/types.d.ts" />

// M6: live competition data for public displays. See docs/specifications/M6-live.md.
//
// Public endpoints never expose restricted records (team contacts, members, score values of
// unpublished results). They return a purpose-built view: the schedule with a coarse game
// state, and only the rankings a manager has published.

const PUBLIC_EVENT_STATUSES = ['published', 'archived']

// ---------------------------------------------------------------------------
// Revisions (realtime change signal)
// ---------------------------------------------------------------------------

function findOne(app, collection, filter, params) {
  const found = app.findRecordsByFilter(collection, filter, '', 1, 0, params)
  return found.length ? found[0] : null
}

function findById(app, collection, id) {
  if (!id) return null
  try {
    return app.findRecordById(collection, id)
  } catch (_) {
    return null
  }
}

/** Event id a changed record belongs to, or "" (e.g. a template category). */
function eventOf(app, collection, record) {
  switch (collection) {
    case 'events':
      return record.id
    case 'categories':
    case 'teams':
    case 'tables':
    case 'competition_days':
    case 'schedule_blocks':
    case 'schedule_columns':
      return record.getString('event')
    case 'rounds':
    case 'ranking_snapshots': {
      const category = findById(app, 'categories', record.getString('category'))
      return category ? category.getString('event') : ''
    }
    case 'parts_check_tables': {
      const block = findById(app, 'schedule_blocks', record.getString('block'))
      return block ? block.getString('event') : ''
    }
    case 'robot_checks':
    case 'robot_check_tables':
    case 'round_files':
    case 'round_phases': {
      const round = findById(app, 'rounds', record.getString('round'))
      const category = round ? findById(app, 'categories', round.getString('category')) : null
      return category ? category.getString('event') : ''
    }
    case 'games': {
      const team = findById(app, 'teams', record.getString('team'))
      return team ? team.getString('event') : ''
    }
    case 'score_sheets': {
      const game = findById(app, 'games', record.getString('game'))
      const team = game ? findById(app, 'teams', game.getString('team')) : null
      return team ? team.getString('event') : ''
    }
    default:
      return ''
  }
}

/** Increments the event's revision; realtime subscribers are notified by the save. */
function bump(app, eventId) {
  if (!eventId || !findById(app, 'events', eventId)) return
  let record = findOne(app, 'live_revisions', 'event = {:event}', { event: eventId })
  if (!record) {
    record = new Record(app.findCollectionByNameOrId('live_revisions'))
    record.set('event', eventId)
  }
  record.set('revision', record.getInt('revision') + 1)
  app.save(record)
}

/** Called from record hooks. Never fails the original request. */
function touch(app, collection, record) {
  try {
    bump(app, eventOf(app, collection, record))
  } catch (err) {
    console.log(`[live] revision update failed for ${collection}/${record.id}: ${err}`)
  }
}

function revision(app, eventId) {
  const record = findOne(app, 'live_revisions', 'event = {:event}', { event: eventId })
  return record ? record.getInt('revision') : 0
}

// ---------------------------------------------------------------------------
// Public payloads
// ---------------------------------------------------------------------------

function publicEventRecord(app, eventId) {
  const event = findById(app, 'events', eventId)
  if (!event || PUBLIC_EVENT_STATUSES.indexOf(event.getString('status')) < 0) {
    throw new NotFoundError('The event was not found.', {
      _error: new ValidationError('event_not_found', 'The event was not found.'),
    })
  }
  return event
}

function serializeEvent(event) {
  return {
    id: event.id,
    name: event.getString('name'),
    season: event.getInt('season'),
    venue: event.getString('venue'),
    description: event.getString('description'),
    status: event.getString('status'),
    // Run times as seconds only instead of minutes:seconds.
    time_seconds_only: event.getBool('time_seconds_only'),
  }
}

function serializeDays(app, eventId) {
  return app
    .findRecordsByFilter('competition_days', 'event = {:e}', 'date', 0, 0, { e: eventId })
    .map((d) => ({
      id: d.id,
      date: d.getString('date'),
      label: d.getString('label'),
      ...require(`${__hooks}/lib/planner.js`).dayWindow(d),
    }))
}

function hasRanking(category) {
  // M12: head-to-head standings need no configuration.
  if (require(`${__hooks}/lib/head_to_head.js`).isHeadToHead(category)) return true
  const raw = category.getString('ranking')
  return !!raw && raw !== 'null'
}

/** What the public may see of a category's results (M6-03, M6-10). */
function publication(app, category) {
  const snapshot = findById(app, 'ranking_snapshots', category.getString('published_snapshot'))
  return {
    // M13-13: a judged category's ranking stays private until the head judge publishes it.
    live:
      category.getBool('public_live') &&
      hasRanking(category) &&
      require(`${__hooks}/lib/head_to_head.js`).formatOf(category) !== 'judged',
    official: snapshot
      ? {
          id: snapshot.id,
          title: snapshot.getString('title'),
          created: snapshot.getString('created'),
          published_at: category.getString('results_published_at'),
        }
      : null,
  }
}

/** Coarse state of a game, safe to show before results are published (M6-04, M6-08). */
function gameState(game, sheet) {
  if (game.getString('status') !== 'scheduled') return 'done'
  const status = sheet ? sheet.getString('status') : ''
  if (status === 'submitted') return 'in_review'
  if (status === 'draft' || status === 'rejected') return 'scoring'
  return 'upcoming'
}

/**
 * M12-15: the complete matches of a head-to-head game still being scored (draft or in review):
 * each match's ball scores and winner, and the wins so far. Null when nothing is complete yet or
 * the category's live results are not public.
 */
function liveMatches(category, round, sheet, showsLive) {
  if (!category || !sheet || !showsLive(category.id)) return null
  const status = sheet.getString('status')
  if (status !== 'draft' && status !== 'submitted' && status !== 'rejected') return null
  let values
  try {
    values = JSON.parse(sheet.getString('values') || 'null')
  } catch (_) {
    return null
  }
  if (!values || typeof values !== 'object') return null
  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  let result
  try {
    result = h2h.evaluate(category, round, values, 'draft')
  } catch (_) {
    return null
  }
  // A tie-break game (M12-19) has additional matches only.
  const played = h2h.isTiebreak(round) ? result.extra || [] : result.matches
  if (!played.some((m) => m.complete)) return null
  return {
    matches: played.map((m) => (m.complete ? { score: m.score, winner: m.winner } : null)),
    wins: result.wins,
  }
}

function teamInfo(team) {
  return {
    id: team.id,
    name: team.getString('name'),
    organization: team.getString('organization'),
    country: team.getString('country'),
  }
}

/** GET /api/public/events: events whose live pages are public. */
function listEvents(app) {
  return app
    .findRecordsByFilter(
      'events',
      'status = "published" || status = "archived"',
      '-season,name',
      0,
      0,
    )
    .map((event) => ({ ...serializeEvent(event), days: serializeDays(app, event.id) }))
}

/**
 * GET /api/public/events/{id}: event, days, categories with their publication state, tables,
 * rounds and every game of an approved team with its state (schedule and progress).
 */
function eventPayload(app, eventId) {
  const event = publicEventRecord(app, eventId)
  // Before the data: a change meanwhile must not make old data look current.
  const shown = revision(app, eventId)
  const params = { e: eventId }
  const categories = app.findRecordsByFilter('categories', 'event = {:e}', 'name', 0, 0, params)
  const tables = app.findRecordsByFilter(
    'tables',
    'event = {:e} && active = true',
    'position,name',
    0,
    0,
    params,
  )
  const rounds = app.findRecordsByFilter(
    'rounds',
    'category.event = {:e}',
    'position,key',
    0,
    0,
    params,
  )
  const teams = app.findRecordsByFilter(
    'teams',
    'event = {:e} && status = "approved"',
    'name',
    0,
    0,
    params,
  )
  const teamById = {}
  teams.forEach((t) => (teamById[t.id] = t))
  const roundById = {}
  rounds.forEach((r) => (roundById[r.id] = r))
  const sheetByGame = {}
  app
    .findRecordsByFilter('score_sheets', 'game.team.event = {:e}', '', 0, 0, params)
    .forEach((s) => (sheetByGame[s.getString('game')] = s))

  // M12-15: the match-by-match score of a head-to-head game in play, where live results are public.
  const categoryById = {}
  categories.forEach((c) => (categoryById[c.id] = c))
  const liveShown = {}
  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  const showsLive = (categoryId) => {
    if (!(categoryId in liveShown)) {
      const c = categoryById[categoryId]
      liveShown[categoryId] = !!c && h2h.isHeadToHead(c) && publication(app, c).live
    }
    return liveShown[categoryId]
  }

  const games = []
  app.findRecordsByFilter('games', 'team.event = {:e}', '', 0, 0, params).forEach((game) => {
    const team = teamById[game.getString('team')]
    const round = roundById[game.getString('round')]
    if (!team || !round) return
    const opponent = teamById[game.getString('opponent')]
    games.push({
      id: game.id,
      category: round.getString('category'),
      round: round.id,
      team: teamInfo(team),
      // M12: the second team of a head-to-head game, and its result once final.
      opponent: opponent ? teamInfo(opponent) : null,
      result:
        opponent && game.getString('status') === 'completed'
          ? JSON.parse(game.getString('result') || 'null')
          : null,
      table: game.getString('table'),
      sequence: game.getInt('sequence'),
      attempt: game.getInt('attempt') || 1,
      state: gameState(game, sheetByGame[game.id]),
      live:
        opponent && game.getString('status') === 'scheduled'
          ? liveMatches(
              categoryById[round.getString('category')],
              round,
              sheetByGame[game.id],
              showsLive,
            )
          : null,
    })
  })

  return {
    revision: shown,
    event: serializeEvent(event),
    days: serializeDays(app, eventId),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.getString('name'),
      code: c.getString('code'),
      format: require(`${__hooks}/lib/head_to_head.js`).formatOf(c),
      ...publication(app, c),
    })),
    tables: tables.map((t) => ({ id: t.id, name: t.getString('name') })),
    rounds: rounds.map((r) => ({
      id: r.id,
      category: r.getString('category'),
      key: r.getString('key'),
      name: r.getString('name'),
      position: r.getInt('position'),
      day: r.getString('day'),
    })),
    games,
    // Timetable (M4-14-26): round phases and public blocks only.
    planner: require(`${__hooks}/lib/planner.js`).payload(app, eventId, false),
  }
}

/**
 * GET /api/public/categories/{id}/ranking: the published official ranking (a snapshot, never
 * changed by later corrections) and, if enabled, the live ranking from finalized scores.
 */
function rankingPayload(app, categoryId) {
  const category = findById(app, 'categories', categoryId)
  if (!category || !category.getString('event')) {
    throw new NotFoundError('The category was not found.', {
      _error: new ValidationError('category_not_found', 'The category was not found.'),
    })
  }
  const eventId = category.getString('event')
  publicEventRecord(app, eventId)
  // Before the data: a change meanwhile must not make old data look current.
  const shown = revision(app, eventId)
  const pub = publication(app, category)

  let official = null
  if (pub.official) {
    const snapshot = app.findRecordById('ranking_snapshots', pub.official.id)
    official = {
      ...pub.official,
      kind: snapshot.getString('kind') || 'ranking',
      fingerprint: snapshot.getString('fingerprint'),
      config: JSON.parse(snapshot.getString('config')),
      result: JSON.parse(snapshot.getString('result')),
    }
    if (require(`${__hooks}/lib/head_to_head.js`).formatOf(category) === 'judged') {
      official.result = withoutCorrections(official.result)
    }
  }

  // Progress of the category's approved teams (M6-02, M6-08).
  const approved = {}
  app
    .findRecordsByFilter('teams', 'category = {:c} && status = "approved"', '', 0, 0, {
      c: categoryId,
    })
    .forEach((t) => (approved[t.id] = true))
  const sheetByGame = {}
  app
    .findRecordsByFilter('score_sheets', 'game.team.category = {:c}', '', 0, 0, { c: categoryId })
    .forEach((s) => (sheetByGame[s.getString('game')] = s))
  const progress = { total: 0, done: 0, in_review: 0 }
  app
    .findRecordsByFilter('games', 'team.category = {:c}', '', 0, 0, { c: categoryId })
    .forEach((game) => {
      if (!approved[game.getString('team')]) return
      const state = gameState(game, sheetByGame[game.id])
      progress.total++
      if (state === 'done') progress.done++
      if (state === 'in_review') progress.in_review++
    })

  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  let live = null
  if (pub.live && h2h.isHeadToHead(category)) {
    // M12-14: standings; only the result is public, not the sheets.
    const s = h2h.standings(app, category)
    live = { config: s.config, result: s.result }
  } else if (pub.live) {
    const engine = require(`${__hooks}/lib/ranking-engine.js`)
    const ranking = require(`${__hooks}/lib/ranking.js`)
    // With the event's time precision (M10-20), which the shown times follow too.
    const config = ranking.effectiveConfig(app, category, JSON.parse(category.getString('ranking')))
    const inputs = ranking.loadInputs(app, categoryId)
    // Only the ranking is public; inputs (game records) stay private.
    live = { config, result: engine.rank(engine.compileRankingConfig(config), inputs) }
  }

  // Organization and country of every ranked team (also withdrawn ones in old snapshots).
  const teams = {}
  const ids = {}
  ;[official, live].forEach((r) => r && r.result.entries.forEach((e) => (ids[e.team] = true)))
  Object.keys(ids).forEach((id) => {
    const team = findById(app, 'teams', id)
    if (team) teams[id] = teamInfo(team)
  })

  return {
    revision: shown,
    category: {
      id: category.id,
      name: category.getString('name'),
      code: category.getString('code'),
      event: eventId,
      format: h2h.formatOf(category),
    },
    official,
    live,
    progress,
    teams,
    // M12-14: the results grid of a head-to-head category.
    games: h2h.isHeadToHead(category) ? h2h.gameRows(app, category.id).map(publicGameRow) : [],
  }
}

// ---------------------------------------------------------------------------
// Payload cache
// ---------------------------------------------------------------------------
// After every change all viewers load the same payloads at once. They are built once per revision
// and kept as text, shared by all hook runtimes (docs/operations/load-testing.md).

/** Bounds how long a payload could be outdated if a change ever failed to raise the revision. */
const CACHE_MS = 60 * 1000

/** The payload stored for this version of the event, or a new one from `build`. */
function cachedJson(app, key, version, build) {
  const store = app.store()
  const head = `${version}\n`
  const hit = store.get(key)
  if (hit && hit.indexOf(head) === 0) {
    const body = hit.indexOf('\n', head.length)
    if (Number(hit.slice(head.length, body)) > Date.now()) return hit.slice(body + 1)
  }
  const json = JSON.stringify(build())
  store.set(key, `${head}${Date.now() + CACHE_MS}\n${json}`)
  return json
}

/**
 * When a head-to-head sheet of the event was last saved. The public event shows the matches of
 * drafts (M12-15), and saving a draft does not raise the revision.
 */
function lastHeadToHeadSave(app, eventId) {
  const found = app.findRecordsByFilter(
    'score_sheets',
    'game.team.event = {:e} && game.opponent != ""',
    '-updated',
    1,
    0,
    { e: eventId },
  )
  return found.length ? found[0].getString('updated') : ''
}

/** eventPayload() as JSON text. Whether the event is public is checked on every request. */
function eventJson(app, eventId) {
  publicEventRecord(app, eventId)
  const version = `${revision(app, eventId)} ${lastHeadToHeadSave(app, eventId)}`
  return cachedJson(app, `live:event:${eventId}`, version, () => eventPayload(app, eventId))
}

/** rankingPayload() as JSON text. Whether the event is public is checked on every request. */
function rankingJson(app, categoryId) {
  const category = findById(app, 'categories', categoryId)
  const eventId = category ? category.getString('event') : ''
  // Refused there, with the reason.
  if (!eventId) return JSON.stringify(rankingPayload(app, categoryId))
  publicEventRecord(app, eventId)
  return cachedJson(app, `live:ranking:${categoryId}`, String(revision(app, eventId)), () =>
    rankingPayload(app, categoryId),
  )
}

/**
 * M15-10: a judged ranking for the public: places and totals only. The average of the visits or
 * the results per round would show whose score the judges corrected.
 */
function withoutCorrections(result) {
  return Object.assign({}, result, {
    keys: result.keys.slice(0, 1),
    entries: result.entries.map((e) =>
      Object.assign({}, e, {
        values: e.values.slice(0, 1),
        decidedBy: e.decidedBy === 0 ? 0 : null,
        results: {},
      }),
    ),
  })
}

/** A head-to-head game for the public: who played, when, and the result once final. */
function publicGameRow(row) {
  return {
    id: row.id,
    round: row.round,
    team: row.team,
    opponent: row.opponent,
    table: row.table,
    sequence: row.sequence,
    state:
      row.status !== 'scheduled'
        ? 'done'
        : row.sheet === 'submitted'
          ? 'in_review'
          : row.sheet
            ? 'scoring'
            : 'upcoming',
    result: row.status === 'completed' ? row.result : null,
  }
}

/**
 * GET /api/public/game-rules/{id}/preview: the active score sheet of a game rule whose public
 * preview is on, shared by link. Not bound to an event: template categories have it too, and the
 * switch alone decides. Only the definition: no scores or teams. The event is named only while
 * it is public.
 */
function previewPayload(app, ruleId) {
  const notFound = () =>
    new NotFoundError('The score sheet preview was not found.', {
      _error: new ValidationError('preview_not_found', 'The score sheet preview was not found.'),
    })
  const rule = findById(app, 'game_rules', ruleId)
  if (!rule || !rule.getBool('public_preview')) throw notFound()
  const category = findById(app, 'categories', rule.getString('category'))
  if (!category) throw notFound()
  const event = findById(app, 'events', category.getString('event'))
  const eventPublic = !!event && PUBLIC_EVENT_STATUSES.indexOf(event.getString('status')) >= 0
  const ruleset = require(`${__hooks}/lib/rulesets.js`).activeRuleset(app, rule.id)
  if (!ruleset) throw notFound()
  return {
    event: eventPublic ? serializeEvent(event) : null,
    category: {
      id: category.id,
      name: category.getString('name'),
      code: category.getString('code'),
    },
    game_rule: {
      id: rule.id,
      name: rule.getString('name'),
      description: rule.getString('description'),
    },
    ruleset: {
      version: ruleset.getInt('version'),
      definition: JSON.parse(ruleset.getString('definition')),
    },
  }
}

// ---------------------------------------------------------------------------
// Publication (M6-10)
// ---------------------------------------------------------------------------

/** The official snapshot must be one of the category's own snapshots. */
function validatePublication(app, category) {
  const id = category.getString('published_snapshot')
  if (!id) return
  const snapshot = findById(app, 'ranking_snapshots', id)
  if (!snapshot || snapshot.getString('category') !== category.id) {
    require(`${__hooks}/lib/errors.js`).fieldError(
      'published_snapshot',
      'invalid_snapshot',
      'Choose a ranking snapshot of this category.',
    )
  }
}

/**
 * Publication timestamps are set by the server only: when the official snapshot changes on an
 * update request, `results_published_at/by` record when and by whom.
 */
function stampPublication(record, auth, original) {
  const before = original ? original.getString('published_snapshot') : ''
  const after = record.getString('published_snapshot')
  if (before === after && original) {
    record.set('results_published_at', original.get('results_published_at'))
    record.set('results_published_by', original.getString('results_published_by'))
    return
  }
  if (after) {
    record.set('results_published_at', new DateTime())
    record.set('results_published_by', auth && !auth.isSuperuser() ? auth.id : '')
  } else {
    record.set('results_published_at', '')
    record.set('results_published_by', '')
  }
}

module.exports = {
  touch,
  bump,
  revision,
  listEvents,
  eventJson,
  rankingJson,
  previewPayload,
  validatePublication,
  stampPublication,
}
