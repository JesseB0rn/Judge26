/// <reference path="../pb_data/types.d.ts" />

// M12: RoboSports head to head (docs/specifications/M12-robosports.md).
// - categories.format: runs (every existing category), head_to_head or judged (M13);
// - categories.head_to_head: the head-to-head configuration (packages/match-engine);
// - games.opponent: the second team of a head-to-head game; games.result: the server-owned
//   game result (points, violations and ball scores per side); a game is unique per round, team,
//   opponent and attempt (a team plays several opponents in one round);
// - rounds.pairing: how the round's games were generated (seed, games per team, rotations);
// - score_sheets.opponent_*: the opponent's sign-off of the sheet (7.8), like team_*;
// - ranking_snapshots.kind: ranking or standings (M12-16).

migrate(
  (app) => {
    const categories = app.findCollectionByNameOrId('categories')
    categories.fields.add(
      new SelectField({
        name: 'format',
        maxSelect: 1,
        values: ['runs', 'head_to_head', 'judged'],
      }),
    )
    categories.fields.add(new JSONField({ name: 'head_to_head', maxSize: 100000 }))
    app.save(categories)
    app
      .db()
      .newQuery("UPDATE categories SET format = 'runs' WHERE format = '' OR format IS NULL")
      .execute()

    const teams = app.findCollectionByNameOrId('teams')
    const games = app.findCollectionByNameOrId('games')
    games.fields.add(
      new RelationField({
        name: 'opponent',
        collectionId: teams.id,
        maxSelect: 1,
        cascadeDelete: true,
      }),
    )
    games.fields.add(new JSONField({ name: 'result', maxSize: 200000 }))
    // A team plays several head-to-head games in one round: one per opponent (and attempt).
    games.indexes = games.indexes.filter((i) => !i.includes('idx_games_round_team_attempt'))
    games.indexes.push(
      'CREATE UNIQUE INDEX `idx_games_round_team_attempt` ON `games` (`round`, `team`, `opponent`, `attempt`)',
      'CREATE INDEX `idx_games_opponent` ON `games` (`opponent`)',
    )
    app.save(games)

    const rounds = app.findCollectionByNameOrId('rounds')
    rounds.fields.add(new JSONField({ name: 'pairing', maxSize: 500000 }))
    app.save(rounds)

    const sheets = app.findCollectionByNameOrId('score_sheets')
    sheets.fields.add(new DateField({ name: 'opponent_confirmed_at' }))
    sheets.fields.add(new DateField({ name: 'opponent_refused_at' }))
    sheets.fields.add(new TextField({ name: 'opponent_refusal_reason', max: 1000 }))
    app.save(sheets)

    const snapshots = app.findCollectionByNameOrId('ranking_snapshots')
    snapshots.fields.add(
      new SelectField({ name: 'kind', maxSelect: 1, values: ['ranking', 'standings'] }),
    )
    app.save(snapshots)
    app
      .db()
      .newQuery("UPDATE ranking_snapshots SET kind = 'ranking' WHERE kind = '' OR kind IS NULL")
      .execute()
  },
  (app) => {
    const categories = app.findCollectionByNameOrId('categories')
    categories.fields.removeByName('format')
    categories.fields.removeByName('head_to_head')
    app.save(categories)
    const games = app.findCollectionByNameOrId('games')
    games.indexes = games.indexes.filter(
      (i) => !i.includes('idx_games_round_team_attempt') && !i.includes('idx_games_opponent'),
    )
    games.indexes.push(
      'CREATE UNIQUE INDEX `idx_games_round_team_attempt` ON `games` (`round`, `team`, `attempt`)',
    )
    games.fields.removeByName('opponent')
    games.fields.removeByName('result')
    app.save(games)
    const rounds = app.findCollectionByNameOrId('rounds')
    rounds.fields.removeByName('pairing')
    app.save(rounds)
    const sheets = app.findCollectionByNameOrId('score_sheets')
    for (const name of [
      'opponent_confirmed_at',
      'opponent_refused_at',
      'opponent_refusal_reason',
    ]) {
      sheets.fields.removeByName(name)
    }
    app.save(sheets)
    const snapshots = app.findCollectionByNameOrId('ranking_snapshots')
    snapshots.fields.removeByName('kind')
    app.save(snapshots)
  },
)
