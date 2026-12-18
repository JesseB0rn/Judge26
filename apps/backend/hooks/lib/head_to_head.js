/// <reference path="../../pb_data/types.d.ts" />

// M12: RoboSports head to head (docs/specifications/M12-robosports.md). A category's `format`
// says how its games are played; in `head_to_head` categories a game has two teams (`team` and
// `opponent`), one score sheet with the matches, and a server-computed `result`. Sequence numbers
// are time slots: games with the same sequence in a round run at the same time on different
// tables, so a team can be in only one of them.

const FORMATS = ['runs', 'head_to_head', 'judged']

function engine() {
  return require(`${__hooks}/lib/match-engine.js`)
}

function fieldError(field, code, message) {
  require(`${__hooks}/lib/errors.js`).fieldError(field, code, message)
}

function parseJson(raw, fallback) {
  if (!raw || raw === 'null') return fallback
  try {
    return JSON.parse(raw)
  } catch (_) {
    return fallback
  }
}

/** The category's format; categories from before M12 play runs. */
function formatOf(category) {
  const format = category ? category.getString('format') : ''
  return FORMATS.indexOf(format) === -1 ? 'runs' : format
}

function isHeadToHead(category) {
  return formatOf(category) === 'head_to_head'
}

/** The category's head-to-head configuration, or the WRO 2026 default. */
function configOf(category) {
  const raw = parseJson(category.getString('head_to_head'), null)
  return raw || engine().WRO_2026_ROBOSPORTS
}

/**
 * Category validation (M12-04, M12-06): a missing format means runs; the configuration must be
 * valid; the format cannot change once the category has games.
 */
function validateCategory(app, record) {
  if (!record.getString('format')) record.set('format', 'runs')
  const raw = record.getString('head_to_head')
  if (raw && raw !== 'null') {
    const result = engine().validateConfig(parseJson(raw, raw))
    if (!result.ok) {
      fieldError(
        'head_to_head',
        'invalid_head_to_head_config',
        result.issues
          .slice(0, 5)
          .map((i) => `${i.path}: ${i.message}`)
          .join(' '),
      )
    }
  }
  if (record.isNew()) return
  const original = record.original()
  if (formatOf(original) === formatOf(record)) return
  const games = app.findRecordsByFilter('games', 'round.category = {:c}', '', 1, 0, {
    c: record.id,
  })
  if (games.length) {
    fieldError(
      'format',
      'format_locked',
      'The format cannot change once the category has games. Delete its games first.',
    )
  }
}

/** A JSON-safe copy of the engine's game result for `games.result`. */
function storedResult(result) {
  const match = (m) => ({
    score: m.score,
    winner: m.winner,
    case: m.case || null,
    violation: m.violation,
    formula: m.formula,
  })
  return {
    complete: result.complete,
    winner: result.winner,
    points: result.points,
    wins: result.wins,
    ties: result.ties,
    violations: result.violations,
    ballScore: result.ballScore,
    forfeit: result.forfeit || null,
    matches: result.matches.map(match),
    // M12-18: knock-out games, the additional matches and how the winner was decided.
    ...(result.knockout !== undefined
      ? { extra: (result.extra || []).map(match), knockout: result.knockout }
      : {}),
    // M12-19: tie-break games, their matches and winner.
    ...(result.tiebreak !== undefined
      ? { extra: (result.extra || []).map(match), tiebreak: result.tiebreak }
      : {}),
  }
}

function inSameSlot(app, game, round, teamId) {
  const sequence = game.getInt('sequence')
  if (sequence < 1) return false
  return (
    app.findRecordsByFilter(
      'games',
      'round = {:round} && sequence = {:sequence} && id != {:id} && (team = {:team} || opponent = {:team})',
      '',
      1,
      0,
      { round: round.id, sequence, id: game.id, team: teamId },
    ).length > 0
  )
}

