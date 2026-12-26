/// <reference path="../../pb_data/types.d.ts" />

// M5: judge score sheets. A game has at most one score sheet:
//
//   (none) → draft → submitted → finalized
//                 ↖ rejected ↙
//
// A mulligan (M9-A) sends a sheet in any status back to an empty draft: after a catastrophic
// failure, a head judge lets the team re-run and the table judge scores the re-run.
//
// Judges edit drafts (and rejected sheets) of the games on their table. Head judges and event
// managers ("reviewers") approve or reject submitted sheets; approval copies the result into the
// game, which then feeds the ranking. Finalized results only change through a correction with a
// reason. Every submission, review and correction is written to `score_audit`.

const OUTCOMES = ['completed', 'disqualified', 'absent']
const EDITABLE = ['draft', 'rejected']

function access() {
  return require(`${__hooks}/lib/access.js`)
}

/** M12: head-to-head helpers (format, configuration, match engine). */
function h2h() {
  return require(`${__hooks}/lib/head_to_head.js`)
}

function parseJson(raw, fallback) {
  if (!raw || raw === 'null') return fallback
  try {
    return JSON.parse(raw)
  } catch (_) {
    return fallback
  }
}

function findOne(app, collection, filter, params) {
  const found = app.findRecordsByFilter(collection, filter, '', 1, 0, params)
  return found.length ? found[0] : null
}

function badRequest(field, code, message) {
  require(`${__hooks}/lib/errors.js`).fieldError(field, code, message)
}

/**
 * 409 with the sheet's current status as `data.status.code`, so clients can tell why, and the
 * reason as `data._error` (a message code the web app translates).
 */
function conflict(message, status, code) {
  throw new ApiError(409, message, {
    status: new ValidationError(status || 'none', message),
    _error: new ValidationError(code || `sheet_${status || 'none'}`, message),
  })
}

/** The game with everything needed to identify it at the table (M5-03). */
function loadContext(app, gameId) {
  let game
  try {
    game = app.findRecordById('games', gameId)
  } catch (_) {
    throw new NotFoundError('The game was not found.', {
      _error: new ValidationError('game_not_found', 'The game was not found.'),
    })
  }
  const round = app.findRecordById('rounds', game.getString('round'))
  const category = app.findRecordById('categories', round.getString('category'))
  const event = app.findRecordById('events', category.getString('event'))
  const team = app.findRecordById('teams', game.getString('team'))
  const opponentId = game.getString('opponent')
  const opponent = opponentId ? app.findRecordById('teams', opponentId) : null
  const tableId = game.getString('table')
  const table = tableId ? app.findRecordById('tables', tableId) : null
  const dayId = round.getString('day')
  let day = null
  if (dayId) {
    try {
      day = app.findRecordById('competition_days', dayId)
    } catch (_) {
      day = null
    }
  }
  const headToHead = h2h().isHeadToHead(category)
  // M13: a judging group's visit to a team's booth.
  const judged = h2h().formatOf(category) === 'judged'
  return { game, round, category, event, team, opponent, table, day, headToHead, judged }
}

function permissions(app, auth, ctx) {
  const a = access()
  const eventId = ctx.event.id
  const verified = a.isVerifiedUser(auth)
  const reviewer =
    verified &&
    (a.isAdmin(app, auth) || a.hasEventRole(app, auth, eventId, ['head_judge', 'event_manager']))
  // The judges of the game's table, and those assigned to the game itself (M14).
  const tableJudge =
    verified &&
    require(`${__hooks}/lib/schedule.js`).gameJudges(app, ctx.game, ctx.table).indexOf(auth.id) !==
      -1 &&
    a.hasEventRole(app, auth, eventId, ['judge', 'head_judge'])
  const archived = ctx.event.getString('status') === 'archived'
  return {
    canView: reviewer || tableJudge,
    canScore: !archived && (reviewer || tableJudge),
    canReview: !archived && reviewer,
    tableJudge,
  }
}

function requireView(app, auth, ctx) {
  const p = permissions(app, auth, ctx)
  if (!p.canView)
    throw new ForbiddenError('This game is not assigned to you.', {
      _error: new ValidationError('game_not_assigned', 'This game is not assigned to you.'),
    })
  return p
}

function sheetFor(app, gameId) {
  return findOne(app, 'score_sheets', 'game = {:game}', { game: gameId })
}

/** Plain snapshot of the scored fields (audit `before`/`after`). */
function snapshot(record) {
  if (!record) return null
  const points = record.get('points')
  return {
    outcome: record.getString('outcome') || record.getString('status'),
    values: parseJson(record.getString('values'), {}),
    time_ms: record.getInt('time_ms'),
    points: points === null || points === undefined ? null : record.getFloat('points'),
    ruleset: record.getString('ruleset'),
    // M12: a head-to-head game's result (games only).
    ...(record.collection().name === 'games' && record.getString('opponent')
      ? { result: parseJson(record.getString('result'), null) }
      : {}),
  }
}

function userName(app, id, cache) {
  if (!id) return ''
  if (cache && id in cache) return cache[id]
  let name = ''
  try {
    const user = app.findRecordById('users', id)
    name = user.getString('name') || 'Unnamed user'
  } catch (_) {
    name = 'Deleted user'
  }
  if (cache) cache[id] = name
  return name
}

