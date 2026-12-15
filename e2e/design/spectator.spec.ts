import { expect, test } from '@playwright/test'
import {
  createApprovedTeam,
  createCategory,
  createEvent,
  createRound,
  setPublication,
  setRanking,
} from '../support/backend'

// D5 (docs/design-review/design-review.md, ANI-40 / ANI-41): spectators on a phone see the ranking
// near the top, and the ranking says by what it is ranked.

const RANKING = {
  schemaVersion: 1,
  precision: 0,
  rounds: [{ key: 'R1' }],
  calculations: [],
  ranking: { keys: [{ source: { round: 'R1' }, field: 'points', order: 'desc', label: 'R1' }] },
}

test.describe('D5 spectator', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('D5-T01 / D5-T02: one picker, the ranking first and its rule stated', async ({ page }) => {
    // A fixed one-line name: the generated one (E2E Event-<time>-<pid>-<n>) wraps to a second
    // line on a phone once its counter has two digits, which moved the row by 25 pt.
    const { event, category } = await createEvent({ name: 'Spectator Final' })
    // Four categories, as at a real event: the chips used to wrap over three rows.
    for (const code of ['RM-E', 'RM-S', 'FI-J'])
      await createCategory(event.id, code, `Category ${code} with a long name`)
    await createRound(category.id, 'R1')
    await setRanking(category.id, RANKING)
    await setPublication(category.id, { public_live: true })
    await createApprovedTeam(event.id, category.id, 'Spectator Bots')

    await page.goto(`/live/${event.id}`)
    await expect(page.getByTestId('category-picker')).toBeVisible()
    await expect(page.getByRole('link', { name: 'TV mode' })).toBeHidden()
    const row = page.locator('[data-testid=ranking] tbody tr').first()
    await expect(row).toBeVisible()
    // Was ~680 pt with three header rows and wrapping chips (ANI-40).
    expect((await row.boundingBox())!.y).toBeLessThan(480)
    await expect(page.getByTestId('ranked-by')).toHaveText('Ranked by R1')
  })
})
