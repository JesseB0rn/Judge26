/// <reference path="../pb_data/types.d.ts" />

// E4-03 (ANI-81): share cards and link previews. See hooks/lib/share.js.

// POST /api/events/{id}/share-cards (multipart: image, category?) -> { id, category, image }
routerAdd(
  'POST',
  '/api/events/{id}/share-cards',
  (e) => e.json(200, require(`${__hooks}/lib/share.js`).uploadCard(e, e.request.pathValue('id'))),
  $apis.requireAuth('users', '_superusers'),
)

// GET /live/{id} -> the app's page with the event's title, description and card in its head.
// More specific than the static files route, so it wins; /live/{id}/tv and assets are untouched.
routerAdd('GET', '/live/{id}', (e) =>
  require(`${__hooks}/lib/share.js`).livePage(e, e.request.pathValue('id')),
)
