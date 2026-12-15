/// <reference path="../pb_data/types.d.ts" />

// M13-16: special awards (Future Innovators 9.2), decided by the judges independently of the
// ranking.
// - categories.awards: the category's awards, [{ key, name }] (event managers edit them);
// - score_sheets.nominations: the award keys the visiting group nominates the team for;
// - award_decisions: the winner of an award, one per category and award, chosen by head judges
//   or event managers in the deliberation.

const AUTH = '@request.auth.id != "" && @request.auth.verified = true'
const R = '@request.auth.role_assignments_via_user'
const MINE = `${R}.user ?= @request.auth.id`
const IS_ADMIN = `(${MINE} && ${R}.role ?= "admin")`
const isReviewer = (e) =>
  `(${MINE} && ${R}.event ?= ${e} && (${R}.role ?= "head_judge" || ${R}.role ?= "event_manager"))`

migrate(
  (app) => {
    const categories = app.findCollectionByNameOrId('categories')
    categories.fields.add(new JSONField({ name: 'awards', maxSize: 10000 }))
    app.save(categories)

    const sheets = app.findCollectionByNameOrId('score_sheets')
    sheets.fields.add(new JSONField({ name: 'nominations', maxSize: 2000 }))
    app.save(sheets)

    const teams = app.findCollectionByNameOrId('teams')
    const users = app.findCollectionByNameOrId('users')
    const E = 'category.event'
    const read = `${AUTH} && (${IS_ADMIN} || ${isReviewer(E)})`
    const write = `${read} && ${E}.status != "archived"`
    const decisions = new Collection({
      type: 'base',
      name: 'award_decisions',
      listRule: read,
      viewRule: read,
      // The hooks set the author and check the award and the team.
      createRule: write,
      updateRule: `${write} && (@request.body.category:isset = false || @request.body.category = category) && (@request.body.award:isset = false || @request.body.award = award)`,
      deleteRule: write,
      fields: [
        {
          type: 'relation',
          name: 'category',
          required: true,
          collectionId: categories.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { type: 'text', name: 'award', required: true, max: 50 },
        {
          type: 'relation',
          name: 'team',
          required: true,
          collectionId: teams.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { type: 'relation', name: 'decided_by', collectionId: users.id, maxSelect: 1 },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX `idx_award_decisions_award` ON `award_decisions` (`category`, `award`)',
      ],
    })
    app.save(decisions)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('award_decisions'))
    for (const [name, field] of [
      ['categories', 'awards'],
      ['score_sheets', 'nominations'],
    ]) {
      const collection = app.findCollectionByNameOrId(name)
      collection.fields.removeByName(field)
      app.save(collection)
    }
  },
)
