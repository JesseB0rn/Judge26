import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { DECISIVE_CASES, WRO_2026_ROBOSPORTS } from '@judge26/match-engine'
import { buttonByText, click, makeRole, mountView } from '@/test/utils'
import * as api from '../api'
import ScoreGameView from '../views/ScoreGameView.vue'
import {
  asGame,
  drawLayout,
  drawLength,
  layoutCell,
  layoutCode,
  parseLayout,
  withBall,
  withCheck,
  withMatch,
} from '../headToHead'
import { issueGroup } from '../useScoreSheet'
import { makePayload, makeSheet } from './fixtures'
import type { ScoreValues } from '@judge26/scoring-engine'

vi.mock('../api')
vi.mock('@/modules/live/useLiveUpdates', () => ({ useLiveUpdates: vi.fn<() => void>() }))
const mocked = vi.mocked(api)
const judge = { roles: [makeRole('judge', 'event1')] }

describe('head-to-head helpers (M12-09, M12-10)', () => {
  it('draws a ball layout with six coin tosses, stored as a code', () => {
    const tosses = [true, false, false, true, false, true]
    const layout = drawLayout(() => tosses.shift()!)
    expect(layout).toEqual({ orange: ['A', 'B', 'B', 'A'], purple: 2 })
    expect(layoutCode(layout)).toBe('ABBA/3')
    expect(parseLayout('ABBA/3')).toEqual(layout)
    expect(parseLayout('ABBA/5')).toBeNull()
    // The purple ball takes the free position of its column.
    expect(layoutCell(layout, 2, 'B')).toBe('orange')
    expect(layoutCell(layout, 2, 'A')).toBe('purple')
    expect(layoutCell(layout, 0, 'B')).toBe('empty')
  })

  it('draws a match length of 60 to 120 whole seconds', () => {
    expect(drawLength(WRO_2026_ROBOSPORTS, () => 0)).toBe(60_000)
    expect(drawLength(WRO_2026_ROBOSPORTS, () => 0.9999)).toBe(120_000)
    for (let i = 0; i < 50; i++) {
      const ms = drawLength(WRO_2026_ROBOSPORTS)
      expect(ms % 1000).toBe(0)
      expect(ms).toBeGreaterThanOrEqual(60_000)
      expect(ms).toBeLessThanOrEqual(120_000)
    }
  })

  it('edits matches and ball counts without touching the rest', () => {
    let game = asGame(null)
    game = withMatch(game, 1, withBall(null, 'a', 'orange', 2))
    expect(game.matches).toEqual([null, { balls: { a: { orange: 2 } } }])
    game = withMatch(game, 1, withBall(game.matches[1], 'a', 'orange', null))
    expect(game.matches[1]).toEqual({ balls: { a: {} } })
    expect(withMatch(game, 1, null).matches).toEqual([])
  })

  it('M12-11: a failed robot check forfeits the game; passing it again lifts the forfeit', () => {
    let game = withCheck(asGame({}), 'b', false)
    expect(game.forfeit).toEqual({ case: 'robot_check', team: 'b' })
    game = withCheck(game, 'b', true)
    expect(game.forfeit).toBeUndefined()
    expect(game.checks).toEqual({ b: true })
  })

  it('groups issues by sheet part', () => {
    expect(issueGroup('matches[2].balls.a.orange')).toBe('match-3')
    expect(issueGroup('checks.a')).toBe('checks')
    expect(issueGroup('forfeit.team')).toBe('forfeit')
  })
})