/**
 * Game validation for head to head (M12-05): the opponent is required, approved, of the same
 * category and not the team; neither team plays twice in one slot; a completed game's result is
 * computed from its values by the match engine (points stay empty, there is no run time).
 * In other formats the opponent must be empty.
 */
function prepareGame(app, game, round) {
  const category = app.findRecordById('categories', round.getString('category'))
  const opponentId = game.getString('opponent')
  if (!isHeadToHead(category)) {
    if (opponentId) {
      fieldError('opponent', 'not_head_to_head', 'Only head-to-head games have an opponent.')
    }
    game.set('result', null)
    return false
  }
  if (!opponentId) fieldError('opponent', 'required', 'A head-to-head game needs an opponent.')
  if (opponentId === game.getString('team')) {
    fieldError('opponent', 'same_team', 'A team cannot play against itself.')
  }
  const opponent = app.findRecordById('teams', opponentId)
  if (opponent.getString('category') !== category.id) {
    fieldError('opponent', 'invalid_team', 'The opponent is not registered in this category.')
  }
  if (opponent.getString('status') !== 'approved') {
    fieldError('opponent', 'team_not_approved', 'Only approved teams can play games.')
  }
  for (const [field, id] of [
    ['team', game.getString('team')],
    ['opponent', opponentId],
  ]) {
    if (inSameSlot(app, game, round, id)) {
      fieldError(
        field,
        'team_in_slot',
        'This team already plays another game at the same time (same sequence) in this round.',
      )
    }
  }

  const status = game.getString('status')
  if (status === 'disqualified' || status === 'absent') {
    fieldError(
      'status',
      'head_to_head_outcome',
      'Record a forfeit (e.g. no-show or failed robot check) on the score sheet instead.',
    )
  }
  game.set('points', null)
  game.set('time_ms', 0)
  game.set('ruleset', '')
  if (status !== 'completed') {
    game.set('result', null)
    return true
  }
  const values = parseJson(game.getString('values'), null)
  const result = evaluate(category, round, values, 'final')
  if (!result.valid) {
    fieldError(
      'values',
      'invalid_score_sheet',
      result.issues
        .slice(0, 5)
        .map((i) => i.message)
        .join(' '),
    )
  }
  game.set('result', storedResult(result))
  return true
}

/**
 * Tables a category's games are placed on (M15-04), in board order. Judges can be assigned before
 * or after (M14).
 */
function categoryTables(app, category) {
  return require(`${__hooks}/lib/schedule.js`).eligibleTables(app, category)
}

/** A 400 with `data._error = { code, message, params }`, translated by the web app. */
function badRequestError(code, message, params) {
  let error = new ValidationError(code, message)
  if (params) error = error.setParams(params)
  throw new BadRequestError(message, { _error: error })
}

/** A round whose games are generated, for those who may change it; refused with the reason. */
function requireGeneratedRound(app, auth, roundId) {
  const access = require(`${__hooks}/lib/access.js`)
  const round = app.findRecordById('rounds', roundId)
  const category = app.findRecordById('categories', round.getString('category'))
  const eventId = category.getString('event')
  if (!access.isVerifiedUser(auth) || !access.canManageEvent(app, auth, eventId)) {
    throw new ForbiddenError('Only event managers and admins can generate games.', {
      _error: new ValidationError(
        'managers_only',
        'Only event managers and admins can generate games.',
      ),
    })
  }
  const event = app.findRecordById('events', eventId)
  if (event.getString('status') === 'archived') {
    badRequestError('event_archived', 'Archived events cannot be changed.')
  }
  const judged = formatOf(category) === 'judged'
  if (!isHeadToHead(category) && !judged) {
    badRequestError(
      'not_head_to_head',
      'Only rounds of head-to-head and judged categories have generated games.',
    )
  }
  return { round, category, eventId, judged }
}

/**
 * DELETE /api/rounds/{id}/pairing (M15-09): removes the round's generated games, refused once one
 * of them was scored.
 */
