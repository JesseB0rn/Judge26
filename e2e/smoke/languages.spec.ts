import { expect, test, type Page } from '@playwright/test'
import { createUser } from '../support/backend'
import { login } from '../support/pages'

// Each language is a chunk of its own: a visitor loads one, and whoever signs in gets the others
// in the background, because judges can switch languages offline (docs/specifications/i18n.md).

/** The languages whose messages the page has loaded. */
function loadedLanguages(page: Page) {
  const loaded = new Set<string>()
  page.on('requestfinished', (request) => {
    const language = /\/assets\/(de|en|fr|it)-[^/]+\.js$/.exec(request.url())?.[1]
    if (language) loaded.add(language)
  })
  return () => [...loaded].sort()
}

test('a visitor loads one language, and another one when choosing it', async ({ page }) => {
  const loaded = loadedLanguages(page)
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(loaded()).toEqual(['en'])
  await page.getByRole('button', { name: 'Language' }).click()
  await page.getByRole('menuitemradio', { name: 'Deutsch' }).click()
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible()
  expect(loaded()).toEqual(['de', 'en'])

  // The choice is there from the first text on.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible()
})

test('signed in, the language can be switched offline', async ({ page, context }) => {
  const loaded = loadedLanguages(page)
  const admin = await createUser({ roles: [{ role: 'admin' }] })
  await login(page, admin.email, admin.password)
  await expect.poll(loaded, { timeout: 15_000 }).toEqual(['de', 'en', 'fr', 'it'])
  await context.setOffline(true)
  // Below 1024 px the languages are in the account menu.
  if (page.viewportSize()!.width < 1024) {
    await page.getByTestId('account-menu').click()
    await page.getByRole('menuitem', { name: 'Language' }).click()
  } else await page.getByRole('button', { name: 'Language' }).click()
  await page.getByRole('menuitemradio', { name: 'Français' }).click()
  await expect(page.getByRole('heading', { name: /Bienvenue/ })).toBeVisible()
})
