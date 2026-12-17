/// <reference path="../pb_data/types.d.ts" />

// M14: judges per match. games.judges are assigned to one match, in addition to the judges of
// its table (tables.judges, M8-E). They score it like table judges do, so every rule that lets
// a table's judges read a score sheet lets the match's judges read it too.

const RULES = ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']
const TABLE_JUDGE = 'game.table.judges.id ?= @request.auth.id'
const EITHER = `(${TABLE_JUDGE} || game.judges.id ?= @request.auth.id)`

// JSVM boxes rule strings; normalize to plain text.
function ruleText(value) {
  return value === null || value === undefined ? null : String(value)
}

function rewriteRules(app, from, to) {
  app.findAllCollections().forEach((collection) => {
    let changed = false
    RULES.forEach((name) => {
      const rule = ruleText(collection[name])
      if (rule === null || rule.indexOf(from) === -1) return
      collection[name] = rule.split(from).join(to)
      changed = true
    })
    if (changed) app.save(collection)
  })
}

migrate(
  (app) => {
    const games = app.findCollectionByNameOrId('games')
    const users = app.findCollectionByNameOrId('users')
    games.fields.add(new RelationField({ name: 'judges', collectionId: users.id, maxSelect: 10 }))
    app.save(games)
    rewriteRules(app, TABLE_JUDGE, EITHER)
  },
  (app) => {
    rewriteRules(app, EITHER, TABLE_JUDGE)
    const games = app.findCollectionByNameOrId('games')
    games.fields.removeByName('judges')
    app.save(games)
  },
)