function clearRound(app, auth, roundId) {
  const { round, eventId } = requireGeneratedRound(app, auth, roundId)
  const count = app.findRecordsByFilter('games', 'round = {:r}', '', 0, 0, { r: round.id }).length
  replaceGames(app, round, [], null, false)
  require(`${__hooks}/lib/audit.js`).log(app, {
    auth,
    action: 'round.pairing',
    collection: 'rounds',
    record: round.id,
    event: eventId,
    summary: `Removed ${count} games of ${round.getString('name')}`,
  })
  return { removed: count }
}

/**
 * POST /api/rounds/{id}/pairing (M12-07): generates the round robin of a head-to-head round.
 * Body: { seed?, games_per_team?, tables?: [id], rest?: 0..3, dry_run? }. Without `dry_run` the
 * round's games are replaced: refused once any of them has a score sheet. The seed and settings
 * are stored on the round so the pairing can be reproduced.
 */
function generateRound(app, auth, roundId, body) {
  const { round, category, eventId, judged } = requireGeneratedRound(app, auth, roundId)
  if (judged && require(`${__hooks}/lib/judged.js`).isDeliberation(app, category, round)) {
    badRequestError(
      'deliberation_round',
      'The deliberation takes corrections, no visits. Generate the visits in a judging round.',
    )
  }
  const teams = app.findRecordsByFilter(
    'teams',
    'category = {:c} && status = "approved"',
    'name',
    0,
    0,
    { c: category.id },
  )
  if (teams.length < 2 && !judged) {
    const waiting =
      app.findRecordsByFilter('teams', 'category = {:c}', '', 0, 0, { c: category.id }).length -
      teams.length
    badRequestError(
      'too_few_teams',
      `At least two approved teams are needed. Approved: ${teams.length}, not approved: ${waiting}.`,
      { approved: teams.length, waiting },
    )
  }
  const available = categoryTables(app, category)
  let tables = available
  // Chosen by hand: any table the category is allowed on.
  const allowed = require(`${__hooks}/lib/schedule.js`).allowedTables(app, category)
  if (Array.isArray(body.tables) && body.tables.length) {
    tables = body.tables.map((id) => {
      const table = allowed.filter((t) => t.id === id)[0]
      if (!table) {
        fieldError('tables', 'invalid_table', 'Choose active tables for this category.')
      }
      return table
    })
  }
  if (!tables.length) {
    badRequestError(
      'no_tables',
      judged
        ? 'The category has no active judging group. Set up groups on the board first.'
        : 'The category has no active table. Set up tables on the board first.',
    )
  }
  // A preview saves the games as well and undoes it, so it reports whatever would stop them.
  const finish = (summary, games) => {
    replaceGames(app, round, games, summary, !!body.dry_run)
    if (!body.dry_run) auditPairing(app, auth, round, eventId, games.length)
    return { ...summary, games, dry_run: !!body.dry_run }
  }
  const seed =
    body.seed === undefined || body.seed === null || body.seed === ''
      ? Math.floor(Math.random() * 1000000)
      : Number(body.seed)
  const gamesPerTeam =
    body.games_per_team === undefined || body.games_per_team === null || body.games_per_team === ''
      ? undefined
      : Number(body.games_per_team)
  const rest = body.rest === undefined || body.rest === null ? 1 : Number(body.rest)
  if (!Number.isInteger(rest) || rest < 0 || rest > 3) {
    fieldError('rest', 'range', 'Rest must be a whole number of games from 0 to 3.')
  }

  // M13-07: the visits of judging groups to the teams' booths.
  if (judged) {
    const visits = require(`${__hooks}/lib/judged.js`).visitRound(app, teams, tables, seed, body)
    return finish(visits.summary, visits.games)
  }

  const m = engine()
  const names = {}
  teams.forEach((t) => (names[t.id] = t.getString('name')))
  if (body.kind === 'swiss') {
    // M12-21: a Swiss round, paired from the standings without rematches where possible.
    const swiss = swissPairing(app, category, round, teams, seed, body)
    const games = swiss.pairs.map((pair, i) => ({
      team: { id: pair.a, name: names[pair.a] },
      opponent: { id: pair.b, name: names[pair.b] },
      table: {
        id: tables[i % tables.length].id,
        name: tables[i % tables.length].getString('name'),
      },
      sequence: Math.floor(i / tables.length) + 1,
      rotation: 1,
    }))
    const summary = {
      kind: 'swiss',
      seed,
      games_per_team: 1,
      rest: 0,
      tables: tables.map((t) => t.id),
      teams: teams.length,
      rotations: 1,
      slots: Math.ceil(games.length / tables.length),
      byes: swiss.bye ? [swiss.bye] : [],
      bye_teams: swiss.bye ? [{ id: swiss.bye, name: names[swiss.bye] }] : [],
      rematches: swiss.rematches.length,
    }
    return finish(summary, games)
  }
  if (body.kind === 'tiebreak') {
    // M12-19: additional matches for teams still equal after rule 7.9.2.
    const pairs = tiebreakPairs(app, category, body)
    const games = pairs.map((pair, i) => ({
      team: { id: pair.a, name: names[pair.a] },
      opponent: { id: pair.b, name: names[pair.b] },
      table: {
        id: tables[i % tables.length].id,
        name: tables[i % tables.length].getString('name'),
      },
      sequence: Math.floor(i / tables.length) + 1,
      rotation: 1,
    }))
    const summary = {
      kind: 'tiebreak',
      seed: null,
      games_per_team: 1,
      rest: 0,
      tables: tables.map((t) => t.id),
      teams: new Set(pairs.flatMap((p) => [p.a, p.b])).size,
      rotations: 1,
      slots: Math.ceil(games.length / tables.length),
      byes: [],
    }
    return finish(summary, games)
  }
  if (body.kind === 'knockout') {
    const ko = knockoutPairs(app, category, round, body)
    const games = ko.pairs.map((pair, i) => ({
      team: { id: pair.a, name: names[pair.a] },
      opponent: { id: pair.b, name: names[pair.b] },
      table: {
        id: tables[i % tables.length].id,
        name: tables[i % tables.length].getString('name'),
      },
      sequence: Math.floor(i / tables.length) + 1,
      rotation: 1,
    }))
    const summary = {
      kind: 'knockout',
      seed: null,
      size: ko.size,
      from_round: ko.from,
      bracket: ko.pairs,
      games_per_team: 1,
      rest: 0,
      tables: tables.map((t) => t.id),
      teams: ko.size,
      rotations: 1,
      slots: Math.ceil(games.length / tables.length),
      byes: [],
    }
    return finish(summary, games)
  }
  const pairing = m.roundRobin(
    teams.map((t) => t.id),
    { seed, gamesPerTeam },
  )
  if (!pairing.ok) {
    const issue = pairing.issues[0]
    const field = issue.path === 'gamesPerTeam' ? 'games_per_team' : issue.path
    fieldError(field, issue.code, issue.message)
  }
  const placed = m.placeOnTables(pairing.rotations, tables.length, { rest })
  const games = placed.map((g) => ({
    team: { id: g.a, name: names[g.a] },
    opponent: { id: g.b, name: names[g.b] },
    table: { id: tables[g.table].id, name: tables[g.table].getString('name') },
    sequence: g.slot + 1,
    rotation: g.rotation + 1,
  }))
  const summary = {
    kind: 'round_robin',
    seed,
    games_per_team: pairing.gamesPerTeam,
    rest,
    tables: tables.map((t) => t.id),
    teams: teams.length,
    rotations: pairing.rotations.length,
    slots: placed.length
      ? Math.max.apply(
          null,
          placed.map((g) => g.slot),
        ) + 1
      : 0,
    byes: pairing.rotations.map((r) => r.byes.map((id) => ({ id, name: names[id] }))),
  }
  return finish(summary, games)
}

