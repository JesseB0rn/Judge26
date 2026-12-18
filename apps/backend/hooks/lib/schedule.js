/// <reference path="../../pb_data/types.d.ts" />

// M5: teams are ordered on a table within a round; round phases carry the time budget.

/**
 * Who judges a match (M14): the judges of its table (M8-E) and the judges assigned to the match
 * itself, without duplicates. `table` may be passed when it is already loaded.
 */
function gameJudges(app, game, table) {
  const ids = []
  const tableId = game.getString('table')
  if (tableId) {
    ;(table || app.findRecordById('tables', tableId))
      .getStringSlice('judges')
      .forEach((id) => ids.push(id))
  }
  game.getStringSlice('judges').forEach((id) => {
    if (ids.indexOf(id) === -1) ids.push(id)
  })
  return ids
}

function placementIssues(app, game, round) {
  const tableId = game.getString('table')
  const sequence = game.getInt('sequence')
  if (!tableId) {
    return sequence === 0
      ? []
      : [
          {
            field: 'sequence',
            code: 'table_required',
            message: 'Assign a table before setting the team sequence.',
          },
        ]
  }

  const issues = []
  const table = app.findRecordById('tables', tableId)
  const eventId = app.findRecordById('categories', round.getString('category')).getString('event')

  if (table.getString('event') !== eventId) {
    issues.push({
      field: 'table',
      code: 'invalid_table',
      message: 'The table belongs to a different event.',
    })
  } else {
    if (!table.getBool('active')) {
      issues.push({
        field: 'table',
        code: 'table_inactive',
        message: 'The table is deactivated.',
      })
    }
    const categories = table.getStringSlice('categories')
    if (categories.length > 0 && !categories.includes(round.getString('category'))) {
      issues.push({
        field: 'table',
        code: 'incompatible_category',
        message: 'The table is not available for this category.',
      })
    }
    // A game that is over needs nobody any more.
    if (game.getString('status') === 'scheduled' && !gameJudges(app, game, table).length) {
      issues.push({
        field: 'table',
        code: 'missing_table_judge',
        message: 'A game has no judge yet. Assign one to it or to its table.',
      })
    }
  }

  if (sequence < 1) {
    issues.push({
      field: 'sequence',
      code: 'required',
      message: 'The team sequence must be a positive number.',
    })
  } else if (
    exists(
      app,
      'games',
      'round = {:round} && table = {:table} && sequence = {:sequence} && id != {:id}',
      {
        round: round.id,
        table: tableId,
        sequence,
        id: game.id,
      },
    )
  ) {
    issues.push({
      field: 'sequence',
      code: 'sequence_in_use',
      message: 'That sequence number is already used on this table in this round.',
    })
  }

  return issues
}

function exists(app, collection, filter, params) {
  return app.findRecordsByFilter(collection, filter, '', 1, 0, params).length > 0
}

// A game without judges is reported by the validation (M4-13) but does not block placing or
// generating games: tables, games and judges are set up in any order (M8-E, M14).
const WARNINGS_ONLY = ['missing_table_judge']

function checkPlacement(app, game, round) {
  const issues = placementIssues(app, game, round).filter(
    (issue) => WARNINGS_ONLY.indexOf(issue.code) === -1,
  )
  if (issues.length) {
    const { fieldError } = require(`${__hooks}/lib/errors.js`)
    fieldError(issues[0].field, issues[0].code, issues[0].message)
  }
}

function gameKey(roundId, teamId) {
  return `${roundId}:${teamId}`
}

/** Active tables a category may use at all: its own and those for every category, in board order. */
function allowedTables(app, category) {
  return app
    .findRecordsByFilter('tables', 'event = {:e} && active = true', 'position,name', 0, 0, {
      e: category.getString('event'),
    })
    .filter((table) => {
      const categories = table.getStringSlice('categories')
      return !categories.length || categories.indexOf(category.id) !== -1
    })
}

/**
 * Tables the app places a category's games on (M15-04): its own tables; without any, the tables
 * for every category, except those where games of another format take place (a judging group is
 * no robot game table).
 */
function eligibleTables(app, category) {
  const allowed = allowedTables(app, category)
  const own = allowed.filter((table) => table.getStringSlice('categories').length > 0)
  if (own.length) return own
  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  const format = h2h.formatOf(category)
  const others = app
    .findRecordsByFilter('categories', 'event = {:e}', '', 0, 0, { e: category.getString('event') })
    .filter((c) => h2h.formatOf(c) !== format)
    .map((c) => c.id)
  return allowed.filter(
    (table) =>
      !others.some((id) =>
        exists(app, 'games', 'table = {:table} && round.category = {:category}', {
          table: table.id,
          category: id,
        }),
      ),
  )
}

