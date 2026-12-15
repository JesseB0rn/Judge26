import { expect, test, type Page } from '@playwright/test'
import {
  createApprovedTeam,
  createDay,
  createEvent,
  createRound,
  createUser,
} from '../support/backend'
import { login } from '../support/pages'

// D1-T01 (docs/design-review/design-review.md, ANI-01): on a touch screen every control is at least
// 44 × 44 px (HIG accessibility.md › Mobility). Inline text links inside running text are
// exempt; a checkbox or radio counts with its label. The planner's time grid is covered by D1-02.

const MIN = 44

// Runs in the page; a string because the e2e project has no DOM types.
const PROBE = `(() => {
  const min = ${MIN}
  const visible = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const selector =
    'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=menuitem],[role=combobox]'
  return [...document.querySelectorAll(selector)]
    .filter(visible)
    .filter((el) => !(el.tagName === 'A' && getComputedStyle(el).display === 'inline'))
    .map((el) => {
      const label = el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')
      const r = (label || el).getBoundingClientRect()
      const name = (el.getAttribute('aria-label') || el.textContent || el.tagName).trim()
      return { name: name.slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }
    })
    .filter((t) => t.w < min || t.h < min)
    .map((t) => t.name + ' ' + t.w + '×' + t.h)
})()`

/** Interactive elements smaller than the minimum, as "name w×h". */
function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(PROBE)
}

test.describe('D1 touch targets', () => {
  test.skip(({ hasTouch }) => !hasTouch, 'touch layouts only (tablet project)')

  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
  ]) {
    test(`D1-T01: no control under 44 px at ${viewport.width} px`, async ({ page }) => {
      await page.setViewportSize(viewport)
      const admin = await createUser({ name: 'Touch Admin', roles: [{ role: 'admin' }] })
      const { event, category } = await createEvent()
      await createDay(event.id, '2026-06-13', 'Day 1')
      await createRound(category.id, 'R1')
      await createApprovedTeam(event.id, category.id, 'Touch Bots')

      // Public pages first, signed out.
      for (const path of ['/login', '/live', `/live/${event.id}`]) {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        expect(await smallTargets(page), path).toEqual([])
      }

      await login(page, admin.email, admin.password)
      const paths = [
        '/',
        '/events',
        ...['overview', 'setup', 'categories', 'teams', 'staff', 'assignments', 'publication'].map(
          (tab) => `/events/${event.id}?tab=${tab}`,
        ),
        `/events/${event.id}/print`,
        `/categories/${category.id}/ranking`,
        '/review',
      ]
      for (const path of paths) {
        await page.goto(path)
        await page.waitForLoadState('networkidle')
        expect(await smallTargets(page), path).toEqual([])
      }
    })
  }
})
