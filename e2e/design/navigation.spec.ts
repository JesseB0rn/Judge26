import { expect, test } from '@playwright/test'
import { createEvent, createUser } from '../support/backend'
import { login, section } from '../support/pages'

// D1-T05 and D1-T06 (docs/design-review/design-review.md, ANI-06 and ANI-07): keyboard users can skip
// the navigation, focus starts on the new page after navigating, and every page has its own title.

test('D1-T05: skip link and focus on the new page', async ({ page }) => {
  const { event } = await createEvent()
  const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
  await login(page, manager.email, manager.password)
  await page.goto(`/events/${event.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()

  // Navigating to another page puts focus on its heading.
  await section(page, 'Planner').click()
  await expect(page.locator('main h1')).toBeFocused()
})

test('D1-T06: every page has its own title', async ({ page }) => {
  const { event } = await createEvent()
  const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
  await page.goto('/login')
  await expect(page).toHaveTitle('Sign in · Judge26')

  await login(page, manager.email, manager.password)
  await page.goto(`/events/${event.id}/planner`)
  await expect(page).toHaveTitle(`Planner · ${event.name} · Judge26`)
  await section(page, 'Teams').click()
  await expect(page).toHaveTitle(`Teams · ${event.name} · Judge26`)
})

test('D4-03: the overview reads; its days link to Setup, where they are edited', async ({
  page,
}) => {
  const { event } = await createEvent()
  const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
  await login(page, manager.email, manager.password)
  await page.goto(`/events/${event.id}?tab=overview`)
  await expect(page.getByTestId('overview-setup')).toContainText('steps done')
  await expect(page.getByRole('button', { name: 'Add day' })).toHaveCount(0)
  await page.getByTestId('edit-days').click()
  await expect(page).toHaveURL(/tab=setup#days$/)
  await expect(page.getByRole('button', { name: 'Add day' })).toBeVisible()
})
