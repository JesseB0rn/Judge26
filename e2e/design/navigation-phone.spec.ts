import { expect, test } from '@playwright/test'
import { createEvent, createRound, createUser } from '../support/backend'
import { login, logout } from '../support/pages'

// D2 (docs/design-review/design-review.md, ANI-10 – ANI-13): phones navigate with a tab bar, the header
// is one row, sub-pages keep their place current and the event sections are one button away.

test.describe('D2 phone navigation', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('D2-T01: tab bar for the role, one-row header, content near the top', async ({ page }) => {
    const { event } = await createEvent()
    const judge = await createUser({ roles: [{ role: 'judge', event: event.id }] })
    await login(page, judge.email, judge.password)

    const tabs = page.getByTestId('tab-bar')
    await expect(tabs.getByRole('link')).toHaveText(['Judging', 'Events', 'Live'])
    await expect(page.getByTestId('main-nav')).toBeHidden()

    await tabs.getByRole('link', { name: 'Events' }).click()
    await expect(tabs.getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page')
    await page.getByRole('link', { name: event.name }).click()
    // M11-19: an event page still belongs to Events.
    await expect(tabs.getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page')
    // By name: the page before it may still be fading out.
    const heading = page.getByRole('heading', { level: 1, name: event.name })
    await expect(heading).toBeVisible()
    expect((await heading.boundingBox())!.y).toBeLessThan(200)

    // Sign out from the account menu (D2-02).
    await logout(page)
  })

  test('D2-T04: the section picker opens another section of the event', async ({ page }) => {
    const { event } = await createEvent()
    const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
    await login(page, manager.email, manager.password)
    await page.goto(`/events/${event.id}`)

    const picker = page.getByTestId('event-section-picker')
    await picker.click()
    await page.getByRole('menuitem', { name: 'Planner' }).click()
    await expect(page).toHaveURL(/\/planner$/)
    await expect(picker).toContainText('Planner')
  })
})

test('D2-T02: a robot check keeps Judging current', async ({ page }) => {
  const { event, category } = await createEvent()
  const round = await createRound(category.id, 'R1', 5, 10, 'synchronous')
  const judge = await createUser({ roles: [{ role: 'judge', event: event.id }] })
  await login(page, judge.email, judge.password)
  await page.goto(`/judging/rounds/${round.id}/check`)
  await expect(page.getByTestId('main-nav').getByRole('link', { name: 'Judging' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})