/**
 * Why a game could not be saved, as `{ code, message, params }`: the first reason of the refusal,
 * or for a database that still allows one game per team and round, what to do about it.
 */
function saveProblem(app, error, game) {
  const label = game.opponent ? `${game.team.name} – ${game.opponent.name}` : game.team.name
  const where = `${game.table.name}, #${game.sequence}`
  const index = app
    .findCollectionByNameOrId('games')
    .indexes.filter((i) => i.includes('idx_games_round_team_attempt'))[0]
  if (index && !index.includes('opponent')) {
    return {
      code: 'database_outdated',
      message:
        'The database is missing an update: it still allows only one game per team and round. Restart the backend so that it applies its updates, then try again.',
    }
  }
  const raw = error && error.value ? error.value : error
  let reason = String((raw && raw.message) || raw)
  const data = raw && raw.data
  if (data) {
    for (const field in data) {
      if (data[field] && data[field].message) {
        reason = data[field].message
        break
      }
    }
  }
  return {
    code: 'game_not_saved',
    message: `No games were created, because ${label} (${where}) could not be saved: ${reason}`,
    params: { game: label, place: where, reason },
  }
}

/**
 * Replaces a round's games with generated ones in one transaction, unless one of them was scored
 * (M12-07). With `undo`, only checks that it would work.
 */