function serializeSheet(app, sheet) {
  if (!sheet) return null
  const names = {}
  return {
    id: sheet.id,
    status: sheet.getString('status'),
    outcome: sheet.getString('outcome'),
    ruleset: sheet.getString('ruleset'),
    values: parseJson(sheet.getString('values'), {}),
    time_ms: sheet.getInt('time_ms'),
    points: sheet.getFloat('points'),
    client_saved_at: sheet.getInt('client_saved_at'),
    judge: { id: sheet.getString('judge'), name: userName(app, sheet.getString('judge'), names) },
    submitted_at: sheet.getString('submitted_at'),
    submitted_by: {
      id: sheet.getString('submitted_by'),
      name: userName(app, sheet.getString('submitted_by'), names),
    },
    reviewed_at: sheet.getString('reviewed_at'),
    reviewed_by: {
      id: sheet.getString('reviewed_by'),
      name: userName(app, sheet.getString('reviewed_by'), names),
    },
    review_note: sheet.getString('review_note'),
    corrections: sheet.getInt('corrections'),
    mulligans: sheet.getInt('mulligans'),
    mulligan_reason: sheet.getString('mulligan_reason'),
    mulligan_at: sheet.getString('mulligan_at'),
    mulligan_by: {
      id: sheet.getString('mulligan_by'),
      name: userName(app, sheet.getString('mulligan_by'), names),
    },
    // M10-06: the team's sign-off of the verdict.
    team_confirmed_at: sheet.getString('team_confirmed_at'),
    team_refused_at: sheet.getString('team_refused_at'),
    team_refusal_reason: sheet.getString('team_refusal_reason'),
    // M12-12: the opponent's sign-off of a head-to-head game.
    opponent_confirmed_at: sheet.getString('opponent_confirmed_at'),
    opponent_refused_at: sheet.getString('opponent_refused_at'),
    opponent_refusal_reason: sheet.getString('opponent_refusal_reason'),
    // M13-06: the judges' note for the deliberation (staff only).
    comment: sheet.getString('comment'),
    // M13-16: the special awards the group nominates the team for.
    nominations: parseJson(sheet.getString('nominations'), null) || [],
    updated: sheet.getString('updated'),
  }
}

function history(app, gameId) {
  const names = {}
  return app
    .findRecordsByFilter('score_audit', 'game = {:game}', '-created', 0, 0, { game: gameId })
    .map((entry) => ({
      id: entry.id,
      action: entry.getString('action'),
      actor: { id: entry.getString('actor'), name: userName(app, entry.getString('actor'), names) },
      reason: entry.getString('reason'),
      before: parseJson(entry.getString('before'), null),
      after: parseJson(entry.getString('after'), null),
      created: entry.getString('created'),
    }))
}

/**
 * The ruleset a sheet is scored with: the pinned version, else the active version of the
 * round's game rule.
 */
function rulesetFor(app, ctx, sheet) {
  const pinned = sheet && sheet.getString('ruleset')
  if (pinned) return app.findRecordById('rulesets', pinned)
  const rulesets = require(`${__hooks}/lib/rulesets.js`)
  // M13-15: a team of a mixed category is graded on its own age group's sheet.
  const own = ctx.team && ctx.judged ? ctx.team.getString('game_rule') : ''
  const ownRuleset = own ? rulesets.activeRuleset(app, own) : null
  return ownRuleset || rulesets.activeRulesetForRound(app, ctx.round)
}

/** The game a version belongs to; null when its category plays only one game. */
function gameRuleInfo(app, id) {
  if (!id) return null
  try {
    const rule = app.findRecordById('game_rules', id)
    const games = require(`${__hooks}/lib/rulesets.js`).gameRules(app, rule.getString('category'))
    if (games.length < 2) return null
    return { id: rule.id, key: rule.getString('key'), name: rule.getString('name') }
  } catch (_) {
    return null
  }
}

function teamRef(team) {
  return team
    ? {
        id: team.id,
        name: team.getString('name'),
        organization: team.getString('organization'),
        country: team.getString('country'),
      }
    : null
}

function serializeContext(ctx) {
  const { game, round, category, event, team, opponent, table, day } = ctx
  return {
    game: {
      id: game.id,
      status: game.getString('status'),
      attempt: game.getInt('attempt'),
      sequence: game.getInt('sequence'),
      points: game.getFloat('points'),
      time_ms: game.getInt('time_ms'),
      program_name: game.getString('program_name'),
      result: parseJson(game.getString('result'), null),
      updated: game.getString('updated'),
    },
    team: teamRef(team),
    // M12: the second team of a head-to-head game.
    opponent: teamRef(opponent),
    round: {
      id: round.id,
      key: round.getString('key'),
      name: round.getString('name'),
      position: round.getInt('position'),
      testing_minutes: round.getInt('testing_minutes'),
      scoring_minutes: round.getInt('scoring_minutes'),
    },
    category: {
      id: category.id,
      name: category.getString('name'),
      code: category.getString('code'),
      format: h2h().formatOf(category),
      // M13-16: the special awards judges can nominate the team for.
      awards: ctx.judged ? require(`${__hooks}/lib/judged.js`).awardsOf(category) : [],
    },
    event: {
      id: event.id,
      name: event.getString('name'),
      status: event.getString('status'),
      // Decimals of run times (M10-19).
      time_decimals: event.getInt('time_decimals'),
      // Run times as seconds only instead of minutes:seconds.
      time_seconds_only: event.getBool('time_seconds_only'),
      // Whether a team may refuse to confirm a score sheet (M10-06).
      allow_team_refusal: event.getBool('allow_team_refusal'),
    },
    table: table ? { id: table.id, name: table.getString('name') } : null,
    day: day ? { id: day.id, date: day.getString('date'), label: day.getString('label') } : null,
  }
}

/** M15-17: whether times decide anything in the category's ranking. */
function ranksTime(category) {
  if (h2h().formatOf(category) !== 'runs') return false
  const config = parseJson(category.getString('ranking'), null)
  const keys = config && config.ranking && config.ranking.keys
  return Array.isArray(keys) && keys.some((k) => k.field === 'time')
}

/** Everything the score sheet page needs (GET /api/games/{id}/sheet). */
function sheetPayload(app, auth, gameId) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  const sheet = sheetFor(app, gameId)
  const ruleset = ctx.headToHead ? null : rulesetFor(app, ctx, sheet)
  const status = sheet ? sheet.getString('status') : ''
  return {
    ...serializeContext(ctx),
    // M12: the rules a head-to-head sheet is scored with, and the decisive cases (rule §12).
    head_to_head: ctx.headToHead
      ? {
          config: h2h().configOf(ctx.category),
          cases: require(`${__hooks}/lib/match-engine.js`).DECISIVE_CASES,
          // M12-18: a knock-out game needs a winner; additional matches may decide it.
          knockout: h2h().isKnockout(ctx.round),
          // M12-19: a tie-break game: additional matches until one team has two more wins.
          tiebreak: h2h().isTiebreak(ctx.round),
        }
      : null,
    // M15-17: whether a missing time matters for the ranking.
    ranks_time: ranksTime(ctx.category),
    // M10-B: robot check state, why scoring is locked, and the round file once it is shown.
    ...require(`${__hooks}/lib/checks.js`).rowState(app, auth, ctx.round, ctx.event, ctx.game, {}),
    ruleset: ruleset
      ? {
          id: ruleset.id,
          version: ruleset.getInt('version'),
          game_rule: gameRuleInfo(app, ruleset.getString('game_rule')),
          definition: parseJson(ruleset.getString('definition'), null),
        }
      : null,
    sheet: serializeSheet(app, sheet),
    history: history(app, gameId),
    permissions: {
      canEdit: p.canScore && (!sheet || EDITABLE.includes(status)),
      canReview: p.canReview && status === 'submitted',
      canCorrect: p.canReview && status === 'finalized',
      canMulligan: p.canReview && !!sheet,
    },
  }
}

