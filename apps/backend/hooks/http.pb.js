/// <reference path="../pb_data/types.d.ts" />

// API responses carry live competition data and must never be served from a
// browser or proxy cache (a cached list once hid a just-saved result).
routerUse((e) => {
  if (e.request.url.path.startsWith('/api/')) {
    e.response.header().set('Cache-Control', 'no-store')
  }
  return e.next()
})

// The app's scripts, styles and fonts have a hash of their content in the name: browsers keep them
// and need not ask again. A missing file (e.g. of an older version) is a 404 error, not
// index.html, which would then be kept under its name.
routerAdd('GET', '/assets/{path...}', (e) => {
  const { publicDir } = require(`${__hooks}/lib/share.js`)
  const cache = e.response.header()
  cache.set('Cache-Control', 'public, max-age=31536000, immutable')
  try {
    return e.fileFS($os.dirFS(`${publicDir()}/assets`), e.request.pathValue('path'))
  } catch (err) {
    cache.set('Cache-Control', 'no-store')
    throw err
  }
})

// Unknown API paths are 404 errors. Without this, the SPA's index fallback (--publicDir in the
// Docker image) answered every unknown GET /api/... with index.html and status 200.
// Specific routes (built-in and custom) take precedence over this pattern.
routerAdd('GET', '/api/{path...}', () => {
  throw new NotFoundError("The requested resource wasn't found.")
})