function replaceGames(app, round, games, summary, undo) {
  let checked = false
  let problem = null
  try {
    app.runInTransaction((tx) => {
      const existing = tx.findRecordsByFilter('games', 'round = {:r}', '', 0, 0, { r: round.id })
      const judging = require(`${__hooks}/lib/judging.js`)
      const scored = existing.filter(
        (g) => judging.sheetFor(tx, g.id) || g.getString('status') !== 'scheduled',
      )
      if (scored.length) {
        problem = {
          code: 'games_scored',
          message: `${scored.length} of the ${existing.length} games of this round were already scored, so they cannot be replaced. Add another round, or delete their score sheets.`,
          params: { scored: scored.length, count: existing.length },
        }
        throw new Error(problem.message)
      }
      existing.forEach((g) => tx.delete(g))
      const collection = tx.findCollectionByNameOrId('games')
      games.forEach((g) => {
        const record = new Record(collection)
        record.set('round', round.id)
        record.set('team', g.team.id)
        record.set('opponent', g.opponent ? g.opponent.id : '')
        record.set('status', 'scheduled')
        // M13-07: the team's visit number; head-to-head games have one attempt.
        record.set('attempt', g.attempt || 1)
        record.set('table', g.table.id)
        record.set('sequence', g.sequence)
        try {
          tx.save(record)
        } catch (error) {
          problem = saveProblem(tx, error, g)
          throw error
        }
      })
      const fresh = tx.findRecordById('rounds', round.id)
      fresh.set(
        'pairing',
        summary ? Object.assign({}, summary, { generated_at: new Date().toISOString() }) : null,
      )
      // Head to head, the robot check is part of every game's sheet (6.1.2), not a round-wide
      // gate. M13-09: a judged round keeps its booth check.
      if (summary && summary.kind !== 'visits') fresh.set('check_mode', 'off')
      tx.save(fresh)
      if (undo) {
        checked = true
        throw new Error('Only checked.')
      }
    })
  } catch (error) {
    if (problem) badRequestError(problem.code, problem.message, problem.params)
    if (!checked) throw error
  }
}

function auditPairing(app, auth, round, eventId, count) {
  require(`${__hooks}/lib/audit.js`).log(app, {
    auth,
    action: 'round.pairing',
    collection: 'rounds',
    record: round.id,
    event: eventId,
    summary: `Generated ${count} games for ${round.getString('name')}`,
  })
}

/** A knock-out round (M12-18): generated as one, its games need a winner. */
function pairingKind(round) {
  const pairing = parseJson(round.getString('pairing'), null)
  return pairing ? pairing.kind : ''
}

