/// <reference path="../pb_data/types.d.ts" />

// M13: Future Innovators judging (docs/specifications/M13-future-innovators.md).
// - users.organization, users.country: a judge's school or institution and country, so judging
//   groups do not visit teams they are connected to (rule 7.9, M13-08);
// - score_sheets.comment: the judges' note for the deliberation (M13-06), staff only;
// - team_documents.kind: the project report (PDF ≤ 15 MB) and video (≤ 100 MB) of rule 6.3
//   (M13-10); the file limit rises to 100 MB for videos;
// - categories.documents_due: when the report and video are due (M13-10);
// - corrections: the deliberation's correction points per team, with a reason (M13-12); each
//   belongs to a round of the category and counts as one attempt of it in the ranking.

const AUTH = '@request.auth.id != "" && @request.auth.verified = true'
const R = '@request.auth.role_assignments_via_user'
const MINE = `${R}.user ?= @request.auth.id`
const IS_ADMIN = `(${MINE} && ${R}.role ?= "admin")`
const isReviewer = (e) =>
  `(${MINE} && ${R}.event ?= ${e} && (${R}.role ?= "head_judge" || ${R}.role ?= "event_manager"))`

const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo']

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users')
    users.fields.add(new TextField({ name: 'organization', max: 200 }))
    users.fields.add(new TextField({ name: 'country', max: 100 }))
    app.save(users)

    const sheets = app.findCollectionByNameOrId('score_sheets')
    sheets.fields.add(new TextField({ name: 'comment', max: 2000 }))
    app.save(sheets)

    const documents = app.findCollectionByNameOrId('team_documents')
    documents.fields.add(
      new SelectField({ name: 'kind', maxSelect: 1, values: ['other', 'report', 'video'] }),
    )
    const file = documents.fields.getByName('file')
    file.maxSize = 100 * 1024 * 1024
    file.mimeTypes = file.mimeTypes.concat(VIDEO_TYPES)
    app.save(documents)

    const categories = app.findCollectionByNameOrId('categories')
    categories.fields.add(new DateField({ name: 'documents_due' }))
    app.save(categories)

    const teams = app.findCollectionByNameOrId('teams')
    const rounds = app.findCollectionByNameOrId('rounds')
    const E = 'category.event'
    const read = `${AUTH} && (${IS_ADMIN} || ${isReviewer(E)})`
    const write = `${read} && ${E}.status != "archived"`
    const corrections = new Collection({
      type: 'base',
      name: 'corrections',
      listRule: read,
      viewRule: read,
      // The hooks set the author and check the team, the reason and the 50 % limit.
      createRule: write,
      updateRule: `${write} && (@request.body.category:isset = false || @request.body.category = category) && (@request.body.team:isset = false || @request.body.team = team) && (@request.body.round:isset = false || @request.body.round = round)`,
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
        // The deliberation round the correction is entered in (one attempt per correction).
        {
          type: 'relation',
          name: 'round',
          required: true,
          collectionId: rounds.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          type: 'relation',
          name: 'team',
          required: true,
          collectionId: teams.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { type: 'number', name: 'points', required: false },
        { type: 'text', name: 'reason', required: true, min: 3, max: 1000 },
        { type: 'relation', name: 'created_by', collectionId: users.id, maxSelect: 1 },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX `idx_corrections_category` ON `corrections` (`category`)',
        'CREATE INDEX `idx_corrections_team` ON `corrections` (`team`)',
      ],
    })
    app.save(corrections)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('corrections'))
    const remove = (name, fields) => {
      const collection = app.findCollectionByNameOrId(name)
      fields.forEach((f) => collection.fields.removeByName(f))
      app.save(collection)
    }
    remove('categories', ['documents_due'])
    const documents = app.findCollectionByNameOrId('team_documents')
    documents.fields.removeByName('kind')
    const file = documents.fields.getByName('file')
    file.maxSize = 20 * 1024 * 1024
    file.mimeTypes = file.mimeTypes.filter((m) => VIDEO_TYPES.indexOf(m) === -1)
    app.save(documents)
    remove('score_sheets', ['comment'])
    remove('users', ['organization', 'country'])
  },
)