/** Reads and normalizes the scored fields of a request body. */
function readInput(body, ctx) {
  const outcome = body.outcome === undefined ? 'completed' : body.outcome
  if (!OUTCOMES.includes(outcome)) {
    badRequest('outcome', 'invalid_outcome', 'Choose completed, disqualified or absent.')
  }
  const values = body.values === undefined || body.values === null ? {} : body.values
  if (typeof values !== 'object' || Array.isArray(values)) {
    badRequest('values', 'invalid_type', 'Score values must be an object.')
  }
  const time = body.time_ms === undefined || body.time_ms === null ? 0 : Number(body.time_ms)
  if (!Number.isFinite(time) || time < 0) {
    badRequest('time_ms', 'invalid_time', 'The time must be zero or positive.')
  }
  const points =
    body.points === undefined || body.points === null || body.points === ''
      ? null
      : Number(body.points)
  if (points !== null && !Number.isFinite(points)) {
    badRequest('points', 'invalid_type', 'Points must be a number.')
  }
  const team = body.team_confirmation
  if (
    team !== undefined &&
    team !== null &&
    team !== '' &&
    team !== 'confirmed' &&
    team !== 'refused'
  ) {
    badRequest('team_confirmation', 'invalid_value', 'Use confirmed or refused.')
  }
  const opponent = body.opponent_confirmation
  if (
    opponent !== undefined &&
    opponent !== null &&
    opponent !== '' &&
    opponent !== 'confirmed' &&
    opponent !== 'refused'
  ) {
    badRequest('opponent_confirmation', 'invalid_value', 'Use confirmed or refused.')
  }
  if (body.comment !== undefined && body.comment !== null && typeof body.comment !== 'string') {
    badRequest('comment', 'invalid_type', 'The comment must be text.')
  }
  const comment = typeof body.comment === 'string' ? body.comment.trim() : null
  if (comment !== null && comment.length > 2000) {
    badRequest('comment', 'too_long', 'The comment can have at most 2000 characters.')
  }
  const nominations = readNominations(body.nominations, ctx)
  const savedAt = Number(body.client_saved_at || 0)
  const mulligans =
    body.mulligans === undefined || body.mulligans === null ? null : Number(body.mulligans)
  const known = Array.isArray(body.known_versions)
    ? body.known_versions.map(Number).filter((v) => Number.isFinite(v))
    : null
  return {
    // M15-01: the versions of the sheet the device has seen or sent, or null (older apps).
    known,
    // The number of mulligans the device knew when the draft was made (M9-04), or null.
    mulligans: Number.isFinite(mulligans) ? mulligans : null,
    outcome,
    values,
    time_ms: Math.round(time),
    points,
    team_confirmation: team || '',
    refusal_reason: typeof body.refusal_reason === 'string' ? body.refusal_reason.trim() : '',
    opponent_confirmation: opponent || '',
    opponent_refusal_reason:
      typeof body.opponent_refusal_reason === 'string' ? body.opponent_refusal_reason.trim() : '',
    client_saved_at: Number.isFinite(savedAt) && savedAt > 0 ? Math.round(savedAt) : 0,
    // M13-06: null keeps the stored comment.
    comment,
    // M13-16: null keeps the stored nominations.
    nominations,
  }
}

/**
 * M13-16: the special awards the visiting group nominates the team for: keys of the category's
 * awards, each once. Undefined or null keeps the stored nominations.
 */
function readNominations(raw, ctx) {
  if (raw === undefined || raw === null) return null
  if (!Array.isArray(raw) || raw.some((k) => typeof k !== 'string')) {
    badRequest('nominations', 'invalid_type', 'Nominations are a list of award keys.')
  }
  if (!ctx || !ctx.judged) {
    if (!raw.length) return null
    badRequest('nominations', 'not_judged', 'Only judged categories have special awards.')
  }
  const keys = require(`${__hooks}/lib/judged.js`)
    .awardsOf(ctx.category)
    .map((a) => a.key)
  const unique = []
  raw.forEach((k) => {
    if (!keys.includes(k)) {
      badRequest('nominations', 'invalid_award', 'Nominate for an award of this category.')
    }
    if (!unique.includes(k)) unique.push(k)
  })
  return unique
}

/**
 * Scores the input with the ruleset. In `final` mode an incomplete or invalid sheet is
 * rejected (M5-T09); drafts are stored as entered so offline changes are never lost.
 */
function score(ruleset, input, mode, ctx) {
  if (ctx && ctx.headToHead) return scoreHeadToHead(ctx, input, mode)
  if (input.outcome !== 'completed') return { points: null, values: {}, time_ms: 0 }
  if (!ruleset) {
    if (mode === 'final' && input.points === null) {
      badRequest('points', 'required', 'Enter the points of the game.')
    }
    return { points: input.points, values: {}, time_ms: input.time_ms }
  }
  const engine = require(`${__hooks}/lib/scoring-engine.js`)
  const compiled = engine.compileRuleset(parseJson(ruleset.getString('definition'), null))
  const result = engine.evaluate(compiled, input.values, {
    mode,
    // M15-03: a visit counts only with every grade.
    requireGrades: !!(ctx && ctx.judged),
  })
  if (mode === 'final' && !result.valid) {
    badRequest(
      'values',
      'invalid_score_sheet',
      result.issues
        .slice(0, 5)
        .map((i) => i.message)
        .join(' '),
    )
  }
  return { points: result.total, values: input.values, time_ms: input.time_ms }
}

