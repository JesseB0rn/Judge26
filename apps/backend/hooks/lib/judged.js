/// <reference path="../../pb_data/types.d.ts" />

// M13: judged categories (WRO Future Innovators). Judging groups are tables, a visit is a game
// (attempt = the team's visit number), a session is a time slot. See
// docs/specifications/M13-future-innovators.md.

function engine() {
  return require(`${__hooks}/lib/match-engine.js`)
}

function h2h() {
  return require(`${__hooks}/lib/head_to_head.js`)
}

function fieldError(field, code, message) {
  require(`${__hooks}/lib/errors.js`).fieldError(field, code, message)
}

function badRequest(code, message) {
  throw new BadRequestError(message, { _error: new ValidationError(code, message) })
}

function findById(app, collection, id) {
  if (!id) return null
  try {
    return app.findRecordById(collection, id)
  } catch (_) {
    return null
  }
}

function isJudged(category) {
  return h2h().formatOf(category) === 'judged'
}

/**
 * The judges of a table (judging group) with their organization and country (M13-08); with
 * `game`, also those assigned to that visit (M14).
 */
function groupJudges(app, table, game) {
  const ids = game
    ? require(`${__hooks}/lib/schedule.js`).gameJudges(app, game, table)
    : Array.from(table.getStringSlice('judges'))
  return ids
    .map((id) => findById(app, 'users', id))
    .filter((u) => !!u)
    .map((u) => ({
      id: u.id,
      name: u.getString('name'),
      organization: u.getString('organization'),
      country: u.getString('country'),
    }))
}

function visitGroup(app, table) {
  const judges = groupJudges(app, table)
  return {
    id: table.id,
    organizations: judges.map((j) => j.organization).filter((v) => !!v),
    countries: judges.map((j) => j.country).filter((v) => !!v),
  }
}

function visitTeam(team) {
  return {
    id: team.id,
    organization: team.getString('organization'),
    country: team.getString('country'),
  }
}

/**
 * The judges of the table who share the team's organization or country (rule 7.9, M13-08), as
 * names; empty when there is no conflict.
 */
function conflictingJudges(app, team, table, game) {
  const m = engine()
  const t = visitTeam(team)
  return groupJudges(app, table, game)
    .filter((j) =>
      m.visitConflict(t, {
        id: table.id,
        organizations: j.organization ? [j.organization] : [],
        countries: j.country ? [j.country] : [],
      }),
    )
    .map((j) => j.name || j.id)
}

/**
 * The visits of a judged round (M13-07), for POST /api/rounds/{id}/pairing. Body:
 * { visits_per_team? (default 2) }. Returns the games to store and the summary.
 */
function visitRound(app, teams, tables, seed, body) {
  const raw = body.visits_per_team
  const perTeam = raw === undefined || raw === null || raw === '' ? 2 : Number(raw)
  if (!Number.isInteger(perTeam) || perTeam < 1 || perTeam > 20) {
    fieldError('visits_per_team', 'range', 'Visits per team must be a whole number from 1 to 20.')
  }
  const names = {}
  teams.forEach((t) => (names[t.id] = t.getString('name')))
  const tableById = {}
  tables.forEach((t) => (tableById[t.id] = t))
  const plan = engine().planVisits(
    teams.map(visitTeam),
    tables.map((t) => visitGroup(app, t)),
    { visitsPerTeam: perTeam, seed },
  )
  if (!plan.ok) {
    const issue = plan.issues[0]
    if (issue.path.indexOf('teams.') === 0) {
      const id = issue.path.slice('teams.'.length)
      fieldError(
        'visits_per_team',
        'not_enough_groups',
        `Only a few judging groups may visit ${names[id] || id}: their judges share its organization or country. Add judging groups or lower the visits per team.`,
      )
    }
    fieldError('visits_per_team', issue.code, issue.message)
  }
  const games = plan.visits.map((v) => ({
    team: { id: v.team, name: names[v.team] },
    opponent: null,
    table: { id: v.group, name: tableById[v.group].getString('name') },
    sequence: v.session + 1,
    attempt: v.visit,
    rotation: v.session + 1,
  }))
  const summary = {
    kind: 'visits',
    seed,
    visits_per_team: perTeam,
    games_per_team: perTeam,
    rest: 0,
    tables: tables.map((t) => t.id),
    teams: teams.length,
    rotations: plan.sessions,
    slots: plan.sessions,
    byes: [],
    gaps: plan.gaps.map((g) => ({
      table: g.group,
      name: tableById[g.group].getString('name'),
      session: g.session + 1,
    })),
  }
  return { games, summary }
}

