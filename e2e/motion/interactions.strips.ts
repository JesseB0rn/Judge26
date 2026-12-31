import { expect, test, type Page } from '@playwright/test'
import {
  createApprovedTeam,
  createCategory,
  createDay,
  createEvent,
  createPlacedGame,
  createRound,
  createTable,
  createUser,
  getRoundPhases,
  placePhase,
  publishRuleset,
  recordResult,
  setPublication,
  setRanking,
  submitSheet,
  updateRound,
} from '../support/backend'
import { login } from '../support/pages'
import { strip } from './strip'

const RULESET = {
  schemaVersion: 1,
  precision: 0,
  root: {
    id: 'total',
    label: 'Total',
    type: 'group',
    aggregate: 'sum',
    children: [
      { id: 'flag', label: 'Flag raised', type: 'boolean', points: 10, required: true },
      {
        id: 'blocks',
        label: 'Blocks',
        type: 'number',
        integer: true,
        min: 0,
        max: 6,
        pointsPerUnit: 5,
        required: true,
      },
      { id: 'parked', label: 'Parked', type: 'boolean', points: 15, required: true },
    ],
  },
}
const NAMES = ['Robo Rockets', 'Gear Heads', 'Byte Force', 'Circuit Breakers', 'Lego Legends']

async function world(phases = false) {
  const { event, category } = await createEvent({ name: 'Motion Cup' })
  const judge = await createUser({ name: 'Judge', roles: [{ role: 'judge', event: event.id }] })
  const day = await createDay(event.id, '2026-06-13', 'Saturday')
  const round = await createRound(category.id, 'R1', 30, 60)
  await updateRound(round.id, { day: day.id })
  await publishRuleset(category.id, RULESET)
  await setRanking(category.id, {
    schemaVersion: 1,
    precision: 0,
    rounds: [{ key: 'R1' }],
    calculations: [],
    ranking: { keys: [{ source: { round: 'R1' }, field: 'points', order: 'desc', label: 'R1' }] },
  })
  const table = await createTable(event.id, 'Table A', judge.id)
  const games = []
  for (const [i, name] of NAMES.entries()) {
    const team = await createApprovedTeam(event.id, category.id, name)
    games.push(await createPlacedGame(round.id, team.id, table.id, i + 1))
  }
  if (phases) {
    const kinds = await getRoundPhases(round.id)
    await placePhase(kinds.maintenance!.id, day.id, '09:00')
    await placePhase(kinds.scoring!.id, day.id, '10:00')
  }
  return { event, category, judge, day, round, games }
}