/**
 * M12-09: a head-to-head sheet is always "completed"; forfeits, no-shows and failed robot checks
 * are decisive cases inside its values. A submitted sheet needs every match and both robot checks
 * (M12-11). Points stay empty: the game's result lives on the game.
 */
function scoreHeadToHead(ctx, input, mode) {
  if (input.outcome !== 'completed') {
    badRequest(
      'outcome',
      'head_to_head_outcome',
      'Record a forfeit (e.g. no-show or failed robot check) on the score sheet instead.',
    )
  }
  // By the round: a regular, knock-out (M12-18) or tie-break game (M12-19, no robot check).
  const result = h2h().evaluate(ctx.category, ctx.round, input.values, mode, {
    requireChecks: true,
  })
  if (mode === 'final' && !result.valid) {
    badRequest(
      'values',
      'invalid_score_sheet',
      result.issues
        .slice(0, 5)
        .map((i) => i.message)
        .join(' '),
    )
  }
  return { points: null, values: input.values, time_ms: 0 }
}

function applyInput(sheet, ruleset, input, scored, auth) {
  sheet.set('outcome', input.outcome)
  sheet.set('ruleset', ruleset ? ruleset.id : '')
  sheet.set('values', scored.values)
  sheet.set('time_ms', scored.time_ms)
  sheet.set('points', scored.points)
  if (input.client_saved_at) sheet.set('client_saved_at', input.client_saved_at)
  if (input.comment !== null) sheet.set('comment', input.comment)
  if (input.nominations !== null) sheet.set('nominations', input.nominations)
  if (auth && !auth.isSuperuser()) sheet.set('judge', auth.id)
}

function newSheet(app, gameId) {
  const sheet = new Record(app.findCollectionByNameOrId('score_sheets'))
  sheet.set('game', gameId)
  sheet.set('status', 'draft')
  sheet.set('corrections', 0)
  return sheet
}

function audit(app, gameId, action, auth, data) {
  const entry = new Record(app.findCollectionByNameOrId('score_audit'))
  entry.set('game', gameId)
  entry.set('action', action)
  if (auth && !auth.isSuperuser()) entry.set('actor', auth.id)
  entry.set('reason', data.reason || '')
  entry.set('before', data.before === undefined ? null : data.before)
  entry.set('after', data.after === undefined ? null : data.after)
  app.save(entry)
}

const STATUS_MESSAGES = {
  submitted: 'This score sheet was already submitted and is waiting for review.',
  finalized: 'This score is finalized. Only a head judge can correct it.',
}

/**
 * M15-01: another device stored a version this one has not seen. A change based on an older
 * version would overwrite it, so the app combines the two first.
 */
function changedElsewhere(sheet, input) {
  return !!input.known && input.known.indexOf(sheet.getInt('client_saved_at')) === -1
}

/** PUT /api/games/{id}/sheet: autosave of a draft (M5-09, M5-14). */
function saveDraft(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  if (!p.canScore)
    throw new BadRequestError('Archived events are read-only.', {
      _error: new ValidationError('event_archived', 'Archived events are read-only.'),
    })
  const input = readInput(body, ctx)
  let result = null
  // M15-01: reading and writing in one step, so of two devices saving at the same moment the second
  // one sees the first one's version.
  app.runInTransaction((tx) => {
    let sheet = sheetFor(tx, gameId)
    if (sheet && !EDITABLE.includes(sheet.getString('status'))) {
      // An outdated offline draft never overwrites a submitted or finalized score (M5-T15).
      conflict(STATUS_MESSAGES[sheet.getString('status')], sheet.getString('status'))
    }
    if (sheet && changedElsewhere(sheet, input)) {
      result = { sheet, stale: true }
      return
    }
    if (
      sheet &&
      !input.known &&
      input.client_saved_at &&
      input.client_saved_at < sheet.getInt('client_saved_at')
    ) {
      // A newer draft (e.g. from another device) is already stored.
      result = { sheet, stale: true }
      return
    }
    if (sheet && input.mulligans !== null && input.mulligans < sheet.getInt('mulligans')) {
      // The draft belongs to a run that was discarded by a mulligan (M9-04, M9-T04).
      result = { sheet, stale: true }
      return
    }
    if (!sheet) {
      // A sheet cannot be started while scoring is locked (M10-11, M10-12, M10-16).
      requireOpen(tx, ctx, input.outcome)
      sheet = newSheet(tx, gameId)
    }
    const ruleset = ctx.headToHead ? null : rulesetFor(tx, ctx, sheet)
    applyInput(sheet, ruleset, input, score(ruleset, input, 'draft', ctx), auth)
    sheet.set('status', 'draft')
    tx.save(sheet)
    result = { sheet, stale: false }
  })
  return { sheet: serializeSheet(app, result.sheet), stale: result.stale }
}

/** Scoring gates (M10-11, M10-12, M10-16) for the team and, head to head, the opponent. */
function requireOpen(app, ctx, outcome) {
  const checks = require(`${__hooks}/lib/checks.js`)
  checks.requireScoringOpen(app, ctx.round, ctx.team.id, outcome)
  if (ctx.opponent) checks.requireScoringOpen(app, ctx.round, ctx.opponent.id, outcome)
}

/**
 * The team's sign-off of the verdict (M10-06): a completed or disqualified run is submitted only
 * after the team confirmed it (slide to confirm), or, if the event allows refusals, with the
 * judge's note that the team refused and why. Absent teams cannot sign.
 */
function applyTeamSignOff(sheet, event, input, headToHead, judged) {
  clearTeamSignOff(sheet)
  // M13: teams do not see their grades, so nobody signs a judged visit.
  if (input.outcome === 'absent' || judged) return
  signOff(sheet, event, 'team', input.team_confirmation, input.refusal_reason, 'refusal', 'reason')
  // M12-12: both teams sign a head-to-head sheet (rule 7.8).
  if (headToHead) {
    signOff(
      sheet,
      event,
      'opponent',
      input.opponent_confirmation,
      input.opponent_refusal_reason,
      'opponent_refusal',
      'opponent_reason',
    )
  }
}