describe('head-to-head score sheet (M12-09, M12-12)', () => {
  const payload = (values: Record<string, unknown> = {}, knockout = false, tiebreak = false) =>
    makePayload({
      ruleset: null,
      opponent: { id: 'team2', name: 'Ball Busters', organization: '', country: '' },
      category: { id: 'cat1', name: 'RoboSports', code: 'RS', format: 'head_to_head' },
      head_to_head: {
        config: WRO_2026_ROBOSPORTS,
        cases: [...DECISIVE_CASES],
        knockout,
        tiebreak,
      },
      // A head-to-head sheet stores the game input, not the ruleset's flat values.
      sheet: makeSheet({ ruleset: '', values: values as ScoreValues }),
    })

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'],
    })
    vi.resetAllMocks()
    localStorage.clear()
    mocked.saveDraft.mockImplementation(async (_id, input, savedAt) => ({
      sheet: makeSheet({ ...input, points: 0, client_saved_at: savedAt }),
      stale: false,
    }))
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  const mount = async (values?: Record<string, unknown>, knockout = false, tiebreak = false) => {
    mocked.getSheet.mockResolvedValue(payload(values, knockout, tiebreak))
    const view = await mountView(ScoreGameView, { props: { id: 'game1' }, session: judge })
    await flushPromises()
    return view.wrapper
  }

  const A_WINS = { balls: { a: { orange: 0, purple: 1 }, b: { orange: 5, purple: 0 } } }
  const TIE = { balls: { a: { orange: 2, purple: 0 }, b: { orange: 2, purple: 0 } } }

  it('names both teams and shows one panel per match, without stopwatch or outcome', async () => {
    const wrapper = await mount()
    expect(wrapper.get('[data-testid=team-name]').text()).toBe('Robo Rangers vs Ball Busters')
    expect(wrapper.findAll('[data-testid=match-panel]')).toHaveLength(3)
    expect(wrapper.find('[data-testid=stopwatch]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=live-total]').text()).toBe('–')
  })

  it('M12-T19: lists the missing matches and the robot checks', async () => {
    const wrapper = await mount({ matches: [A_WINS] })
    const missing = wrapper.get('[data-testid=missing]').text()
    expect(missing).toContain('Robot check')
    expect(missing).toContain('Match 2')
    expect(missing).toContain('Match 3')
    expect(missing).not.toContain('Match 1')
  })

  it('counts balls with the steppers and shows the live result', async () => {
    const wrapper = await mount()
    const panel = wrapper.findAll('[data-testid=match-panel]')[0]!
    const plus = panel.get('[data-testid=balls-b]').findAll('button')
    // Orange + for team b, twice.
    await plus[1]!.trigger('click')
    await plus[1]!.trigger('click')
    expect(panel.get('[data-testid=count-b-orange]').text()).toBe('2')
    expect(panel.get('[data-testid=count-a-orange]').text()).toBe('–')
  })

  it('M15-12: one tap sets the balls nobody counted to 0', async () => {
    const wrapper = await mount()
    const panel = wrapper.findAll('[data-testid=match-panel]')[0]!
    await panel.get('[data-testid=balls-b]').findAll('button')[1]!.trigger('click')
    await panel.get('[data-testid=rest-zero]').trigger('click')
    expect(panel.get('[data-testid=count-b-orange]').text()).toBe('1')
    expect(panel.get('[data-testid=count-a-orange]').text()).toBe('0')
    expect(panel.get('[data-testid=count-a-purple]').text()).toBe('0')
    expect(panel.find('[data-testid=rest-zero]').exists()).toBe(false)
  })

  it('M12-12: a complete game is submitted with both teams signing', async () => {
    const wrapper = await mount({ checks: { a: true, b: true }, matches: [A_WINS, TIE, TIE] })
    expect(wrapper.get('[data-testid=live-total]').text()).toBe('3 : 0')
    mocked.submitSheet.mockResolvedValue({ sheet: makeSheet({ status: 'submitted' }) })
    await click(buttonByText('Submit score'))
    const dialog = document.querySelector('[role=dialog]') as HTMLElement
    expect(dialog.querySelector('[data-testid=submit-score]')!.textContent).toContain('3 : 0')
    const submit = buttonByText('Submit score', dialog)
    expect(submit.disabled).toBe(true)
    const thumbs = dialog.querySelectorAll('[data-testid=slide-thumb]')
    expect(thumbs).toHaveLength(2)
    thumbs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await flushPromises()
    expect(submit.disabled).toBe(true)
    thumbs[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await flushPromises()
    await click(submit)
    expect(mocked.submitSheet).toHaveBeenCalledWith(
      'game1',
      expect.objectContaining({ outcome: 'completed' }),
      { team_confirmation: 'confirmed', opponent_confirmation: 'confirmed' },
      expect.anything(),
    )
  })

  it('M12-11: a failed robot check records the forfeit', async () => {
    const wrapper = await mount()
    await wrapper.get('[data-testid=check-b-failed]').trigger('click')
    await wrapper.get('[data-testid=check-a-passed]').trigger('click')
    expect(wrapper.text()).toContain('Ball Busters did not pass the robot check')
    expect(wrapper.get('[data-testid=live-total]').text()).toBe('3 : 0')
  })

  it('M12-18: an equal knock-out game asks for an additional match until one is won', async () => {
    const B_WINS = { balls: { a: { orange: 5, purple: 0 }, b: { orange: 0, purple: 1 } } }
    const even = { checks: { a: true, b: true }, matches: [A_WINS, B_WINS, TIE] }
    const wrapper = await mount(even, true)
    expect(wrapper.find('[data-testid=knockout-undecided]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid=match-panel]')).toHaveLength(4)
    expect(wrapper.get('[data-testid=missing]').text()).toContain('Additional match 1')

    const decided = await mount({ ...even, extra: [TIE, A_WINS] }, true)
    expect(decided.get('[data-testid=knockout-decision]').text()).toBe(
      'Robo Rangers goes through by winning an additional match (rule 7.10).',
    )
    expect(decided.findAll('[data-testid=match-panel]')).toHaveLength(5)
  })

  it('M12-19: a tie-break game has additional matches only, until one team has two more wins', async () => {
    const B_WINS = { balls: { a: { orange: 5, purple: 0 }, b: { orange: 0, purple: 1 } } }
    const fresh = await mount({ matches: [], extra: [] }, false, true)
    expect(fresh.find('[data-node=checks]').exists()).toBe(false)
    expect(fresh.findAll('[data-testid=match-panel]')).toHaveLength(1)
    expect(fresh.get('[data-testid=tiebreak-status]').text()).toBe(
      'Still open: 0 : 0 in matches won.',
    )

    const open = await mount({ matches: [], extra: [A_WINS, B_WINS, A_WINS] }, false, true)
    expect(open.findAll('[data-testid=match-panel]')).toHaveLength(4)
    expect(open.get('[data-testid=tiebreak-status]').text()).toBe(
      'Still open: 2 : 1 in matches won.',
    )

    const done = await mount({ matches: [], extra: [A_WINS, A_WINS] }, false, true)
    expect(done.findAll('[data-testid=match-panel]')).toHaveLength(2)
    expect(done.get('[data-testid=tiebreak-status]').text()).toBe(
      'Robo Rangers wins the tie-break.',
    )
  })
})