const box = async (page: Page, selector: string, pad = 8) => {
  const b = (await page.locator(selector).first().boundingBox())!
  const x = Math.max(0, b.x - pad)
  const y = Math.max(0, b.y - pad)
  return { x, y, width: b.width + 2 * pad, height: b.height + 2 * pad }
}
/** A plain press and release: no waiting for the page to settle, as `click` does. */
async function tap(page: Page, selector: string) {
  await page.locator(selector).first().scrollIntoViewIfNeeded()
  const b = (await page.locator(selector).first().boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.up()
}

test.describe('judge', () => {
  test.use({ viewport: { width: 768, height: 1024 } })

  test('score sheet', async ({ page }) => {
    const ctx = await world()
    await login(page, ctx.judge.email, ctx.judge.password)
    await page.goto('/judging')
    await expect(page.getByTestId('up-next')).toBeVisible()
    await strip(page, '01-open-sheet', () => tap(page, '[data-testid=up-next]'), { width: 340 })
    await expect(page.getByTestId('live-total')).toBeVisible()
    await strip(page, '01b-close-sheet', () => tap(page, '[data-testid=back-link]'), { width: 340 })
    await strip(page, '01c-open-from-row', () => tap(page, '[data-game]:nth-of-type(1) >> nth=3'), {
      width: 340,
    })
    await expect(page.getByTestId('live-total')).toBeVisible()

    const top = { x: 0, y: 0, width: 768, height: 760 }
    await strip(
      page,
      '02-yes-and-total',
      () => tap(page, '[data-node=flag] button:has-text("Yes")'),
      { clip: { x: 0, y: 0, width: 768, height: 640 } },
    )
    await strip(page, '03-stepper', () => tap(page, '[data-node=blocks] [aria-label=Increase]'), {
      clip: top,
    })
    await strip(
      page,
      '04-outcome',
      () => tap(page, '[data-testid=outcome] button:nth-of-type(2)'),
      {
        clip: top,
      },
    )
    await tap(page, '[data-testid=outcome] button:nth-of-type(1)')
    await strip(
      page,
      '05-list-to-steps',
      () => tap(page, '[data-testid=sheet-view] button:nth-of-type(2)'),
      { clip: top },
    )
    const sheet = await box(page, '[data-testid=step-sheet]')
    const clip = { ...sheet, height: Math.min(sheet.height, 1016 - sheet.y) }
    await page.getByTestId('step-next').scrollIntoViewIfNeeded()
    await page.waitForTimeout(400)
    const area = await box(page, '[data-testid=step-sheet]')
    await strip(page, '06-step-next', () => tap(page, '[data-testid=step-next]'), {
      clip: { ...area, height: Math.min(clip.height, 1024 - area.y) },
    })
    const step = area.x + 120
    const line = area.y + 300
    await page.mouse.move(step + 300, line)
    await page.mouse.down()
    await page.mouse.move(step + 120, line, { steps: 6 })
    await strip(page, '14-swipe', () => page.mouse.up(), {
      clip: { ...area, height: Math.min(clip.height, 1024 - area.y) },
    })
    await strip(page, '07-step-back', () => tap(page, '[data-testid=step-back]'), {
      clip: { ...area, height: Math.min(clip.height, 1024 - area.y) },
    })
  })

  test('deciding', async ({ page }) => {
    const { event, category } = await createEvent({ name: 'Motion Cup' })
    const judge = await createUser({ name: 'Judge', roles: [{ role: 'judge', event: event.id }] })
    const head = await createUser({
      name: 'Head',
      roles: [{ role: 'head_judge', event: event.id }],
    })
    const day = await createDay(event.id, '2026-06-13', 'Saturday')
    const round = await createRound(category.id, 'R1', 30, 60)
    await updateRound(round.id, { day: day.id })
    const table = await createTable(event.id, 'Table A', judge.id)
    for (const [i, name] of NAMES.entries()) {
      const team = await createApprovedTeam(event.id, category.id, name)
      const game = await createPlacedGame(round.id, team.id, table.id, i + 1)
      await submitSheet(judge, game.id, 10 * (i + 1))
    }
    await login(page, head.email, head.password)
    await page.goto('/review')
    const at = [60, 130, 200, 300, 450, 700, 1300, 1450, 1600, 1800, 2000]
    await tap(page, '[data-game] >> nth=1')
    await expect(page.getByTestId('live-total')).toBeVisible()
    await page.waitForTimeout(600)
    await strip(page, '15-approve', () => tap(page, '[data-testid=action-bar] button:last-child'), {
      width: 340,
      at,
    })
    await tap(page, '[data-game] >> nth=1')
    await expect(page.getByTestId('live-total')).toBeVisible()
    await page.waitForTimeout(600)
    await tap(page, '[data-testid=action-bar] button:has-text("Return")')
    await page.getByRole('dialog').getByLabel('Reason').fill('Check the time')
    await page.waitForTimeout(400)
    await strip(page, '16-return', () => tap(page, '[role=dialog] button[type=submit]'), {
      width: 340,
      at,
    })
  })

  test('submitting', async ({ page }) => {
    const ctx = await world()
    await login(page, ctx.judge.email, ctx.judge.password)
    await page.goto(`/judging/games/${ctx.games[0]!.id}`)
    await tap(page, '[data-node=flag] button:has-text("Yes")')
    await tap(page, '[data-node=blocks] [aria-label=Increase]')
    await strip(page, '08-missing', () => tap(page, '[data-testid=action-bar] button:last-child'), {
      width: 340,
    })
    await tap(page, '[data-node=parked] button:has-text("Yes")')
    await expect(page.getByTestId('save-state')).toHaveText(/Saved/)

    const submit = '[data-testid=action-bar] button:last-child'
    await strip(page, '09-dialog-open', () => tap(page, submit), { width: 340 })
    await strip(page, '10-dialog-close', () => page.keyboard.press('Escape'), { width: 340 })
    await tap(page, submit)
    await page.waitForTimeout(500)
    const slide = await box(page, '[data-testid=slide-to-confirm]')
    const thumb = (await page.getByTestId('slide-thumb').boundingBox())!
    const y = thumb.y + thumb.height / 2
    const grab = async (to: number) => {
      await page.mouse.move(thumb.x + 26, y)
      await page.mouse.down()
      await page.mouse.move(thumb.x + to, y, { steps: 6 })
    }
    await grab(220)
    await strip(page, '11-slide-released', () => page.mouse.up(), { clip: slide })
    await grab(300)
    await strip(
      page,
      '12-slide-confirmed',
      async () => {
        await page.mouse.move(slide.x + slide.width, y, { steps: 3 })
        await page.mouse.up()
      },
      { clip: await box(page, '[role=dialog]') },
    )
    await strip(page, '13-submitted', () => tap(page, '[role=dialog] button:has-text("Submit")'), {
      width: 340,
      at: [0, 60, 130, 300, 1700, 1800, 1900, 2100],
    })
  })
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('tab bar', async ({ page }) => {
    const ctx = await world()
    await login(page, ctx.judge.email, ctx.judge.password)
    await page.goto('/judging')
    await expect(page.getByTestId('up-next')).toBeVisible()
    await strip(page, '20-tab-bar', () => tap(page, '[data-testid=tab-bar] li:last-child a'), {
      width: 210,
    })
  })
})

test.describe('live and staff', () => {
  test.use({ viewport: { width: 1100, height: 800 } })

  test('live page', async ({ page }) => {
    const ctx = await world()
    await createCategory(ctx.event.id, 'RM-E', 'RoboMission Elementary')
    await setPublication(ctx.category.id, { public_live: true })
    for (const [i, points] of [50, 40, 30].entries()) await recordResult(ctx.games[i]!.id, points)
    await page.goto(`/live/${ctx.event.id}`)
    await expect(page.getByTestId('ranking')).toBeVisible()
    const row = '[data-team="Gear Heads"]'
    const table = await box(page, '[data-testid=ranking]')
    await strip(page, '30-row-expand', () => tap(page, `${row} button[aria-expanded]`), {
      clip: table,
    })
    await strip(page, '31-row-collapse', () => tap(page, `${row} button[aria-expanded]`), {
      clip: table,
    })
    await strip(page, '32-follow', () => tap(page, `${row} [data-testid=follow]`), { width: 560 })
    await strip(
      page,
      '33-rank-change',
      async () => {
        const moved = page
          .locator(`${row} [data-testid=rank-move]`)
          .or(page.locator('[data-team="Lego Legends"] [data-testid=rank-move]'))
        await recordResult(ctx.games[4]!.id, 60)
        await moved.first().waitFor({ timeout: 30_000 })
      },
      { width: 560 },
    )
    const top = { x: 0, y: 60, width: 1100, height: 500 }
    await strip(page, '34-tabs', () => tap(page, '[role=tab]:nth-of-type(2)'), {
      clip: top,
      width: 560,
    })
    await strip(page, '35-chips', () => tap(page, '[role=radiogroup] button:nth-of-type(2)'), {
      clip: top,
      width: 560,
    })
  })

  test('manager', async ({ page }) => {
    const ctx = await world(true)
    const manager = await createUser({
      name: 'Manager',
      roles: [{ role: 'event_manager', event: ctx.event.id }],
    })
    await login(page, manager.email, manager.password)
    await page.goto(`/events/${ctx.event.id}/planner`)
    const phase = '[data-item^="phase:"]'
    await expect(page.locator(phase).first()).toBeVisible()
    const grid = { x: 0, y: 200, width: 700, height: 500 }
    const b = (await page.locator(phase).first().boundingBox())!
    const from = { x: b.x + 40, y: b.y + 12 }
    await strip(
      page,
      '40-planner-lift',
      async () => {
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(from.x + 3, from.y + 10, { steps: 2 })
        await page.mouse.move(from.x + 4, from.y + 55, { steps: 5 })
      },
      { clip: grid },
    )
    await strip(page, '41-planner-drop', () => page.mouse.up(), { clip: grid })
    await strip(page, '42-help-open', () => tap(page, '[data-testid=planner-help] summary'), {
      width: 560,
    })
    await page.goto(`/events/${ctx.event.id}?tab=assignments`)
    const tree = '[data-testid=schedule-games]'
    await expect(page.locator(tree)).toBeVisible()
    await strip(page, '43-tree-collapse', () => tap(page, `${tree} button[aria-expanded]`), {
      width: 560,
    })
    await strip(page, '44-tree-expand', () => tap(page, `${tree} button[aria-expanded]`), {
      width: 560,
    })
  })
})