function signOff(sheet, event, prefix, confirmation, reason, refusalField, reasonField) {
  if (confirmation === 'confirmed') {
    sheet.set(`${prefix}_confirmed_at`, new DateTime())
    return
  }
  if (confirmation === 'refused') {
    if (!event.getBool('allow_team_refusal')) {
      badRequest(refusalField, 'not_allowed', 'This event does not allow teams to refuse.')
    }
    if (!reason) {
      badRequest(reasonField, 'required', 'Enter why the team refused to confirm.')
    }
    sheet.set(`${prefix}_refused_at`, new DateTime())
    sheet.set(`${prefix}_refusal_reason`, reason)
    return
  }
  badRequest(
    `${prefix}_confirmation`,
    'required',
    prefix === 'team'
      ? 'The team must confirm the score sheet first.'
      : 'The opponent must confirm the score sheet first.',
  )
}

function clearTeamSignOff(sheet) {
  for (const prefix of ['team', 'opponent']) {
    sheet.set(`${prefix}_confirmed_at`, '')
    sheet.set(`${prefix}_refused_at`, '')
    sheet.set(`${prefix}_refusal_reason`, '')
  }
}

/** POST /api/games/{id}/sheet/submit (M5-10). */
function submit(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  if (!p.canScore)
    throw new BadRequestError('Archived events are read-only.', {
      _error: new ValidationError('event_archived', 'Archived events are read-only.'),
    })
  const input = readInput(body, ctx)
  let result = null
  app.runInTransaction((tx) => {
    let sheet = sheetFor(tx, gameId)
    if (sheet && !EDITABLE.includes(sheet.getString('status'))) {
      conflict(STATUS_MESSAGES[sheet.getString('status')], sheet.getString('status'))
    }
    if (sheet && changedElsewhere(sheet, input)) {
      conflict(
        'Another device changed this score sheet. Check it and submit again.',
        sheet.getString('status'),
        'sheet_changed',
      )
    }
    // No submission while scoring is locked (M10-11, M10-12, M10-16).
    requireOpen(tx, ctx, input.outcome)
    if (!sheet) sheet = newSheet(tx, gameId)
    const ruleset = ctx.headToHead ? null : rulesetFor(tx, ctx, sheet)
    applyInput(sheet, ruleset, input, score(ruleset, input, 'final', ctx), auth)
    applyTeamSignOff(sheet, ctx.event, input, ctx.headToHead, ctx.judged)
    sheet.set('status', 'submitted')
    sheet.set('submitted_at', new DateTime())
    if (!auth.isSuperuser()) sheet.set('submitted_by', auth.id)
    tx.save(sheet)
    audit(tx, gameId, 'submitted', auth, { after: snapshot(sheet) })
    result = sheet
  })
  return { sheet: serializeSheet(app, result) }
}

/** Copies the sheet's result into the game (which recomputes points with the scoring engine). */
function applyToGame(app, game, sheet) {
  const outcome = sheet.getString('outcome')
  game.set('status', outcome)
  if (outcome === 'completed' && game.getString('opponent')) {
    // M12: the games hook computes the result from the values with the match engine.
    game.set('values', parseJson(sheet.getString('values'), {}))
  } else if (outcome === 'completed') {
    const rulesetId = sheet.getString('ruleset')
    game.set('ruleset', rulesetId)
    game.set('values', rulesetId ? parseJson(sheet.getString('values'), {}) : null)
    game.set('points', rulesetId ? 0 : sheet.getFloat('points'))
    game.set('time_ms', sheet.getInt('time_ms'))
  } else {
    game.set('ruleset', '')
    game.set('values', null)
    game.set('time_ms', 0)
  }
  app.save(game)
}

function requireReviewer(app, auth, ctx) {
  const p = requireView(app, auth, ctx)
  if (!p.canReview) {
    throw new ForbiddenError('Only head judges and event managers can review scores.', {
      _error: new ValidationError(
        'review_not_allowed',
        'Only head judges and event managers can review scores.',
      ),
    })
  }
}

/** POST /api/games/{id}/sheet/approve (M5-11, M5-T10). */
function approve(app, auth, gameId) {
  const ctx = loadContext(app, gameId)
  requireReviewer(app, auth, ctx)
  let result = null
  app.runInTransaction((tx) => {
    const sheet = sheetFor(tx, gameId)
    if (!sheet || sheet.getString('status') !== 'submitted') {
      conflict(
        'Only submitted score sheets can be approved.',
        sheet ? sheet.getString('status') : '',
        'approve_submitted_only',
      )
    }
    const game = tx.findRecordById('games', gameId)
    const before = snapshot(game)
    applyToGame(tx, game, sheet)
    sheet.set('status', 'finalized')
    sheet.set('reviewed_at', new DateTime())
    sheet.set('reviewed_by', auth.isSuperuser() ? '' : auth.id)
    sheet.set('review_note', '')
    tx.save(sheet)
    audit(tx, gameId, 'approved', auth, { before, after: snapshot(game) })
    result = sheet
  })
  return { sheet: serializeSheet(app, result) }
}

function requireReason(body) {
  const reason = String(body.reason || '').trim()
  if (!reason) badRequest('reason', 'required', 'Enter a reason.')
  if (reason.length > 2000) badRequest('reason', 'too_long', 'The reason is too long.')
  return reason
}

/** POST /api/games/{id}/sheet/reject { reason }: returns the sheet to the judge (M5-11). */
function reject(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  requireReviewer(app, auth, ctx)
  const reason = requireReason(body)
  let result = null
  app.runInTransaction((tx) => {
    const sheet = sheetFor(tx, gameId)
    if (!sheet || sheet.getString('status') !== 'submitted') {
      conflict(
        'Only submitted score sheets can be rejected.',
        sheet ? sheet.getString('status') : '',
        'reject_submitted_only',
      )
    }
    sheet.set('status', 'rejected')
    // The team signs again when the corrected sheet is submitted (M10-06).
    clearTeamSignOff(sheet)
    sheet.set('reviewed_at', new DateTime())
    sheet.set('reviewed_by', auth.isSuperuser() ? '' : auth.id)
    sheet.set('review_note', reason)
    tx.save(sheet)
    audit(tx, gameId, 'rejected', auth, { reason, before: snapshot(sheet) })
    result = sheet
  })
  return { sheet: serializeSheet(app, result) }
}