/**
 * M15-09: the deliberation, which takes corrections and no visits: the round whose attempts the
 * ranking adds up, or one that already has corrections. The app has the same rule
 * (modules/judged/lib.ts).
 */
function isDeliberation(app, category, round) {
  const config = h2h().parseJson(category.getString('ranking'), null)
  if (deliberationKeys(config).indexOf(round.getString('key')) !== -1) return true
  return (
    app.findRecordsByFilter('corrections', 'round = {:r}', '', 1, 0, { r: round.id }).length > 0
  )
}

/** The keys of the rounds whose attempts are added (corrections), if there are others too. */
function deliberationKeys(config) {
  const rounds = config && Array.isArray(config.rounds) ? config.rounds : []
  const keys = rounds.filter((r) => r.attempts && r.attempts.op === 'ADD').map((r) => r.key)
  return keys.length < rounds.length ? keys : []
}

/** Average points of a team's scored visits in a category, or null (M13-12). */
function visitAverage(app, teamId, categoryId) {
  const games = app.findRecordsByFilter(
    'games',
    'team = {:t} && round.category = {:c} && status = "completed"',
    '',
    0,
    0,
    { t: teamId, c: categoryId },
  )
  if (!games.length) return null
  return games.reduce((s, g) => s + g.getFloat('points'), 0) / games.length
}

/**
 * Correction validation (M13-12): the team and round belong to the judged category; a reason is
 * required (by the field); all corrections of a team together reduce its visit average by at
 * most 50 % (rule 3.5.1).
 */
function validateCorrection(app, record) {
  const category = findById(app, 'categories', record.getString('category'))
  if (!category) return
  if (!isJudged(category)) {
    fieldError('category', 'not_judged', 'Corrections are entered in judged categories.')
  }
  const team = findById(app, 'teams', record.getString('team'))
  if (!team || team.getString('category') !== category.id) {
    fieldError('team', 'invalid_team', 'Choose a team of this category.')
  }
  const round = findById(app, 'rounds', record.getString('round'))
  if (!round || round.getString('category') !== category.id) {
    fieldError('round', 'invalid_round', 'Choose a round of this category.')
  }
  if (!record.getString('reason').trim()) {
    fieldError('reason', 'required', 'Enter the reason for the correction.')
  }
  const points = record.getFloat('points')
  if (!Number.isFinite(points)) fieldError('points', 'invalid_type', 'Points must be a number.')
  const others = app
    .findRecordsByFilter('corrections', 'team = {:t} && id != {:id}', '', 0, 0, {
      t: team.id,
      id: record.id || '',
    })
    .reduce((s, c) => s + c.getFloat('points'), 0)
  const total = others + points
  if (total < 0) {
    const average = visitAverage(app, team.id, category.id)
    const limit = average === null ? 0 : average / 2
    if (-total > limit + 1e-9) {
      fieldError(
        'points',
        'reduction_limit',
        `Corrections can reduce a team's score by at most 50 % (here ${Math.round(limit * 100) / 100} points).`,
      )
    }
  }
}

/**
 * Corrections as ranking engine games (M13-12): every correction is one completed attempt of its
 * round, so the ranking configuration adds them (ADD) to the visits' average.
 */
