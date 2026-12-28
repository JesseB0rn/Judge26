import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startPocketBase, TEST_APP_URL, type TestServer } from './support/pocketbase'
import { expectDenied, Fixtures } from './support/fixtures'

// E4-03 (ANI-81): share cards and the link preview of the live page.

/** The smallest valid PNG: 1×1, transparent. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)
const INDEX = `<!doctype html><html><head><title>Judge26</title>
<meta
  name="description"
  content="App" />
<meta property="og:title" content="Judge26" /></head><body><div id="app"></div></body></html>`

describe('E4-03 share cards', () => {
  let server: TestServer
  let fx: Fixtures

  beforeAll(async () => {
    const pub = mkdtempSync(join(tmpdir(), 'judge26-public-'))
    writeFileSync(join(pub, 'index.html'), INDEX)
    mkdirSync(join(pub, 'assets'))
    writeFileSync(join(pub, 'assets', 'index-abc123.js'), 'export {}')
    server = await startPocketBase({ publicDir: pub, env: { JUDGE26_PUBLIC_DIR: pub } })
    fx = await Fixtures.create(server)
  })
  afterAll(() => server?.dispose())

  const upload = (pb: Fixtures['su'], eventId: string, category = '') => {
    const form = new FormData()
    form.append('image', new Blob([PNG], { type: 'image/png' }), 'card.png')
    if (category) form.append('category', category)
    return pb.send<{ id: string; category: string; image: string }>(
      `/api/events/${eventId}/share-cards`,
      { method: 'POST', body: form },
    )
  }
  const page = async (path: string) => {
    const res = await fetch(`${server.url}${path}`)
    return { status: res.status, html: await res.text() }
  }

  it('browsers keep the assets; missing ones are errors that are not kept', async () => {
    const found = await fetch(`${server.url}/assets/index-abc123.js`)
    expect(found.status).toBe(200)
    expect(await found.text()).toBe('export {}')
    expect(found.headers.get('content-type')).toContain('javascript')
    expect(found.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')

    for (const path of ['index-old999.js', '', '..%2findex.html']) {
      const missing = await fetch(`${server.url}/assets/${path}`)
      expect(missing.status, path).toBe(404)
      expect(missing.headers.get('cache-control'), path).toBe('no-store')
    }
    // Other paths are pages of the app.
    const other = await fetch(`${server.url}/events`)
    expect(other.status).toBe(200)
    expect(other.headers.get('cache-control') ?? '').not.toContain('immutable')
  })

  it('managers store one card per event and category; others may not', async () => {
    const event = await fx.event({ name: 'Swiss Final', venue: 'Bern' })
    const category = await fx.category(event.id, { name: 'RoboMission Junior' })
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })
    const judge = await fx.user({ roles: [{ role: 'head_judge', event: event.id }] })

    const first = await upload(manager.pb, event.id)
    const again = await upload(manager.pb, event.id)
    expect(again.id).toBe(first.id)
    const cat = await upload(manager.pb, event.id, category.id)
    expect(cat.category).toBe(category.id)
    await expectDenied(upload(judge.pb, event.id))
    await expectDenied(upload(server.client(), event.id))
    // Direct writes are closed; reading is public while the event is.
    await expectDenied(
      manager.pb.collection('share_cards').update(first.id, { category: category.id }),
    )
    const cards = await server
      .client()
      .collection('share_cards')
      .getFullList({
        filter: `event = "${event.id}"`,
      })
    expect(cards).toHaveLength(2)

    // An archived event is read-only, its cards included.
    await fx.su.collection('events').update(event.id, { status: 'archived' })
    await expectDenied(upload(manager.pb, event.id))
  })

  it('the live page carries the event’s title, description and card; drafts stay plain', async () => {
    const event = await fx.event({ name: 'Swiss <Final>', venue: 'Bern' })
    const category = await fx.category(event.id, { name: 'RoboMission Senior' })
    const manager = await fx.user({ roles: [{ role: 'event_manager', event: event.id }] })

    let res = await page(`/live/${event.id}`)
    expect(res.status).toBe(200)
    expect(res.html).toContain('<title>Swiss &lt;Final&gt; · Judge26</title>')
    expect(res.html).toContain(`content="${TEST_APP_URL}/og-default.png"`)
    expect(res.html.match(/og:title/g)).toHaveLength(1)
    expect(res.html.match(/name="description"/g)).toHaveLength(1)
    expect(res.html).not.toContain('content="App"')
    expect(res.html).toContain('<div id="app"></div>')

    const card = await upload(manager.pb, event.id, category.id)
    res = await page(`/live/${event.id}?category=${category.id}`)
    expect(res.html).toContain('<title>RoboMission Senior · Swiss &lt;Final&gt; · Judge26</title>')
    expect(res.html).toContain(`/api/files/share_cards/${card.id}/${card.image}`)

    const draft = await fx.event({ status: 'draft', name: 'Secret' })
    res = await page(`/live/${draft.id}`)
    expect(res.status).toBe(200)
    expect(res.html).not.toContain('Secret')
    expect(res.html).toContain('<title>Judge26</title>')
  })
})