/**
 * Creates missing first-attempt games and assigns all unplaced games to a table and per-table
 * sequence. Assignment choices are deterministic and balanced by game count within each round.
 * With `categoryId` (M14) only that category's games, so one category without a table does not
 * hold up the others.
 */
function generate(app, eventId, dryRun, categoryId) {
  const rounds = app
    .findRecordsByFilter('rounds', 'category.event = {:event}', 'position', 0, 0, {
      event: eventId,
    })
    .filter((r) => !categoryId || r.getString('category') === categoryId)
  const teams = app.findRecordsByFilter(
    'teams',
    'event = {:event} && status = "approved"',
    'name',
    0,
    0,
    { event: eventId },
  )
  const tables = app.findRecordsByFilter('tables', 'event = {:event}', 'position,name', 0, 0, {
    event: eventId,
  })
  const gameRecords = app.findRecordsByFilter(
    'games',
    'round.category.event = {:event}',
    'created',
    0,
    0,
    { event: eventId },
  )
  // M12, M13: head-to-head and judged rounds have their own generator
  // (POST /api/rounds/{id}/pairing); their games are left as they are.
  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  const headToHead = {}
  const categoryCode = {}
  const categoryTables = {}
  app
    .findRecordsByFilter('categories', 'event = {:event}', '', 0, 0, { event: eventId })
    .forEach((c) => {
      categoryCode[c.id] = c.getString('code') || c.getString('name')
      if (h2h.formatOf(c) !== 'runs') headToHead[c.id] = true
      else categoryTables[c.id] = eligibleTables(app, c)
    })
  const roundCategory = {}
  rounds.forEach((r) => (roundCategory[r.id] = r.getString('category')))
  const runGames = gameRecords.filter((g) => {
    const category = roundCategory[g.getString('round')]
    return !!category && !headToHead[category]
  })
  const gamesByKey = new Set(
    runGames.map((game) => gameKey(game.getString('round'), game.getString('team'))),
  )
  const plans = runGames.map((record) => ({
    id: record.id,
    record,
    roundId: record.getString('round'),
    teamId: record.getString('team'),
    categoryId: app.findRecordById('rounds', record.getString('round')).getString('category'),
    teamName: app.findRecordById('teams', record.getString('team')).getString('name'),
    tableId: record.getString('table'),
    sequence: record.getInt('sequence'),
    created: false,
  }))

  let nextId = 0
  for (const round of rounds) {
    const categoryId = round.getString('category')
    if (headToHead[categoryId]) continue
    for (const team of teams) {
      if (team.getString('category') !== categoryId) continue
      if (gamesByKey.has(gameKey(round.id, team.id))) continue
      plans.push({
        id: `missing:${round.id}:${team.id}:${++nextId}`,
        record: null,
        roundId: round.id,
        teamId: team.id,
        categoryId,
        teamName: team.getString('name'),
        tableId: '',
        sequence: 0,
        created: true,
      })
    }
  }

  const unplaced = []
  const groups = new Map()
  for (const plan of plans) {
    if (!groups.has(plan.roundId)) groups.set(plan.roundId, [])
    groups.get(plan.roundId).push(plan)
  }

  for (const [roundId, roundPlans] of groups) {
    const used = new Map()
    const counts = new Map()
    for (const plan of roundPlans) {
      if (!plan.tableId) continue
      if (!used.has(plan.tableId)) used.set(plan.tableId, new Set())
      if (plan.sequence > 0) used.get(plan.tableId).add(plan.sequence)
      counts.set(plan.tableId, (counts.get(plan.tableId) || 0) + 1)
    }

    for (const plan of roundPlans.sort((a, b) => a.teamName.localeCompare(b.teamName))) {
      if (plan.tableId && plan.sequence > 0) {
        const issues = placementIssues(
          app,
          plan.record,
          app.findRecordById('rounds', roundId),
        ).filter((issue) => WARNINGS_ONLY.indexOf(issue.code) === -1)
        if (issues.length) {
          unplaced.push({
            gameId: plan.id,
            label: plan.teamName,
            category: categoryCode[plan.categoryId],
            reasons: [issues[0].code],
          })
        }
        continue
      }

      const candidates = categoryTables[plan.categoryId]
      if (!candidates.length) {
        unplaced.push({
          gameId: plan.id,
          label: plan.teamName,
          category: categoryCode[plan.categoryId],
          reasons: [
            tables.some((table) => table.getBool('active'))
              ? 'no_compatible_table'
              : 'no_active_table',
          ],
        })
        continue
      }
      const table = candidates.reduce((best, candidate) => {
        if (!best) return candidate
        const candidateCount = counts.get(candidate.id) || 0
        const bestCount = counts.get(best.id) || 0
        return candidateCount < bestCount ? candidate : best
      }, null)
      plan.tableId = table.id
      if (!used.has(table.id)) used.set(table.id, new Set())
      const tableSequences = used.get(table.id)
      plan.sequence = Math.max(0, ...tableSequences) + 1
      tableSequences.add(plan.sequence)
      counts.set(table.id, (counts.get(table.id) || 0) + 1)
    }
  }

  if (unplaced.length) {
    return {
      status: 'infeasible',
      message: 'Some teams could not be assigned to an active table of their category.',
      placedCount: plans.length - unplaced.length,
      unplaced,
    }
  }

  const placements = plans.map((plan) => ({
    gameId: plan.id,
    table: plan.tableId,
    sequence: plan.sequence,
    label: plan.teamName,
  }))
  const createdGames = plans.filter((plan) => plan.created).length
  if (dryRun) return { status: 'complete', placements, created_games: createdGames }

  app.runInTransaction((tx) => {
    const records = new Map()
    for (const plan of plans) {
      if (plan.created) continue
      const record = tx.findRecordById('games', plan.id)
      record.set('table', '')
      record.set('sequence', 0)
      tx.save(record)
      records.set(plan.id, record)
    }
    for (const plan of plans) {
      if (!plan.created) continue
      const record = new Record(tx.findCollectionByNameOrId('games'))
      record.set('round', plan.roundId)
      record.set('team', plan.teamId)
      record.set('attempt', 1)
      record.set('status', 'scheduled')
      record.set('table', plan.tableId)
      record.set('sequence', plan.sequence)
      tx.save(record)
      records.set(plan.id, record)
    }
    for (const plan of plans) {
      if (plan.created) continue
      const record = records.get(plan.id)
      record.set('table', plan.tableId)
      record.set('sequence', plan.sequence)
      tx.save(record)
    }
  })

  return { status: 'complete', placements, created_games: createdGames }
}