function correctionGames(app, categoryId, keyById) {
  const list = app.findRecordsByFilter('corrections', 'category = {:c}', 'created', 0, 0, {
    c: categoryId,
  })
  const attempts = {}
  return list
    .filter((c) => !!keyById[c.getString('round')])
    .map((c) => {
      const key = `${c.getString('team')}/${c.getString('round')}`
      attempts[key] = (attempts[key] || 0) + 1
      return {
        team: c.getString('team'),
        game: {
          round: keyById[c.getString('round')],
          attempt: attempts[key],
          status: 'completed',
          points: c.getFloat('points'),
          timeMs: null,
        },
      }
    })
}

/**
 * GET /api/categories/{id}/deliberation (M13-11): every team's visits side by side with their
 * grades and comments, the planned and scored visits, corrections and the live ranking; for the
 * category's head judges, event managers and admins.
 */
function deliberation(app, auth, categoryId) {
  const access = require(`${__hooks}/lib/access.js`)
  const category = findById(app, 'categories', categoryId)
  if (!category) {
    throw new NotFoundError('The category was not found.', {
      _error: new ValidationError('not_found', 'The category was not found.'),
    })
  }
  const eventId = category.getString('event')
  if (
    !access.isVerifiedUser(auth) ||
    !(
      access.isAdmin(app, auth) ||
      access.hasEventRole(app, auth, eventId, ['head_judge', 'event_manager'])
    )
  ) {
    throw new ForbiddenError('Only head judges and event managers see the deliberation.', {
      _error: new ValidationError(
        'reviewers_only',
        'Only head judges and event managers see the deliberation.',
      ),
    })
  }
  if (!isJudged(category)) badRequest('not_judged', 'Only judged categories have a deliberation.')

  const rounds = app.findRecordsByFilter('rounds', 'category = {:c}', 'position,key', 0, 0, {
    c: category.id,
  })
  const tables = {}
  const users = {}
  const tableName = (id) => {
    if (!(id in tables)) {
      const t = findById(app, 'tables', id)
      tables[id] = t ? t.getString('name') : ''
    }
    return tables[id]
  }
  const userName = (id) => {
    if (!id) return ''
    if (!(id in users)) {
      const u = findById(app, 'users', id)
      users[id] = u ? u.getString('name') : ''
    }
    return users[id]
  }
  const teams = app.findRecordsByFilter(
    'teams',
    'category = {:c} && status = "approved"',
    'name',
    0,
    0,
    { c: category.id },
  )
  const byTeam = {}
  const teamRecords = {}
  teams.forEach((t) => (teamRecords[t.id] = t))
  const tableRecords = {}
  const tableRecord = (id) => {
    if (!(id in tableRecords)) tableRecords[id] = findById(app, 'tables', id)
    return tableRecords[id]
  }
  const rows = teams.map((t) => {
    const row = {
      id: t.id,
      name: t.getString('name'),
      organization: t.getString('organization'),
      country: t.getString('country'),
      visits: [],
      corrections: [],
      planned: 0,
      scored: 0,
      average: null,
      correction_total: 0,
      provisional: false,
    }
    byTeam[t.id] = row
    return row
  })

  const rulesets = {}
  const games = app.findRecordsByFilter(
    'games',
    'round.category = {:c}',
    'sequence,attempt',
    0,
    0,
    { c: category.id },
  )
  games.forEach((g) => {
    const row = byTeam[g.getString('team')]
    if (!row) return
    const sheet = require(`${__hooks}/lib/judging.js`).sheetFor(app, g.id)
    const rulesetId = sheet ? sheet.getString('ruleset') : ''
    if (rulesetId && !(rulesetId in rulesets)) {
      const r = findById(app, 'rulesets', rulesetId)
      rulesets[rulesetId] = r ? h2h().parseJson(r.getString('definition'), null) : null
    }
    const status = g.getString('status')
    row.planned += 1
    if (status !== 'scheduled') row.scored += 1
    row.visits.push({
      game: g.id,
      round: g.getString('round'),
      attempt: g.getInt('attempt') || 1,
      session: g.getInt('sequence'),
      group: { id: g.getString('table'), name: tableName(g.getString('table')) },
      // M13-08: judges of the group who share the team's organization or country.
      conflict: tableRecord(g.getString('table'))
        ? conflictingJudges(app, teamRecords[row.id], tableRecord(g.getString('table')), g)
        : [],
      status,
      points: status === 'completed' ? g.getFloat('points') : null,
      sheet: sheet
        ? {
            status: sheet.getString('status'),
            ruleset: rulesetId,
            values: h2h().parseJson(sheet.getString('values'), {}),
            comment: sheet.getString('comment'),
            nominations: h2h().parseJson(sheet.getString('nominations'), null) || [],
            judge: userName(sheet.getString('judge')),
          }
        : null,
    })
  })

  app
    .findRecordsByFilter('corrections', 'category = {:c}', 'created', 0, 0, { c: category.id })
    .forEach((c) => {
      const row = byTeam[c.getString('team')]
      if (!row) return
      row.corrections.push({
        id: c.id,
        round: c.getString('round'),
        points: c.getFloat('points'),
        reason: c.getString('reason'),
        created_by: userName(c.getString('created_by')),
        created: c.getString('created'),
      })
      row.correction_total += c.getFloat('points')
    })

  rows.forEach((row) => {
    const done = row.visits.filter((v) => v.status === 'completed')
    row.average = done.length ? done.reduce((s, v) => s + v.points, 0) / done.length : null
    // M13-T05: visits still to come make the team's average provisional.
    row.provisional = row.visits.some((v) => v.status === 'scheduled')
  })

  // M13-16: the special awards, with the groups' nominations and the decided winner.
  const decisions = {}
  app
    .findRecordsByFilter('award_decisions', 'category = {:c}', '', 0, 0, { c: category.id })
    .forEach((d) => (decisions[d.getString('award')] = d))
  const awards = awardsOf(category).map((a) => {
    const nominated = {}
    rows.forEach((row) =>
      row.visits.forEach((v) => {
        if (v.sheet && v.sheet.nominations.includes(a.key)) {
          nominated[row.id] = (nominated[row.id] || 0) + 1
        }
      }),
    )
    const d = decisions[a.key]
    return {
      key: a.key,
      name: a.name,
      nominations: Object.keys(nominated)
        .map((team) => ({ team, count: nominated[team] }))
        .sort((x, y) => y.count - x.count),
      winner: d
        ? {
            id: d.id,
            team: d.getString('team'),
            decided_by: userName(d.getString('decided_by')),
            updated: d.getString('updated'),
          }
        : null,
    }
  })

  let ranking = null
  const raw = h2h().parseJson(category.getString('ranking'), null)
  if (raw) {
    try {
      const rankingEngine = require(`${__hooks}/lib/ranking-engine.js`)
      const lib = require(`${__hooks}/lib/ranking.js`)
      const config = lib.effectiveConfig(app, category, raw)
      ranking = rankingEngine.rank(
        rankingEngine.compileRankingConfig(config),
        lib.loadInputs(app, category.id),
      )
    } catch (_) {
      ranking = null
    }
  }

  return {
    category: {
      id: category.id,
      name: category.getString('name'),
      code: category.getString('code'),
      event: eventId,
      format: 'judged',
      results_published_at: category.getString('results_published_at'),
      // M13-14: the certificate thresholds (% of ranked teams for gold and silver).
      certificates: certificateThresholds(category),
    },
    rounds: rounds.map((r) => ({
      id: r.id,
      key: r.getString('key'),
      name: r.getString('name'),
      visits: games.some((g) => g.getString('round') === r.id),
      // M15-09: takes corrections, no visits.
      deliberation: isDeliberation(app, category, r),
    })),
    rulesets,
    teams: rows,
    awards,
    ranking,
  }
}

