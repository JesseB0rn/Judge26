/// <reference path="../pb_data/types.d.ts" />

// Public score sheet preview: per game rule, managers may let the public try the active
// (latest published) score sheet on the live pages. Off by default. Served by
// GET /api/public/game-rules/{id}/preview (hooks/live.pb.js). See docs/specifications/M6-live.md.

migrate(
  (app) => {
    const gameRules = app.findCollectionByNameOrId('game_rules')
    gameRules.fields.add(new BoolField({ name: 'public_preview' }))
    app.save(gameRules)
  },
  (app) => {
    const gameRules = app.findCollectionByNameOrId('game_rules')
    gameRules.fields.removeByName('public_preview')
    app.save(gameRules)
  },
)
