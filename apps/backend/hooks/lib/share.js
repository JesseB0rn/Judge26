/// <reference path="../../pb_data/types.d.ts" />

// E4-03 (ANI-81): share cards and link previews of the live pages.

const PUBLIC = ['published', 'archived']

function findById(app, collection, id) {
  try {
    return app.findRecordById(collection, id)
  } catch (_) {
    return null
  }
}

function fail(Err, code, message) {
  throw new Err(message, { _error: new ValidationError(code, message) })
}

function cardRecord(app, eventId, categoryId) {
  try {
    return app.findFirstRecordByFilter('share_cards', 'event = {:e} && category = {:c}', {
      e: eventId,
      c: categoryId || '',
    })
  } catch (_) {
    return null
  }
}

/** POST /api/events/{id}/share-cards (multipart: image, category?): stores or replaces one. */
function uploadCard(e, eventId) {
  const app = e.app
  const access = require(`${__hooks}/lib/access.js`)
  const event = findById(app, 'events', eventId)
  if (!event) fail(NotFoundError, 'event_not_found', 'The event was not found.')
  if (!access.isVerifiedUser(e.auth) || !access.canManageEvent(app, e.auth, eventId)) {
    fail(ForbiddenError, 'share_card_not_allowed', 'Only event managers and admins can do this.')
  }
  if (event.getString('status') === 'archived') {
    fail(ForbiddenError, 'event_archived', 'This event is archived. Its records are read-only.')
  }
  const body = e.requestInfo().body || {}
  const categoryId = String(body.category || '')
  if (categoryId) {
    const category = findById(app, 'categories', categoryId)
    if (!category || category.getString('event') !== eventId) {
      fail(BadRequestError, 'category_not_found', 'The category is not part of this event.')
    }
  }
  let files = []
  try {
    files = e.findUploadedFiles('image')
  } catch (_) {
    files = []
  }
  if (!files.length) fail(BadRequestError, 'image_required', 'Upload the card as a PNG image.')
  let record = cardRecord(app, eventId, categoryId)
  if (!record) {
    record = new Record(app.findCollectionByNameOrId('share_cards'))
    record.set('event', eventId)
    record.set('category', categoryId)
  }
  record.set('image', files[0])
  app.save(record)
  return { id: record.id, category: categoryId, image: record.getString('image') }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Title, description and image of a public live page, or null when it is not public. */
function pageMeta(app, eventId, categoryId, origin) {
  const event = findById(app, 'events', eventId)
  if (!event || !PUBLIC.includes(event.getString('status'))) return null
  let category = categoryId ? findById(app, 'categories', categoryId) : null
  if (category && category.getString('event') !== eventId) category = null
  const card =
    (category && cardRecord(app, eventId, category.id)) || cardRecord(app, eventId, '') || null
  const name = event.getString('name')
  const venue = event.getString('venue')
  const title = category ? `${category.getString('name')} · ${name}` : name
  const description = [venue, 'Live results, schedule and progress.'].filter(Boolean).join(' · ')
  const image = card
    ? `${origin}/api/files/share_cards/${card.id}/${card.getString('image')}`
    : `${origin}/og-default.png`
  return { title, description, image }
}

/** The app's index.html with a live page's preview tags in its head. */
function injectMeta(html, meta, url) {
  const tags = [
    `<title>${escapeHtml(meta.title)} · Judge26</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join('\n    ')
  // Tags may span lines (a formatter splits long ones), so match across whitespace.
  return html
    .replace(/\s*<title>[^<]*<\/title>/, '')
    .replace(/\s*<meta\s+name="description"[^>]*>/, '')
    .replace(/\s*<meta\s+property="og:[^>]*>/g, '')
    .replace('</head>', `    ${tags}\n  </head>`)
}

function publicDir() {
  return $os.getenv('JUDGE26_PUBLIC_DIR') || `${__hooks}/../pb_public`
}

/** GET /live/{id}: the app, with the event's link preview for crawlers and chat apps. */
function livePage(e, eventId) {
  let html
  try {
    html = toString($os.readFile(`${publicDir()}/index.html`))
  } catch (_) {
    fail(NotFoundError, 'not_found', 'The page was not found.')
  }
  const origin = String(e.app.settings().meta.appURL || '').replace(/\/+$/, '')
  const meta = pageMeta(e.app, eventId, e.request.url.query().get('category'), origin)
  const url = `${origin}/live/${eventId}`
  e.response.header().set('Cache-Control', 'no-cache')
  return e.html(200, meta ? injectMeta(html, meta, url) : html)
}

module.exports = { publicDir, uploadCard, livePage, pageMeta, injectMeta, escapeHtml }