/** POST /api/games/{id}/sheet/correct { reason, ... }: changes a finalized score (M5-12). */
function correct(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  if (!p.canReview) {
    // M5-T11: judges cannot change finalized scores.
    throw new ForbiddenError('Only head judges and event managers can correct finalized scores.', {
      _error: new ValidationError(
        'correction_not_allowed',
        'Only head judges and event managers can correct finalized scores.',
      ),
    })
  }
  const reason = requireReason(body)
  const input = readInput(body, ctx)
  let result = null
  app.runInTransaction((tx) => {
    const sheet = sheetFor(tx, gameId)
    if (!sheet || sheet.getString('status') !== 'finalized') {
      conflict(
        'Only finalized scores can be corrected.',
        sheet ? sheet.getString('status') : '',
        'correct_finalized_only',
      )
    }
    // M7-T10: a correction based on an outdated score never overwrites a newer correction.
    const expected = body && body.expected_corrections
    if (
      expected !== undefined &&
      expected !== null &&
      Number(expected) !== sheet.getInt('corrections')
    ) {
      conflict(
        'The score was corrected by someone else in the meantime. Reload it and check again.',
        'finalized',
        'corrected_meanwhile',
      )
    }
    const ruleset = ctx.headToHead ? null : rulesetFor(tx, ctx, sheet)
    const game = tx.findRecordById('games', gameId)
    const before = snapshot(game)
    applyInput(sheet, ruleset, input, score(ruleset, input, 'final', ctx), null)
    sheet.set('corrections', sheet.getInt('corrections') + 1)
    sheet.set('reviewed_at', new DateTime())
    sheet.set('reviewed_by', auth.isSuperuser() ? '' : auth.id)
    tx.save(sheet)
    applyToGame(tx, game, sheet)
    audit(tx, gameId, 'corrected', auth, { reason, before, after: snapshot(game) })
    result = sheet
  })
  return { sheet: serializeSheet(app, result) }
}

/**
 * POST /api/games/{id}/sheet/mulligan { reason }: discards the scored run after a catastrophic
 * failure so the team can re-run (M9-01 – M9-03). The sheet returns to an empty draft; a result
 * already copied into the game is cleared, so it no longer counts until the re-run is approved.
 */
function mulligan(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  if (!p.canReview) {
    throw new ForbiddenError('Only head judges and event managers can grant a re-run.', {
      _error: new ValidationError(
        'mulligan_not_allowed',
        'Only head judges and event managers can grant a re-run.',
      ),
    })
  }
  const reason = requireReason(body)
  let result = null
  app.runInTransaction((tx) => {
    const sheet = sheetFor(tx, gameId)
    if (!sheet) {
      conflict('This game has no scored run to replace.', '', 'mulligan_no_run')
    }
    const before = Object.assign(snapshot(sheet), { status: sheet.getString('status') })
    sheet.set('status', 'draft')
    sheet.set('outcome', 'completed')
    sheet.set('values', {})
    sheet.set('time_ms', 0)
    sheet.set('points', null)
    sheet.set('submitted_at', '')
    sheet.set('submitted_by', '')
    sheet.set('reviewed_at', '')
    sheet.set('reviewed_by', '')
    sheet.set('review_note', '')
    // Drafts saved on a device before this moment are outdated (M9-04).
    sheet.set('client_saved_at', Math.max(Date.now(), sheet.getInt('client_saved_at') + 1))
    sheet.set('mulligans', sheet.getInt('mulligans') + 1)
    clearTeamSignOff(sheet)
    sheet.set('mulligan_reason', reason)
    sheet.set('mulligan_by', auth.isSuperuser() ? '' : auth.id)
    sheet.set('mulligan_at', new DateTime())
    tx.save(sheet)

    const game = tx.findRecordById('games', gameId)
    if (game.getString('status') !== 'scheduled') {
      game.set('status', 'scheduled')
      game.set('ruleset', '')
      game.set('values', null)
      game.set('points', 0)
      game.set('time_ms', 0)
      tx.save(game)
    }
    audit(tx, gameId, 'mulligan', auth, { reason, before })
    result = sheet
  })
  return { sheet: serializeSheet(app, result) }
}

/**
 * PUT /api/games/{id}/program { program_name }: the program the team plans to run, recorded at
 * the robot check (M9-06 – M9-08). Stored on every game of the team in that round (all
 * attempts). Table judges can change it until the sheet is submitted; reviewers at any time.
 */
function setProgram(app, auth, gameId, body) {
  const ctx = loadContext(app, gameId)
  const p = requireView(app, auth, ctx)
  if (!p.canScore)
    throw new BadRequestError('Archived events are read-only.', {
      _error: new ValidationError('event_archived', 'Archived events are read-only.'),
    })
  const raw = body.program_name === undefined || body.program_name === null ? '' : body.program_name
  if (typeof raw !== 'string') badRequest('program_name', 'invalid_type', 'Enter a text.')
  const name = raw.trim()
  if (name.length > 200) badRequest('program_name', 'too_long', 'The program name is too long.')
  const sheet = sheetFor(app, gameId)
  const status = sheet ? sheet.getString('status') : ''
  if (!p.canReview && (status === 'submitted' || status === 'finalized')) {
    conflict(
      'The score was submitted; only a head judge can change the program now.',
      status,
      'program_locked',
    )
  }
  app.runInTransaction((tx) => {
    tx.findRecordsByFilter('games', 'round = {:round} && team = {:team}', '', 0, 0, {
      round: ctx.round.id,
      team: ctx.team.id,
    }).forEach((game) => {
      if (game.getString('program_name') === name) return
      game.set('program_name', name)
      tx.save(game)
    })
  })
  return { program_name: name }
}

function roundCheck(app, roundId, cache) {
  const key = `check:${roundId}`
  if (!(key in cache)) cache[key] = require(`${__hooks}/lib/planner.js`).robotCheck(app, roundId)
  return cache[key]
}

/** Start and length of a round's scoring run from the planner; every game of a round asks. */
function scoringRun(app, roundId, cache) {
  const key = `scoring:${roundId}`
  if (!(key in cache)) {
    const planner = require(`${__hooks}/lib/planner.js`)
    cache[key] = {
      starts_at: planner.scoringStart(app, roundId),
      minutes: planner.scoringMinutes(app, roundId),
    }
  }
  return cache[key]
}

