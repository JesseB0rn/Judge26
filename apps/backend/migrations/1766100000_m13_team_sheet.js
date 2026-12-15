/// <reference path="../pb_data/types.d.ts" />

// M13-15: mixed age groups (Future Innovators 7.7). One judged category can judge the teams of
// several age groups together; each team is graded on its own age group's sheet: `teams.game_rule`
// names that game rule of the category. Empty means the round's game rule, as before.

migrate(
  (app) => {
    const rules = app.findCollectionByNameOrId('game_rules')
    const teams = app.findCollectionByNameOrId('teams')
    teams.fields.add(new RelationField({ name: 'game_rule', collectionId: rules.id, maxSelect: 1 }))
    app.save(teams)
  },
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')
    teams.fields.removeByName('game_rule')
    app.save(teams)
  },
)
