/// <reference path="../pb_data/types.d.ts" />

// Repairs databases that applied an early version of 1765900000_m12_head_to_head.js or
// 1766000000_m13_future_innovators.js. An applied migration never runs again, so they miss what
// was added to those files later. On every other database this changes nothing.
//
// - games: one game per round, team, *opponent* and attempt. Without the opponent in the index a
//   team could have one game per round only, so no round robin could be created.
// - corrections.round: the deliberation round a correction is entered in, and its update rule.

const GAME_INDEX = 'idx_games_round_team_attempt'
const ROUND_GUARD = '(@request.body.round:isset = false || @request.body.round = round)'

migrate(
  (app) => {
    const games = app.findCollectionByNameOrId('games')
    const current = games.indexes.filter((i) => i.includes(GAME_INDEX))[0]
    if (!current || !current.includes('opponent')) {
      games.indexes = games.indexes
        .filter((i) => !i.includes(GAME_INDEX))
        .concat([
          `CREATE UNIQUE INDEX \`${GAME_INDEX}\` ON \`games\` (\`round\`, \`team\`, \`opponent\`, \`attempt\`)`,
        ])
      app.save(games)
    }

    const corrections = app.findCollectionByNameOrId('corrections')
    if (!corrections.fields.getByName('round')) {
      corrections.fields.add(
        new RelationField({
          name: 'round',
          required: true,
          collectionId: app.findCollectionByNameOrId('rounds').id,
          maxSelect: 1,
          cascadeDelete: true,
        }),
      )
      app.save(corrections)
    }
    if (corrections.updateRule && !corrections.updateRule.includes('@request.body.round')) {
      corrections.updateRule = `${corrections.updateRule} && ${ROUND_GUARD}`
      app.save(corrections)
    }
  },
  () => {
    // Nothing to undo: the earlier migrations already describe this schema.
  },
)