/**
 * Row of a judge's game list (M5-01, M5-03). `cache.sheets` (game id → sheet) holds the sheets of
 * all listed games if the caller loaded them at once.
 */
function summary(app, auth, game, cache) {
  const get = (collection, id) => {
    if (!id) return null
    const key = `${collection}:${id}`
    if (!(key in cache)) {
      try {
        cache[key] = app.findRecordById(collection, id)
      } catch (_) {
        cache[key] = null
      }
    }
    return cache[key]
  }
  const round = get('rounds', game.getString('round'))
  const category = get('categories', round.getString('category'))
  const event = get('events', category.getString('event'))
  const team = get('teams', game.getString('team'))
  const opponent = get('teams', game.getString('opponent'))
  const table = get('tables', game.getString('table'))
  const day = get('competition_days', round.getString('day'))
  const sheet = cache.sheets ? cache.sheets[game.id] || null : sheetFor(app, game.id)
  const scoring = scoringRun(app, round.id, cache)
  return {
    id: game.id,
    status: game.getString('status'),
    attempt: game.getInt('attempt'),
    sequence: game.getInt('sequence'),
    points: game.getFloat('points'),
    time_ms: game.getInt('time_ms'),
    program_name: game.getString('program_name'),
    team: { id: team.id, name: team.getString('name') },
    // M12: head to head, the second team and the game's result.
    opponent: opponent ? { id: opponent.id, name: opponent.getString('name') } : null,
    result: parseJson(game.getString('result'), null),
    round: {
      id: round.id,
      key: round.getString('key'),
      name: round.getString('name'),
      position: round.getInt('position'),
      // Start of the scoring run from the schedule planner, or "" (M4-14-30).
      starts_at: scoring.starts_at,
      // E4-04: its planned length, for the drift against the plan on the home page.
      scoring_minutes: scoring.minutes,
    },
    // The round's robot check from the schedule planner, or null (M5-15).
    check: roundCheck(app, round.id, cache),
    // M10-B: its state on the server, why scoring is locked, and the round file once shown.
    ...require(`${__hooks}/lib/checks.js`).rowState(app, auth, round, event, game, cache),
    category: {
      id: category.id,
      name: category.getString('name'),
      code: category.getString('code'),
      format: h2h().formatOf(category),
    },
    event: {
      id: event.id,
      name: event.getString('name'),
      status: event.getString('status'),
      // Decimals of run times (M10-19).
      time_decimals: event.getInt('time_decimals'),
      // Run times as seconds only instead of minutes:seconds.
      time_seconds_only: event.getBool('time_seconds_only'),
      // Whether a team may refuse to confirm a score sheet (M10-06).
      allow_team_refusal: event.getBool('allow_team_refusal'),
    },
    table: table ? { id: table.id, name: table.getString('name') } : null,
    day: day ? { id: day.id, date: day.getString('date'), label: day.getString('label') } : null,
    sheet: sheet
      ? {
          status: sheet.getString('status'),
          outcome: sheet.getString('outcome'),
          points: sheet.getFloat('points'),
          time_ms: sheet.getInt('time_ms'),
          updated: sheet.getString('updated'),
        }
      : null,
  }
}

function compareSummaries(a, b) {
  return (
    (a.day ? a.day.date : '9999').localeCompare(b.day ? b.day.date : '9999') ||
    a.round.position - b.round.position ||
    (a.table ? a.table.name : '').localeCompare(b.table ? b.table.name : '') ||
    a.sequence - b.sequence ||
    a.attempt - b.attempt ||
    a.team.name.localeCompare(b.team.name)
  )
}

/** Head judges of the table's event (and admins) can step in at any of its tables (M10-07). */
function canStepIn(app, auth, eventId) {
  const a = access()
  return (
    a.isVerifiedUser(auth) &&
    (a.isAdmin(app, auth) || a.hasEventRole(app, auth, eventId, ['head_judge']))
  )
}

function forbiddenTable() {
  throw new ForbiddenError('Only head judges of the event can judge at this table.', {
    _error: new ValidationError(
      'head_judges_only',
      'Only head judges of the event can judge at this table.',
    ),
  })
}

/**
 * GET /api/judging/tables: the tables a head judge can step in at (M10-07), with category,
 * judges and progress. Events of every table where the user is head judge; archived events left out.
 */
function headJudgeTables(app, auth) {
  const a = access()
  if (!a.isVerifiedUser(auth)) forbiddenTable()
  const admin = a.isAdmin(app, auth)
  const eventIds = admin
    ? app.findRecordsByFilter('events', 'status != "archived"', 'name', 0, 0).map((e) => e.id)
    : app
        .findRecordsByFilter(
          'role_assignments',
          'user = {:u} && role = "head_judge" && event != ""',
          '',
          0,
          0,
          { u: auth.id },
        )
        .map((r) => r.getString('event'))
        .filter((id, i, list) => list.indexOf(id) === i)
  const names = {}
  const rows = []
  eventIds.forEach((eventId) => {
    const event = findOne(app, 'events', 'id = {:id}', { id: eventId })
    if (!event || event.getString('status') === 'archived') return
    const board = require(`${__hooks}/lib/board.js`)
    const tables = app.findRecordsByFilter('tables', 'event = {:e} && active = true', '', 0, 0, {
      e: eventId,
    })
    board.orderTables(app, eventId, tables).forEach((table) => {
      const categories = table.getStringSlice('categories')
      const category =
        categories.length === 1
          ? findOne(app, 'categories', 'id = {:id}', { id: categories[0] })
          : null
      const games = app.findRecordsByFilter('games', 'table = {:t} && sequence > 0', '', 0, 0, {
        t: table.id,
      })
      const done = games.filter((g) => {
        if (g.getString('status') !== 'scheduled') return true
        const sheet = sheetFor(app, g.id)
        return !!sheet && ['submitted', 'finalized'].indexOf(sheet.getString('status')) !== -1
      }).length
      rows.push({
        id: table.id,
        name: table.getString('name'),
        event: { id: event.id, name: event.getString('name') },
        category: category
          ? { id: category.id, name: category.getString('name'), code: category.getString('code') }
          : null,
        judges: table
          .getStringSlice('judges')
          .map((id) => ({ id, name: userName(app, id, names) })),
        progress: { done, total: games.length },
      })
    })
  })
  return rows
}