const DEFAULT_JUDGES_PER_TABLE = 2
const MAX_JUDGES_PER_TABLE = 10

/** Judge slots of a table: its category's setting when it has exactly one category (M8-E). */
function judgeSlots(app, table) {
  const categories = table.getStringSlice('categories')
  if (categories.length !== 1) return MAX_JUDGES_PER_TABLE
  try {
    const category = app.findRecordById('categories', categories[0])
    return category.getInt('judges_per_table') || DEFAULT_JUDGES_PER_TABLE
  } catch (_) {
    return DEFAULT_JUDGES_PER_TABLE
  }
}

/** Judges of a table must be judges or head judges of the event, within the slots. */
function checkTableJudges(app, table) {
  const { fieldError } = require(`${__hooks}/lib/errors.js`)
  const access = require(`${__hooks}/lib/access.js`)
  const judges = table.getStringSlice('judges')
  const eventId = table.getString('event')
  for (const judgeId of judges) {
    if (!access.hasEventRole(app, { id: judgeId }, eventId, ['judge', 'head_judge'])) {
      fieldError('judges', 'invalid_judge', 'The assigned judges must be judges of this event.')
    }
  }
  const original = table.original()
  const grew = !original || judges.length > original.getStringSlice('judges').length
  if (grew && judges.length > judgeSlots(app, table)) {
    fieldError('judges', 'too_many_judges', 'The table has no free judge slot.')
  }
}

/** M14: judges newly assigned to a match must be judges or head judges of the event. */
function checkGameJudges(app, game, eventId) {
  const original = game.isNew() ? [] : game.original().getStringSlice('judges')
  const access = require(`${__hooks}/lib/access.js`)
  game.getStringSlice('judges').forEach((id) => {
    if (original.indexOf(id) !== -1) return
    if (!access.hasEventRole(app, { id }, eventId, ['judge', 'head_judge'])) {
      const { fieldError } = require(`${__hooks}/lib/errors.js`)
      fieldError('judges', 'invalid_judge', 'The assigned judges must be judges of this event.')
    }
  })
}

/**
 * POST /api/events/{id}/schedule/judges { games: [id], add?: [judge], remove?: [judge],
 * expected: { game: updated } } (M14). Adds judges to and removes them from all these matches,
 * as one write: refused with 409 when one of the matches changed since the client loaded it.
 * Judges of the match's table are not touched. Returns the changed matches.
 */
