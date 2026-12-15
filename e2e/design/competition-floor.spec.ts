import { expect, test } from '@playwright/test'
import {
  createApprovedTeam,
  createEvent,
  createPlacedGame,
  createRound,
  createTable,
  createUser,
  publishRuleset,
  setTableJudges,
} from '../support/backend'
import { login } from '../support/pages'

// D3 (docs/design-review/design-review.md, ANI-20 – ANI-24): the competition-floor screens on a phone.
// D3-T02 (a release unlocks an open sheet) is M10-T15 in judging/checks-m10.spec.ts.

const RULESET = {
  schemaVersion: 1,
  root: {
    id: 'root',
    label: 'Total',
    type: 'group',
    aggregate: 'sum',
    children: [
      {
        id: 'missions',
        label: 'Missions',
        type: 'group',
        aggregate: 'sum',
        children: [
          { id: 'flag', label: 'Flag raised', type: 'boolean', points: 10, required: true },
          { id: 'blocks', label: 'Blocks', type: 'number', pointsPerUnit: 5, unit: 'blocks' },
        ],
      },
    ],
  },
}

test.describe('D3 competition floor on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('D3-T01: a judge without a table sees the first assignment arrive by itself', async ({
    page,
  }) => {
    const { event, category } = await createEvent()
    const judge = await createUser({
      name: 'Jo Judge',
      roles: [{ role: 'judge', event: event.id }],
    })
    const round = await createRound(category.id, 'R1')
    const team = await createApprovedTeam(event.id, category.id, 'Floor Bots')
    const table = await createTable(event.id, 'Table 1', '')
    await createPlacedGame(round.id, team.id, table.id, 1)

    await login(page, judge.email, judge.password)
    await page.goto('/judging')
    const empty = page.getByTestId('no-assignments')
    await expect(empty).toContainText('appear here as soon as that happens')
    await expect(page.getByTestId('judge-events').getByRole('link')).toContainText(event.name)

    await setTableJudges(table.id, [judge.id])
    // No reload, no Refresh: the live update brings the game.
    await expect(page.getByTestId('up-next-name')).toHaveText('Floor Bots', { timeout: 15_000 })
    await expect(page.getByTestId('my-table-name')).toContainText('Table 1')
  })

  test('D3-T03 / D3-T04: the first criterion is on screen; points line up', async ({ page }) => {
    const { event, category } = await createEvent()
    const judge = await createUser({ roles: [{ role: 'judge', event: event.id }] })
    await publishRuleset(category.id, RULESET)
    const round = await createRound(category.id, 'R1')
    const team = await createApprovedTeam(event.id, category.id, 'Floor Bots')
    const table = await createTable(event.id, 'Table 1', judge.id)
    const game = await createPlacedGame(round.id, team.id, table.id, 1)

    await login(page, judge.email, judge.password)
    await page.goto(`/judging/games/${game.id}`)
    const flag = page.locator('[data-node=flag]')
    await expect(flag).toBeVisible()
    const bar = await page.getByTestId('action-bar').boundingBox()
    const first = await flag.getByRole('button', { name: /Yes/ }).boundingBox()
    // D3-T03: the first criterion's buttons are above the action bar without scrolling.
    expect(first!.y + first!.height).toBeLessThanOrEqual(bar!.y)

    // D3-T04: every criterion's points share one right edge.
    const edges = await page
      .locator('[data-node] > div > [data-testid=node-points]')
      .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().right)))
    expect(edges.length).toBeGreaterThan(1)
    expect(new Set(edges).size).toBe(1)
  })

  test('D3-T05: the robot check keeps clear of its step bar and lists the teams', async ({
    page,
  }) => {
    const { event, category } = await createEvent()
    const judge = await createUser({ roles: [{ role: 'judge', event: event.id }] })
    const round = await createRound(category.id, 'R1', 5, 10, 'synchronous')
    const table = await createTable(event.id, 'Table 1', judge.id)
    for (const [i, name] of ['Alpha Bots', 'Bravo Bots', 'Charlie Bots'].entries()) {
      const team = await createApprovedTeam(event.id, category.id, name)
      await createPlacedGame(round.id, team.id, table.id, i + 1)
    }

    await login(page, judge.email, judge.password)
    await page.goto(`/judging/rounds/${round.id}/check?table=${table.id}`)
    await expect(page.getByTestId('check-current')).toContainText('Alpha Bots')
    // Not released yet: no Score link to a locked sheet.
    await expect(
      page.getByTestId('check-current').getByRole('link', { name: 'Score' }),
    ).toHaveCount(0)

    await page.getByTestId('check-position').click()
    await page.getByRole('menuitem', { name: /Charlie Bots/ }).click()
    await expect(page.getByTestId('check-current')).toContainText('Charlie Bots')

    await page.evaluate('scrollTo(0, document.body.scrollHeight)')
    const current = await page.getByTestId('check-current').boundingBox()
    const bar = await page.getByRole('navigation', { name: 'Robot check steps' }).boundingBox()
    expect(current!.y + current!.height).toBeLessThanOrEqual(bar!.y)
  })
})
