/// <reference path="../../pb_data/types.d.ts" />

/** Builds ranking engine inputs from the stored rounds, approved teams and games. */
function loadInputs(app, categoryId) {
  const rounds = app.findRecordsByFilter('rounds', 'category = {:c}', 'position,key', 0, 0, {
    c: categoryId,
  })
  const keyById = {}
  rounds.forEach((r) => (keyById[r.id] = r.getString('key')))

  const teams = app.findRecordsByFilter(
    'teams',
    'category = {:c} && status = "approved"',
    'name',
    0,
    0,
    {
      c: categoryId,
    },
  )
  const inputs = teams.map((t) => ({ id: t.id, name: t.getString('name'), games: [] }))
  const byTeam = {}
  inputs.forEach((t) => (byTeam[t.id] = t))

  if (rounds.length) {
    const games = app.findRecordsByFilter(
      'games',
      'round.category = {:c} && status != "scheduled"',
      'created',
      0,
      0,
      { c: categoryId },
    )
    games.forEach((g) => {
      const team = byTeam[g.getString('team')]
      if (!team) return
      const status = g.getString('status')
      const time = g.getInt('time_ms')
      team.games.push({
        round: keyById[g.getString('round')],
        attempt: g.getInt('attempt') || 1,
        status,
        points: status === 'completed' ? g.getFloat('points') : null,
        // PocketBase stores empty numbers as 0; a run time of 0 ms means "no time recorded".
        timeMs: status === 'completed' && time > 0 ? time : null,
      })
    })
    // M13-12: deliberation corrections count as attempts of their round.
    require(`${__hooks}/lib/judged.js`)
      .correctionGames(app, categoryId, keyById)
      .forEach((c) => {
        const team = byTeam[c.team]
        if (team) team.games.push(c.game)
      })
  }
  return inputs
}

/**
 * The category's ranking configuration with the event's run time precision applied (M10-20):
 * times are cut to it before ranking. Live rankings and new snapshots use this; snapshots store
 * it, so a later precision change leaves them as they are.
 */
function effectiveConfig(app, category, config) {
  const engine = require(`${__hooks}/lib/ranking-engine.js`)
  let decimals = 0
  try {
    decimals = app.findRecordById('events', category.getString('event')).getInt('time_decimals')
  } catch (_) {
    // Category templates have no event: whole seconds.
  }
  const effective = engine.withTimeDecimals(config, decimals)
  // M15-10: most teams get no correction; that does not make them provisional.
  const judged = require(`${__hooks}/lib/judged.js`)
  if (!judged.isJudged(category)) return effective
  const optional = judged.deliberationKeys(effective)
  return Object.assign({}, effective, {
    rounds: effective.rounds.map((r) =>
      optional.indexOf(r.key) === -1 ? r : Object.assign({}, r, { optional: true }),
    ),
  })
}

module.exports = { loadInputs, effectiveConfig }
