import { expect, test, type Locator, type Page } from '@playwright/test'
import { createEvent, createUser } from '../support/backend'
import { login, section } from '../support/pages'

// Between pages of an event the header and navigation stay in place, and the line under the
// current place slides to the next one.

test.use({
  viewport: { width: 1100, height: 700 },
  // Scrollbars that take up space, as on Windows: a page without one must not shift.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
})

interface Frame {
  title: string
  links: string
  line: { left: number; width: number; opacity: number }
  target: { left: number; width: number }
}

/** What the header and navigation look like in every frame, from now until `stop`. */
async function record(page: Page) {
  await page.evaluate(() => {
    const w = globalThis as any
    const round = (n: number) => Math.round(n * 2) / 2
    const place = (el: any) => {
      const b = el?.getBoundingClientRect()
      return b ? [b.x, b.y, b.width].map(round).join(' ') : 'missing'
    }
    w.frames = []
    w.recording = true
    const step = () => {
      const all = (s: string) => [...w.document.querySelectorAll(s)]
      const line = w.document.querySelector('[data-testid=event-nav-sliver]')
      const target = w.document.querySelector('a[data-section][aria-current=page]')
      const box = (el: any) => {
        const b = el?.getBoundingClientRect()
        return { left: b?.x ?? -1, width: b?.width ?? -1 }
      }
      w.frames.push({
        title: place(w.document.querySelector('main h1')),
        links: all('a[data-section]').map(place).join(' | '),
        line: { ...box(line), opacity: line ? Number(w.getComputedStyle(line).opacity) : 0 },
        target: box(target),
      })
      if (w.recording) w.requestAnimationFrame(step)
    }
    step()
  })
  return async () =>
    (await page.evaluate(() => {
      const w = globalThis as any
      w.recording = false
      return w.frames
    })) as Frame[]
}

/** Waits until a highlight has arrived. */
const arrived = (highlight: Locator) =>
  expect.poll(() => highlight.evaluate((el) => el.getAnimations().length)).toBe(0)

/** Slides take longer than usual, so that a busy machine still draws enough of their frames. */
const slowSlides = (page: Page) =>
  page.addStyleTag({ content: ':root { --motion-slow: 640ms !important }' })

async function openEvent(page: Page) {
  const { event } = await createEvent()
  const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
  await login(page, manager.email, manager.password)
  await page.goto(`/events/${event.id}?tab=overview`)
  await expect(section(page, 'Overview')).toHaveAttribute('aria-current', 'page')
  await page.waitForLoadState('networkidle')
  // Data that takes a while must not take the navigation away.
  await page.route('**/api/**', async (route) => {
    await new Promise((r) => setTimeout(r, 250))
    await route.continue()
  })
}

test('the event navigation stays in place and its line slides', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await openEvent(page)
  await slowSlides(page)
  for (const name of ['Planner', 'Print', 'Teams', 'Planner', 'Overview']) {
    const stop = await record(page)
    await section(page, name).click()
    await expect(section(page, name)).toHaveAttribute('aria-current', 'page')
    // Also what happens while the page's data loads.
    await page.waitForTimeout(900)
    await arrived(page.getByTestId('event-nav-sliver'))
    const frames = await stop()
    expect(new Set(frames.map((f) => f.title)).size, `${name}: title`).toBe(1)
    expect(new Set(frames.map((f) => f.links)).size, `${name}: places`).toBe(1)

    // One way, in many small steps, ending under the new place.
    const lefts = frames.map((f) => f.line.left)
    const [from, to] = [lefts[0]!, lefts.at(-1)!]
    const way = lefts.map((x) => (x - from) * Math.sign(to - from))
    for (const [i, x] of way.entries()) if (i) expect(x).toBeGreaterThanOrEqual(way[i - 1]! - 0.5)
    expect(new Set(lefts.map(Math.round)).size, `${name}: steps`).toBeGreaterThan(5)
    const end = frames.at(-1)!
    expect(Math.abs(end.line.left - end.target.left)).toBeLessThan(1)
    expect(Math.abs(end.line.width - end.target.width)).toBeLessThan(1)
  }
})

test('Reduce Motion: the line fades in at the new place', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openEvent(page)
  const stop = await record(page)
  await section(page, 'Planner').click()
  await expect(section(page, 'Planner')).toHaveAttribute('aria-current', 'page')
  await page.waitForTimeout(500)
  await arrived(page.getByTestId('event-nav-sliver'))
  const frames = await stop()
  expect(new Set(frames.map((f) => Math.round(f.line.left))).size).toBe(2)
  expect(Math.min(...frames.map((f) => f.line.opacity))).toBeLessThan(1)
  expect(frames.at(-1)!.line.opacity).toBe(1)
})

test('the fill behind the current place slides in the header', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const admin = await createUser({ roles: [{ role: 'admin' }] })
  await login(page, admin.email, admin.password)
  await page.goto('/review')
  const nav = page.getByTestId('main-nav')
  const fill = page.getByTestId('main-nav-highlight')
  const places = {
    'Live results': () => nav.getByRole('link', { name: 'Live results' }),
    Events: () => nav.getByRole('link', { name: 'Events' }),
    Admin: () => page.getByTestId('admin-menu'),
  }
  await expect(nav.locator('[data-current]')).toHaveText(/Review/)
  await slowSlides(page)
  await arrived(fill)
  for (const [name, place] of Object.entries(places)) {
    const target = (await place().boundingBox())!
    await place().click()
    if (name === 'Admin') await page.getByRole('menuitem', { name: 'Users' }).click()
    await expect(nav.locator('[data-current]')).toHaveText(name)
    // Sampled in the page, one position per frame until it has arrived.
    const lefts = await fill.evaluate(async (el) => {
      const w = el.ownerDocument.defaultView!
      const seen: number[] = []
      for (let i = 0; i < 10 || el.getAnimations().length; i++) {
        seen.push(el.getBoundingClientRect().x)
        await new Promise((done) => w.requestAnimationFrame(done))
      }
      return seen
    })
    expect(new Set(lefts.map(Math.round)).size, `${name}: steps`).toBeGreaterThan(4)
    const end = (await fill.boundingBox())!
    for (const side of ['x', 'y', 'width', 'height'] as const)
      expect(Math.abs(end[side] - target[side]), `${name}: ${side}`).toBeLessThan(1)
  }
  // Places outside the navigation have no fill.
  await page.goto('/status')
  await expect(fill).toBeHidden()
})
