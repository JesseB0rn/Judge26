import { expect, test, type Page } from '@playwright/test'
import {
  createApprovedTeam,
  createCategory,
  createCategoryTable,
  createEvent,
  createRound,
  createUser,
  unique,
} from '../support/backend'
import { login, logout, section } from '../support/pages'

const row = (page: Page, team: string) =>
  page.getByTestId('schedule-games').locator('[data-game]', { hasText: team })

test.describe('Tables and scheduling', () => {
  test('manager assigns judges, generates missing games and sets their sequence', async ({
    page,
  }) => {
    const { event, category } = await createEvent()
    const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
    const judge = await createUser({
      name: unique('Judge'),
      roles: [{ role: 'judge', event: event.id }],
    })
    const alpha = unique('Alpha')
    const bravo = unique('Bravo')
    const round = await createRound(category.id, 'R1', 5, 10)
    await createApprovedTeam(event.id, category.id, alpha)
    await createApprovedTeam(event.id, category.id, bravo)

    await login(page, manager.email, manager.password)
    await page.goto(`/events/${event.id}`)
    await section(page, 'Assignments').click()
    await expect(page.getByTestId('schedule-summary')).toHaveText('0 assigned · 0 unassigned')

    // Tables and their judges are set up on the board (M8-E).
    await page.getByRole('button', { name: 'Add a table to RoboMission Junior' }).click()
    await expect(page.locator('[data-column="Table 1"]')).toBeVisible()
    await page.getByRole('button', { name: `Actions for judge ${judge.name}` }).click()
    await page.getByRole('menuitem', { name: 'Table 1', exact: true }).click()
    await expect(page.getByTestId('judges-Table 1')).toContainText(judge.name)

    // Preview does not create games; generation creates the missing team/round games.
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(page.getByTestId('generation-summary')).toContainText(
      '2 game assignments are ready',
    )
    await expect(page.getByTestId('schedule-summary')).toHaveText('0 assigned · 0 unassigned')
    await page.getByRole('button', { name: 'Generate schedule' }).click()
    await expect(page.getByTestId('generation-summary')).toContainText('2 missing games created')
    await expect(page.getByTestId('schedule-summary')).toHaveText('2 assigned · 0 unassigned')
    await expect(page.getByTestId('schedule-issues')).toContainText('No conflicts')

    // Update the game's per-table sequence.
    await page.getByRole('button', { name: `Set sequence for ${alpha}` }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Sequence on this table').fill('3')
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(dialog).toBeHidden()
    await expect(row(page, alpha)).toContainText('#3')
    await expect(row(page, alpha)).toContainText(judge.name)
  })

  test('M14: manager generates head-to-head games and assigns judges in the tree', async ({
    page,
  }) => {
    const { event } = await createEvent()
    const category = await createCategory(event.id, 'RS', 'RoboSports', 'head_to_head')
    const manager = await createUser({ roles: [{ role: 'event_manager', event: event.id }] })
    const alma = await createUser({
      name: unique('Alma'),
      roles: [{ role: 'judge', event: event.id }],
    })
    const ben = await createUser({
      name: unique('Ben'),
      roles: [{ role: 'judge', event: event.id }],
    })
    await createRound(category.id, 'RR', 0, 60)
    for (const name of ['Aces', 'Deuce', 'Volley']) {
      await createApprovedTeam(event.id, category.id, unique(name))
    }
    // The table has no judge: they are assigned to the games.
    await createCategoryTable(event.id, 'Field 1', category.id, 1)

    await login(page, manager.email, manager.password)
    await page.goto(`/events/${event.id}?tab=assignments`)
    const tree = page.locator('[data-tree-category="RS"]')
    await tree.getByRole('button', { name: 'Generate games' }).click()
    const dialog = page.getByRole('dialog')
    // The plan is shown on opening; one click creates it.
    await dialog.getByRole('button', { name: 'Create 3 games' }).click()
    await expect(dialog).toBeHidden()
    const games = tree.locator('[data-game]')
    await expect(games).toHaveCount(3)
    await expect(page.getByTestId('schedule-without-judge')).toContainText('3 without a judge')

    // Ben judges the whole round, Alma the first game as well.
    await tree.getByRole('button', { name: 'Judges for RoboSports' }).click()
    await page.getByRole('menuitemcheckbox', { name: ben.name }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('schedule-without-judge')).toHaveCount(0)
    await games.first().getByTestId('judge-menu').click()
    await page.getByRole('menuitemcheckbox', { name: alma.name }).click()
    await page.keyboard.press('Escape')
    await expect(games.first()).toContainText(alma.name)
    await expect(games.first()).toContainText(ben.name)
    await expect(page.getByTestId('schedule-issues')).toContainText('No conflicts')

    // Alma finds exactly that game on the judge dashboard.
    await logout(page)
    await login(page, alma.email, alma.password)
    await page.goto('/judging')
    await expect(page.getByText('0 of 1 scored')).toBeVisible()
  })

  test('judges see the schedule but cannot change it', async ({ page }) => {
    const { event } = await createEvent()
    const judge = await createUser({ roles: [{ role: 'judge', event: event.id }] })
    await login(page, judge.email, judge.password)
    await page.goto(`/events/${event.id}`)
    await section(page, 'Assignments').click()
    await expect(page.getByTestId('schedule-summary')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add table' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Generate schedule' })).toHaveCount(0)
  })
})