const AWARD_KEY = /^[a-z0-9_]{1,50}$/

/** M13-16: a category's special awards, [{ key, name }]; malformed entries are left out. */
function awardsOf(category) {
  const raw = h2h().parseJson(category.getString('awards'), null)
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (a) => a && typeof a.key === 'string' && AWARD_KEY.test(a.key) && typeof a.name === 'string',
  )
}

/** M13-16: the category's award list must be well formed: unique keys, names of 1–100 chars. */
function validateAwards(category) {
  const raw = h2h().parseJson(category.getString('awards'), null)
  if (raw === null) return
  const bad = (message) => fieldError('awards', 'invalid_awards', message)
  if (!Array.isArray(raw) || raw.length > 20) bad('Give at most 20 awards.')
  const keys = []
  raw.forEach((a) => {
    if (!a || typeof a.key !== 'string' || !AWARD_KEY.test(a.key)) {
      bad('Each award needs a key of lowercase letters, digits and underscores.')
    }
    if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100) {
      bad('Each award needs a name of at most 100 characters.')
    }
    if (keys.includes(a.key)) bad('Each award can only be listed once.')
    keys.push(a.key)
  })
  if (raw.length && !isJudged(category)) {
    fieldError('awards', 'not_judged', 'Only judged categories have special awards.')
  }
}