function isKnockout(round) {
  return pairingKind(round) === 'knockout'
}

/** M12-19: a round of tie-break games (additional matches, rule 7.9.3). */
function isTiebreak(round) {
  return pairingKind(round) === 'tiebreak'
}

/**
 * Evaluates a head-to-head sheet by its round: a tie-break game (M12-19), a knock-out game
 * (M12-18) or a regular game.
 */
function evaluate(category, round, values, mode, options) {
  const config = configOf(category)
  if (isTiebreak(round)) return engine().evaluateTiebreak(config, values, mode)
  return engine().evaluateGame(
    config,
    values,
    mode,
    Object.assign({}, options || {}, { knockout: isKnockout(round) }),
  )
}

/**
 * M12-21: the pairs of a Swiss round. The first Swiss round, before any game counts, pairs a
 * seeded random order; later ones follow the standings and need them final (unless `force`).
 * Games of every other standings round count as played; earlier Swiss byes are remembered.
 */
function swissPairing(app, category, round, teams, seed, body) {
  const m = engine()
  const { result, inputs } = standings(app, category)
  const started = inputs.games.some((g) => g.status === 'finalized')
  if (started && !body.force && result.entries.some((e) => e.provisional)) {
    badRequestError(
      'not_final',
      'The ranking is still provisional: some earlier games have no final result. Score them and finalize their sheets first.',
    )
  }
  const ids = teams.map((t) => t.id)
  const ranked = started
    ? result.entries.map((e) => e.team).filter((id) => ids.indexOf(id) !== -1)
    : m.shuffle(ids, seed)
  const played = []
  const byes = []
  standingsRounds(app, category.id).forEach((r) => {
    if (r.id === round.id || isTiebreak(r)) return
    app
      .findRecordsByFilter('games', 'round = {:r} && opponent != ""', '', 0, 0, { r: r.id })
      .forEach((g) => played.push({ a: g.getString('team'), b: g.getString('opponent') }))
    const pairing = parseJson(r.getString('pairing'), null)
    if (pairing && pairing.kind === 'swiss') (pairing.byes || []).forEach((t) => byes.push(t))
  })
  if (ranked.length < 2) {
    badRequestError('not_enough_teams', 'A Swiss round needs at least two teams.')
  }
  return m.swissPairs(ranked, { played, byes })
}

/**
 * M12-19: tie-break pairs: every pair of teams that share a rank in the standings, unless a
 * finalized tie-break game already decided between them.
 */
function tiebreakPairs(app, category, body) {
  const { result } = standings(app, category)
  if (!body.force && result.entries.some((e) => e.provisional)) {
    badRequestError(
      'not_final',
      'The ranking is still provisional: some earlier games have no final result. Score them and finalize their sheets first.',
    )
  }
  const groups = {}
  result.entries
    .filter((e) => e.shared)
    .forEach((e) => (groups[e.rank] = (groups[e.rank] || []).concat([e.team])))
  const pairs = []
  Object.keys(groups)
    .map(Number)
    .sort((x, y) => x - y)
    .forEach((rank) => {
      const group = groups[rank]
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) pairs.push({ a: group[i], b: group[j] })
      }
    })
  if (!pairs.length) {
    badRequestError('no_ties', 'No teams share a rank in the standings.')
  }
  return pairs
}

/**
 * The pairs of a knock-out round (M12-18): from the standings (`size` best teams, bracket
 * order), or the winners of the previous knock-out round (`from_round`), in bracket order.
 */
