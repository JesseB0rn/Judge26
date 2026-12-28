import { expect, type Page } from '@playwright/test'

export async function login(page: Page, email: string, password: string) {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible()
}

/** Confirms the app's confirmation dialog (D4-01), the action button named for the action. */
export async function confirmDialog(page: Page, name?: string | RegExp) {
  const dialog = page.getByTestId('confirm-dialog')
  await expect(dialog).toBeVisible()
  if (name) await expect(dialog.getByTestId('confirm-action')).toHaveText(name)
  await dialog.getByTestId('confirm-action').click()
  await expect(dialog).toBeHidden()
}

/**
 * Signs out: with the header button on wide screens, from the account menu below 1024 px
 * (D2-02), or with a page's own Sign out button.
 */
export async function signOut(page: Page) {
  // A menu or a dialog that is still closing hides the header from roles.
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const button = page.getByRole('button', { name: 'Sign out' }).first()
  if (await button.isVisible()) await button.click()
  else {
    await page.getByTestId('account-menu').click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
  }
}

export async function logout(page: Page) {
  await signOut(page)
  await expect(page).toHaveURL(/\/login/)
}

/** A place in the event navigation (M11-17): a tab of the event page, the planner or print. */
export function section(page: Page, name: string) {
  return page.getByTestId('event-nav').getByRole('link', { name, exact: true })
}

/** An event action from the header's More menu (M11-16): Save as template, Archive, Restore. */
export async function moreAction(page: Page, name: string) {
  await page.getByTestId('event-more').click()
  await page.getByRole('menuitem', { name }).click()
}
