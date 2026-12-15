import { expect, test, type Page } from '@playwright/test'
import {
  createBlock,
  createCategory,
  createDay,
  createEvent,
  createRound,
  createUser,
  getRoundPhases,
  placePhase,
} from '../support/backend'
import { login } from '../support/pages'

// D1-T02 (docs/design-review/design-review.md, ANI-02): no planner text is smaller than 11 px, the HIG
// minimum (accessibility.md › Vision), even in short or narrow cells. Cells that cannot show all
// their text clamp it to whole lines and keep it in their title.

const MIN = 11

// Runs in the page; a string because the e2e project has no DOM types.
const PROBE = `(() => {
  const out = []
  for (const el of document.querySelectorAll('main *')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    const r = el.getBoundingClientRect()
    if (!own || r.width === 0 || r.height === 0) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (size < ${MIN}) out.push(size + 'px "' + el.textContent.trim().slice(0, 30) + '"')
  }
  return out
})()`

function tinyText(page: Page): Promise<string[]> {
  return page.evaluate(PROBE)
}

test('D1-T02: planner text stays at 11 px or larger', async ({ page }) => {
  const { event, category } = await createEvent()
  const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
  const day = await createDay(event.id, '2026-06-01', 'Day 1')
  // Four categories make narrow columns; one-minute scoring slots make low cells.
  const categories = [category]
  for (const code of ['RM-E', 'RM-S', 'FI-J']) {
    categories.push(await createCategory(event.id, code, `Category ${code} with a long name`))
  }
  for (const [i, c] of categories.entries()) {
    const round = await createRound(c.id, 'R1', 10, 1, 'synchronous')
    const phases = await getRoundPhases(round.id)
    for (const phase of Object.values(phases)) {
      await placePhase(phase.id, day.id, `${String(9 + i).padStart(2, '0')}:00`)
    }
  }
  await createBlock(event.id, {
    day: day.id,
    starts_at: '08:15',
    duration_minutes: 30,
    title: 'Judges briefing with a long title',
    location: 'Room 2 · Head judge',
  })

  await login(page, manager.email, manager.password)
  await page.goto(`/events/${event.id}/planner`)
  await expect(page.locator('.planner-item').first()).toBeVisible()
  // fitText runs after layout and again once fonts are ready.
  await page.waitForLoadState('networkidle')
  expect(await tinyText(page)).toEqual([])

  // A clamped cell keeps its full text for the pointer and the screen reader.
  const clamped = page.locator('.planner-item[data-overflow]').first()
  if (await clamped.count()) {
    await expect(clamped).toHaveAttribute('title', /.+/)
    await expect(clamped).toHaveAttribute('aria-label', /.+/)
  }
})
