import { expect, test } from '@playwright/test'
import {
  createApprovedTeam,
  createDay,
  createEvent,
  createPlacedGame,
  createRound,
  createTable,
  createUser,
  updateRound,
} from '../support/backend'
import { login } from '../support/pages'

// A game opens out of its entry in the judge's list and closes back into it (shared/zoom.ts).

test('a game opens from its row, can be used at once, and back returns to that row', async ({
  page,
}) => {
  const { event, category } = await createEvent({ name: 'Zoom Cup' })
  const judge = await createUser({ name: 'Judge', roles: [{ role: 'judge', event: event.id }] })
  const day = await createDay(event.id, '2026-06-13', 'Saturday')
  const round = await createRound(category.id, 'R1', 30, 60)
  await updateRound(round.id, { day: day.id })
  const table = await createTable(event.id, 'Table A', judge.id)
  for (let i = 1; i <= 14; i++) {
    const team = await createApprovedTeam(event.id, category.id, `Team ${i}`)
    await createPlacedGame(round.id, team.id, table.id, i)
  }
  await login(page, judge.email, judge.password)
  await page.goto('/judging')
  const row = page.locator('a[data-game]').last()
  await row.scrollIntoViewIfNeeded()
  const scrolled = await page.evaluate<number>('scrollY')
  expect(scrolled).toBeGreaterThan(0)

  const running = () => page.evaluate<string>('document.documentElement.className')
  await page.evaluate(`{
    window.seen = []
    new MutationObserver(() => seen.push(document.documentElement.className))
      .observe(document.documentElement, { attributeFilter: ['class'] })
  }`)
  const seen = () => page.evaluate<string[]>('window.seen')

  await row.click()
  // The header is there from the list; the back link works while the page still opens.
  await expect(page.getByTestId('team-name')).toHaveText('Team 14')
  await page.getByTestId('back-link').click()
  await expect(page).toHaveURL(/\/judging$/)
  await expect(row).toBeInViewport()
  expect(await seen()).toEqual(expect.arrayContaining(['j-zoom-in', 'j-zoom-out']))
  await expect.poll(running).toBe('')
  expect(await page.evaluate<number>('scrollY')).toBe(scrolled)

  // The browser's own back does the same.
  await row.click()
  await expect(page.getByTestId('live-total')).toBeVisible()
  await page.goBack()
  await expect(row).toBeInViewport()
  await expect.poll(running).toBe('')
  expect(await page.evaluate<number>('scrollY')).toBe(scrolled)
})
