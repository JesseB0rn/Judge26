/// <reference path="../../pb_data/types.d.ts" />

// M5: teams are ordered on a table within a round; round phases carry the time budget.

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
    if (!table.getStringSlice('judges').length) {
      issues.push({
        field: 'table',
        code: 'missing_table_judge',
        message: 'Assign a judge to the table before scheduling games there.',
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

// A table without judges is reported by the validation (M4-13) but does not block placing teams:
// on the board (M8-E) teams and judges are assigned in any order.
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

function eligibleTables(tables, categoryId) {
  return tables
    .filter(
      (table) =>
        table.getBool('active') &&
        table.getStringSlice('judges').length > 0 &&
        (!table.getStringSlice('categories').length ||
          table.getStringSlice('categories').includes(categoryId)),
    )
    .sort(
      (a, b) =>
        a.getInt('position') - b.getInt('position') ||
        a.getString('name').localeCompare(b.getString('name')),
    )
}

/**
 * Creates missing first-attempt games and assigns all unplaced games to a table and per-table
 * sequence. Assignment choices are deterministic and balanced by game count within each round.
 */
function generate(app, eventId, dryRun) {
  const rounds = app.findRecordsByFilter('rounds', 'category.event = {:event}', 'position', 0, 0, {
    event: eventId,
  })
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
  app
    .findRecordsByFilter('categories', 'event = {:event}', '', 0, 0, { event: eventId })
    .forEach((c) => {
      if (h2h.formatOf(c) !== 'runs') headToHead[c.id] = true
    })
  const roundCategory = {}
  rounds.forEach((r) => (roundCategory[r.id] = r.getString('category')))
  const runGames = gameRecords.filter((g) => !headToHead[roundCategory[g.getString('round')]])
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
        const issues = placementIssues(app, plan.record, app.findRecordById('rounds', roundId))
        if (issues.length) {
          unplaced.push({ gameId: plan.id, label: `${plan.teamName}`, reasons: [issues[0].code] })
        }
        continue
      }

      const candidates = eligibleTables(tables, plan.categoryId)
      if (!candidates.length) {
        const categoryTables = tables.filter(
          (table) =>
            table.getBool('active') &&
            (!table.getStringSlice('categories').length ||
              table.getStringSlice('categories').includes(plan.categoryId)),
        )
        unplaced.push({
          gameId: plan.id,
          label: plan.teamName,
          reasons: [
            !tables.some((table) => table.getBool('active'))
              ? 'no_active_table'
              : categoryTables.length &&
                  categoryTables.every((table) => !table.getStringSlice('judges').length)
                ? 'missing_table_judge'
                : 'no_compatible_table',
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
      message: 'Some teams could not be assigned to an active table with a judge.',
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
  app
    .findRecordsByFilter('categories', 'event = {:event}', '', 0, 0, { event: eventId })
    .forEach((c) => (judgedCategory[c.id] = judged.isJudged(c)))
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
    if (judgedCategory[round.getString('category')]) {
      const names = judged.conflictingJudges(
        app,
        app.findRecordById('teams', game.getString('team')),
        app.findRecordById('tables', game.getString('table')),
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
  return issues
}

module.exports = {
  DEFAULT_JUDGES_PER_TABLE,
  judgeSlots,
  checkTableJudges,
  checkPlacement,
  generate,
  hasScheduledGames,
  validateEvent,
}