function knockoutPairs(app, category, round, body) {
  const m = engine()
  if (body.from_round) {
    let previous = null
    try {
      previous = app.findRecordById('rounds', String(body.from_round))
    } catch (_) {
      // Reported below.
    }
    if (
      !previous ||
      previous.id === round.id ||
      previous.getString('category') !== category.id ||
      !isKnockout(previous)
    ) {
      fieldError(
        'from_round',
        'invalid_round',
        'Choose an earlier knock-out round of this category.',
      )
    }
    const bracket = parseJson(previous.getString('pairing'), {}).bracket || []
    const games = app.findRecordsByFilter('games', 'round = {:r}', '', 0, 0, { r: previous.id })
    const winners = bracket.map((pair) => {
      const game = games.filter(
        (g) => g.getString('team') === pair.a && g.getString('opponent') === pair.b,
      )[0]
      const result =
        game && game.getString('status') === 'completed'
          ? parseJson(game.getString('result'), null)
          : null
      const decision = result && result.knockout
      if (!decision) {
        badRequestError('not_final', 'Every game of the previous round needs a final winner.')
      }
      return decision.winner === 'a' ? pair.a : pair.b
    })
    if (winners.length < 2) {
      badRequestError('not_final', 'The previous round has no games left to follow.')
    }
    return { pairs: m.nextKnockoutRound(winners), size: winners.length, from: previous.id }
  }
  const size = Number(body.size)
  const { result } = standings(app, category)
  if (
    !Number.isInteger(size) ||
    size < 2 ||
    (size & (size - 1)) !== 0 ||
    size > result.entries.length
  ) {
    fieldError('size', 'range', 'Choose 2, 4, 8, … teams, at most the number of ranked teams.')
  }
  if (!body.force && result.entries.some((e) => e.provisional)) {
    badRequestError(
      'not_final',
      'The ranking is still provisional: some earlier games have no final result. Score them and finalize their sheets first.',
    )
  }
  // M15-08: a team that shares the last place must not miss the knock-out unnoticed.
  const last = result.entries[size - 1]
  const next = result.entries[size]
  if (!body.accept_tie && next && next.rank === last.rank) {
    const tied = result.entries.filter((e) => e.rank === last.rank).map((e) => e.name)
    badRequestError(
      'cutoff_tie',
      `${tied.join(', ')} share place ${last.rank}, but not all of them fit into a knock-out of ${size} teams. Play a tie-break first, or accept the order of the standings.`,
      { teams: tied.join(', '), rank: last.rank, size },
    )
  }
  return {
    pairs: m.knockoutRound(
      result.entries.map((e) => e.team),
      size,
    ),
    size,
    from: '',
  }
}

/**
 * Rounds whose games count for the standings: all but knock-out rounds (M12-18); tie-break
 * rounds (M12-19) count only as tie-breaks.
 */
function standingsRounds(app, categoryId) {
  return app
    .findRecordsByFilter('rounds', 'category = {:c}', 'position,key', 0, 0, { c: categoryId })
    .filter((r) => !isKnockout(r))
}

/**
 * Standings inputs (M12-02): the category's approved teams and the games of its standings
 * rounds. Finalized (completed) games carry their values; the others count as scheduled.
 */
function loadStandingsInputs(app, category) {
  const teams = app
    .findRecordsByFilter('teams', 'category = {:c} && status = "approved"', 'name', 0, 0, {
      c: category.id,
    })
    .map((t) => ({ id: t.id, name: t.getString('name') }))
  const approved = {}
  teams.forEach((t) => (approved[t.id] = true))
  const games = []
  const tiebreaks = []
  standingsRounds(app, category.id).forEach((round) => {
    const list = isTiebreak(round) ? tiebreaks : games
    app
      .findRecordsByFilter('games', 'round = {:r} && opponent != ""', 'sequence,created', 0, 0, {
        r: round.id,
      })
      .forEach((g) => {
        const a = g.getString('team')
        const b = g.getString('opponent')
        if (!approved[a] || !approved[b]) return
        const done = g.getString('status') === 'completed'
        list.push({
          id: g.id,
          a,
          b,
          status: done ? 'finalized' : 'scheduled',
          input: done ? parseJson(g.getString('values'), null) : null,
        })
      })
  })
  return { teams, games, tiebreaks }
}