function setGameJudges(app, eventId, body) {
  const ids = (list) =>
    (Array.isArray(list) ? list : []).filter(
      (id, i, all) => typeof id === 'string' && id && all.indexOf(id) === i,
    )
  const invalid = (code, message) => {
    throw new BadRequestError(message, { _error: new ValidationError(code, message) })
  }
  const gameIds = ids(body.games)
  const add = ids(body.add)
  const remove = ids(body.remove)
  if (!gameIds.length) invalid('games_required', 'Choose the games to assign judges to.')
  const expected = body.expected && typeof body.expected === 'object' ? body.expected : {}
  return gameIds.map((id) => {
    let game
    try {
      game = app.findRecordById('games', id)
    } catch (_) {
      game = null
    }
    const round = game && app.findRecordById('rounds', game.getString('round'))
    const category = round && app.findRecordById('categories', round.getString('category'))
    if (!category || category.getString('event') !== eventId) {
      invalid('game_not_found', 'The game was not found.')
    }
    if (expected[id] !== game.getString('updated')) {
      const message = 'The game was changed by someone else. Reload and try again.'
      throw new ApiError(409, message, {
        _error: new ValidationError('changed_meanwhile', message),
      })
    }
    const before = game.getStringSlice('judges')
    const kept = before.filter((judge) => remove.indexOf(judge) === -1)
    const after = kept.concat(add.filter((judge) => kept.indexOf(judge) === -1))
    if (after.join() !== Array.from(before).join()) {
      game.set('judges', after)
      app.save(game)
    }
    return { id, judges: after, updated: game.getString('updated') }
  })
}

function hasScheduledGames(app, tableId) {
  return exists(app, 'games', 'table = {:table}', { table: tableId })
}

function validateEvent(app, eventId) {
  const games = app.findRecordsByFilter(
    'games',
    'round.category.event = {:event}',
    'round,table,sequence',
    0,
    0,
    { event: eventId },
  )
  const issues = []
  // M13-08: a judged visit by a group with a judge of the team's organization or country.
  const judged = require(`${__hooks}/lib/judged.js`)
  const judgedCategory = {}
  const runsCategory = {}
  const h2h = require(`${__hooks}/lib/head_to_head.js`)
  // M14: judges by round and time slot, to find one needed at two tables at once.
  const slots = {}
  app
    .findRecordsByFilter('categories', 'event = {:event}', '', 0, 0, { event: eventId })
    .forEach((c) => {
      judgedCategory[c.id] = judged.isJudged(c)
      runsCategory[c.id] = h2h.formatOf(c) === 'runs'
    })
  for (const game of games) {
    if (!game.getString('table')) {
      issues.push({
        code: 'missing_table',
        field: 'table',
        gameId: game.id,
        message: 'Assign this team to a table.',
      })
      continue
    }
    const round = app.findRecordById('rounds', game.getString('round'))
    for (const issue of placementIssues(app, game, round)) {
      issues.push({ ...issue, gameId: game.id })
    }
    const key = `${round.id}:${game.getInt('sequence')}`
    ;(slots[key] = slots[key] || []).push({
      game,
      own: game.getStringSlice('judges'),
      judges: gameJudges(app, game),
      // Tables of run rounds do not play in step; only a judge chosen for a match counts there.
      strict: !runsCategory[round.getString('category')],
    })
    if (judgedCategory[round.getString('category')]) {
      const names = judged.conflictingJudges(
        app,
        app.findRecordById('teams', game.getString('team')),
        app.findRecordById('tables', game.getString('table')),
        game,
      )
      if (names.length) {
        issues.push({
          code: 'conflict_of_interest',
          field: 'table',
          gameId: game.id,
          judges: names,
          message: `A judge of this judging group shares the team's organization or country: ${names.join(', ')}.`,
        })
      }
    }
  }
  Object.keys(slots).forEach((key) => {
    const list = slots[key]
    list.forEach((a, i) => {
      const clashes = list.filter(
        (b, j) => i !== j && a.game.getString('table') !== b.game.getString('table'),
      )
      const twice = a.judges.filter((id) =>
        clashes.some(
          (b) =>
            b.judges.indexOf(id) !== -1 &&
            (a.strict || a.own.indexOf(id) !== -1 || b.own.indexOf(id) !== -1),
        ),
      )
      if (!twice.length) return
      const names = twice.map((id) => app.findRecordById('users', id).getString('name') || id)
      issues.push({
        code: 'judge_double_booked',
        field: 'judges',
        gameId: a.game.id,
        judges: names,
        message: `Needed at two tables at the same time: ${names.join(', ')}.`,
      })
    })
  })
  return issues
}

module.exports = {
  allowedTables,
  eligibleTables,
  gameJudges,
  checkGameJudges,
  setGameJudges,
  DEFAULT_JUDGES_PER_TABLE,
  judgeSlots,
  checkTableJudges,
  checkPlacement,
  generate,
  hasScheduledGames,
  validateEvent,
}