/** M13-14: the share of ranked teams (in %) that get a gold, then a silver certificate. */
const DEFAULT_CERTIFICATES = { gold: 25, silver: 50 }

/** M13-14: the category's certificate thresholds (`settings.certificates`), or the default. */
function certificateThresholds(category) {
  const settings = h2h().parseJson(category.getString('settings'), null)
  const c = settings && settings.certificates
  return c && Number.isFinite(c.gold) && Number.isFinite(c.silver) ? c : DEFAULT_CERTIFICATES
}

/** M13-14: gold, silver or bronze for a rank among `count` ranked teams (rule 9.3). */
function certificateFor(rank, count, thresholds) {
  // M15-20: the best team gets gold, also among fewer than four teams.
  if (rank === 1) return 'gold'
  const share = (rank / count) * 100
  // The tolerance matches the web app's (modules/judged/lib.ts): 25 % of 4 is exactly rank 1.
  if (share <= thresholds.gold + 1e-9) return 'gold'
  if (share <= thresholds.silver + 1e-9) return 'silver'
  return 'bronze'
}

/** M13-14: thresholds are whole percentages, gold below silver, silver at most 100. */
function validateCertificates(category) {
  const settings = h2h().parseJson(category.getString('settings'), null)
  const c = settings && settings.certificates
  if (c === undefined || c === null) return
  const ok =
    typeof c === 'object' &&
    Number.isInteger(c.gold) &&
    Number.isInteger(c.silver) &&
    c.gold >= 1 &&
    c.gold < c.silver &&
    c.silver <= 100
  if (!ok) {
    fieldError(
      'settings',
      'invalid_certificates',
      'Gold needs a smaller share than silver, both whole percentages up to 100.',
    )
  }
}

/** M13-16: a winner is a team of the category, for one of its awards. */
function validateAwardDecision(app, record) {
  const category = findById(app, 'categories', record.getString('category'))
  if (!category) return
  if (!awardsOf(category).some((a) => a.key === record.getString('award'))) {
    fieldError('award', 'invalid_award', 'Choose an award of this category.')
  }
  const team = findById(app, 'teams', record.getString('team'))
  if (!team || team.getString('category') !== category.id) {
    fieldError('team', 'invalid_team', 'Choose a team of this category.')
  }
}

module.exports = {
  DEFAULT_CERTIFICATES,
  certificateThresholds,
  certificateFor,
  validateCertificates,
  awardsOf,
  validateAwards,
  validateAwardDecision,
  isJudged,
  isDeliberation,
  deliberationKeys,
  visitRound,
  conflictingJudges,
  validateCorrection,
  correctionGames,
  deliberation,
  visitAverage,
}