/** M15-02: the games of the category's knock-out rounds with their winner, in playing order. */
function knockoutGames(app, category) {
  const list = []
  app
    .findRecordsByFilter('rounds', 'category = {:c}', 'position,key', 0, 0, { c: category.id })
    .filter(isKnockout)
    .forEach((round) => {
      const games = app.findRecordsByFilter(
        'games',
        'round = {:r} && opponent != ""',
        'sequence,created',
        0,
        0,
        { r: round.id },
      )
      const size = parseJson(round.getString('pairing'), {}).size || games.length * 2
      games.forEach((g) => {
        const result =
          g.getString('status') === 'completed' ? parseJson(g.getString('result'), null) : null
        list.push({
          a: g.getString('team'),
          b: g.getString('opponent'),
          size,
          winner: result && result.knockout ? result.knockout.winner : null,
        })
      })
    })
  return list
}

/**
 * The category's live standings: configuration, inputs and result, with the final placing once
 * there are knock-out games (M15-02).
 */
function standings(app, category) {
  const config = configOf(category)
  const inputs = loadStandingsInputs(app, category)
  const result = engine().computeStandings(config, inputs.teams, inputs.games, inputs.tiebreaks)
  const knockout = knockoutGames(app, category)
  if (knockout.length) {
    inputs.knockout = knockout
    result.placing = engine().computePlacing(result, knockout)
  }
  return { config, inputs, result }
}

/**
 * GET /api/categories/{id}/standings (event staff): the live standings and every game of the
 * category with its result, for the standings page and its results grid (M12-14).
 */
function standingsPayload(app, auth, categoryId) {
  const access = require(`${__hooks}/lib/access.js`)
  const category = app.findRecordById('categories', categoryId)
  const eventId = category.getString('event')
  const staff =
    access.isVerifiedUser(auth) &&
    (access.isAdmin(app, auth) ||
      access.hasEventRole(app, auth, eventId, ['event_manager', 'head_judge', 'judge']))
  if (!staff) {
    throw new ForbiddenError('Only event staff can see the standings.', {
      _error: new ValidationError('staff_only', 'Only event staff can see the standings.'),
    })
  }
  const { config, result } = standings(app, category)
  return { config, result, games: gameRows(app, category.id) }
}

/** Every head-to-head game of a category with its state and result, in playing order. */
function gameRows(app, categoryId) {
  const rounds = app.findRecordsByFilter('rounds', 'category = {:c}', 'position,key', 0, 0, {
    c: categoryId,
  })
  const rows = []
  rounds.forEach((round) => {
    app
      .findRecordsByFilter('games', 'round = {:r} && opponent != ""', 'sequence,created', 0, 0, {
        r: round.id,
      })
      .forEach((g) => {
        const sheet = require(`${__hooks}/lib/judging.js`).sheetFor(app, g.id)
        rows.push({
          id: g.id,
          round: {
            id: round.id,
            key: round.getString('key'),
            name: round.getString('name'),
            // M12-18: knock-out games are not part of the standings or the results grid.
            knockout: isKnockout(round),
            // M12-19: tie-break games only order teams that are otherwise equal.
            tiebreak: isTiebreak(round),
          },
          team: g.getString('team'),
          opponent: g.getString('opponent'),
          table: g.getString('table'),
          sequence: g.getInt('sequence'),
          status: g.getString('status'),
          sheet: sheet ? sheet.getString('status') : '',
          result: parseJson(g.getString('result'), null),
        })
      })
  })
  return rows
}

module.exports = {
  isKnockout,
  isTiebreak,
  evaluate,
  standingsRounds,
  loadStandingsInputs,
  standings,
  standingsPayload,
  gameRows,
  categoryTables,
  generateRound,
  clearRound,
  FORMATS,
  formatOf,
  isHeadToHead,
  configOf,
  validateCategory,
  prepareGame,
  storedResult,
  parseJson,
}
