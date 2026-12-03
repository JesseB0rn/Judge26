/// <reference path="../pb_data/types.d.ts" />

// E4-03 (ANI-81): share cards. One PNG per event (category "") and per category, drawn by the
// web app and uploaded through POST /api/events/{id}/share-cards (hooks/share.pb.js). Link
// previews of the live pages use them. Readable while the event is public; never written
// directly.

migrate(
  (app) => {
    const events = app.findCollectionByNameOrId('events')
    const categories = app.findCollectionByNameOrId('categories')
    const PUBLIC = '(event.status = "published" || event.status = "archived")'
    const cards = new Collection({
      type: 'base',
      name: 'share_cards',
      listRule: PUBLIC,
      viewRule: PUBLIC,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        {
          type: 'relation',
          name: 'event',
          required: true,
          collectionId: events.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          type: 'relation',
          name: 'category',
          collectionId: categories.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          type: 'file',
          name: 'image',
          required: true,
          maxSelect: 1,
          maxSize: 2 * 1024 * 1024,
          mimeTypes: ['image/png'],
        },
        { type: 'autodate', name: 'created', onCreate: true },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_share_cards_event_category ON share_cards (event, category)',
      ],
    })
    app.save(cards)
  },
  (app) => {
    app.delete(app.findCollectionByNameOrId('share_cards'))
  },
)
