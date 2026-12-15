import { expect, test } from '@playwright/test'

// D1-T04 (docs/design-review/design-review.md, ANI-04): the app follows the system appearance
// (HIG dark-mode.md › Best practices) on screen; printouts stay dark text on white paper.

const background = (page: import('@playwright/test').Page) =>
  page.evaluate('getComputedStyle(document.body).backgroundColor') as Promise<string>

test('D1-T04: dark on screen when the system is dark, light when printing', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  const light = await background(page)
  expect(light).toBe('oklch(1 0 0)')

  await page.emulateMedia({ colorScheme: 'dark' })
  // E1-04 (ANI-76): blue-black, tinted toward Field Blue.
  expect(await background(page)).toBe('oklch(0.16 0.014 266)')

  await page.emulateMedia({ colorScheme: 'dark', media: 'print' })
  expect(await background(page)).toBe(light)
})