/**
 * GET /api/judging/assignments: games on the tables the user judges (M5-01) and games assigned
 * to the user one by one (M14). With `table`, the
 * games of that one table, for a head judge stepping in (M10-07); the board is not changed.
 */
function assignments(app, auth, tableId) {
  const cache = {}
  const rows = []
  if (tableId) {
    const table = findOne(app, 'tables', 'id = {:id}', { id: tableId })
    if (!table) forbiddenTable()
    const event = app.findRecordById('events', table.getString('event'))
    if (!canStepIn(app, auth, event.id) || event.getString('status') === 'archived') {
      forbiddenTable()
    }
    app
      .findRecordsByFilter('games', 'table = {:table} && sequence > 0', '', 0, 0, {
        table: table.id,
      })
      .forEach((game) => rows.push(summary(app, auth, game, cache)))
    return rows.sort(compareSummaries)
  }
  const tables = app.findRecordsByFilter('tables', 'judges.id ?= {:judge}', '', 0, 0, {
    judge: auth.id,
  })
  const open = {}
  const judgesAt = (eventId) => {
    if (!(eventId in open)) {
      open[eventId] =
        app.findRecordById('events', eventId).getString('status') !== 'archived' &&
        access().hasEventRole(app, auth, eventId, ['judge', 'head_judge'])
    }
    return open[eventId]
  }
  const seen = {}
  const add = (game) => {
    if (seen[game.id]) return
    seen[game.id] = true
    rows.push(summary(app, auth, game, cache))
  }
  for (const table of tables) {
    if (!judgesAt(table.getString('event'))) continue
    app
      .findRecordsByFilter('games', 'table = {:table} && sequence > 0', '', 0, 0, {
        table: table.id,
      })
      .forEach(add)
  }
  app
    .findRecordsByFilter('games', 'judges.id ?= {:judge} && sequence > 0', '', 0, 0, {
      judge: auth.id,
    })
    .filter((game) =>
      judgesAt(app.findRecordById('teams', game.getString('team')).getString('event')),
    )
    .forEach(add)
  return rows.sort(compareSummaries)
}

/** GET /api/events/{id}/judging: all scheduled games of an event for reviewers. */
function eventGames(app, auth, eventId) {
  const a = access()
  if (
    !a.isVerifiedUser(auth) ||
    !(a.isAdmin(app, auth) || a.hasEventRole(app, auth, eventId, ['head_judge', 'event_manager']))
  ) {
    throw new ForbiddenError('Only head judges and event managers can review scores.', {
      _error: new ValidationError(
        'review_not_allowed',
        'Only head judges and event managers can review scores.',
      ),
    })
  }
  const cache = { sheets: {} }
  app
    .findRecordsByFilter('score_sheets', 'game.team.event = {:event}', '', 0, 0, { event: eventId })
    .forEach((s) => (cache.sheets[s.getString('game')] = s))
  return app
    .findRecordsByFilter('games', 'team.event = {:event}', '', 0, 0, { event: eventId })
    .map((game) => summary(app, auth, game, cache))
    .sort(compareSummaries)
}

/**
 * Score sheets waiting for review (D2-04 in docs/design-review/design-review.md): the count behind
 * the Review badge in the navigation. Only the user's own review events (head judge or event
 * manager; every event for admins), archived events left out. One query per event and no game
 * summaries, so the header can ask on every page.
 */
function reviewCount(app, auth) {
  const a = access()
  // Like every endpoint that needs an account (M7-T09): unverified users are refused.
  if (!a.isVerifiedUser(auth))
    throw new ForbiddenError('Verify your account first.', {
      _error: new ValidationError('not_verified', 'Verify your account first.'),
    })
  let events
  if (a.isAdmin(app, auth)) {
    events = app.findRecordsByFilter('events', 'status != "archived"', 'name', 0, 0)
  } else {
    const ids = {}
    app
      .findRecordsByFilter(
        'role_assignments',
        'user = {:user} && (role = "head_judge" || role = "event_manager") && event != ""',
        '',
        0,
        0,
        { user: auth.id },
      )
      .forEach((r) => (ids[r.getString('event')] = true))
    events = Object.keys(ids)
      .map((id) => {
        try {
          return app.findRecordById('events', id)
        } catch (_) {
          return null
        }
      })
      .filter((e) => e && e.getString('status') !== 'archived')
  }
  const list = events.map((event) => ({
    id: event.id,
    name: event.getString('name'),
    waiting: app.findRecordsByFilter(
      'score_sheets',
      'status = "submitted" && game.team.event = {:event}',
      '',
      0,
      0,
      { event: event.id },
    ).length,
  }))
  return { waiting: list.reduce((sum, e) => sum + e.waiting, 0), events: list }
}

const SCORED_FIELDS = ['status', 'points', 'time_ms', 'values', 'ruleset']

/**
 * Direct result edits through the games API (M3 result form). Refused while the judging
 * workflow owns the result (submitted or finalized sheet, invariant 1); otherwise audited.
 */
function guardDirectEdit(app, gameId, body) {
  if (!SCORED_FIELDS.some((key) => key in body)) return false
  const sheet = sheetFor(app, gameId)
  const status = sheet ? sheet.getString('status') : ''
  if (status === 'submitted' || status === 'finalized') {
    conflict(
      status === 'finalized'
        ? 'This result is finalized. Use a score correction with a reason to change it.'
        : 'This result is waiting for review in the judging workflow.',
      status,
      status === 'finalized' ? 'result_finalized' : 'result_in_review',
    )
  }
  return true
}

function changed(before, after) {
  return JSON.stringify(before) !== JSON.stringify(after)
}

module.exports = {
  sheetPayload,
  saveDraft,
  submit,
  approve,
  reject,
  correct,
  mulligan,
  setProgram,
  assignments,
  headJudgeTables,
  eventGames,
  reviewCount,
  guardDirectEdit,
  snapshot,
  audit,
  changed,
  sheetFor,
}
