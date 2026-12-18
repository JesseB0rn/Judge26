import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClientResponseError } from 'pocketbase'
import { flushPromises } from '@vue/test-utils'
import { buttonByText, click, makeRole, mountView } from '@/test/utils'
import * as api from '../api'
import { cacheAssignments, writeDraft } from '../drafts'
import { IDLE } from '../lib'
import JudgeDashboardView from '../views/JudgeDashboardView.vue'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import { makeAssignment, makeSheet } from './fixtures'

vi.mock('../api')
vi.mock('@/modules/live/useLiveUpdates', async () => {
  const { ref } = await import('vue')
  return {
    useLiveUpdates: vi.fn<() => unknown>(() => ({
      status: ref('live'),
      lastChecked: ref(undefined),
      check: vi.fn<() => void>(),
    })),
  }
})
const mocked = vi.mocked(api)

const sat = { id: 'sat', date: '2026-06-13', label: 'Saturday' }
const sun = { id: 'sun', date: '2026-06-14', label: 'Sunday' }
const tA = { id: 'tA', name: 'Table A' }
const tB = { id: 'tB', name: 'Table B' }
const final = {
  status: 'finalized' as const,
  outcome: 'completed' as const,
  points: 40,
  time_ms: 95_370,
  updated: '',
}

const rows = [
  makeAssignment({
    id: 'g1',
    team: { id: 'a', name: 'Alpha' },
    day: sat,
    table: tA,
    sequence: 1,
    sheet: final,
  }),
  makeAssignment({ id: 'g2', team: { id: 'b', name: 'Bravo' }, day: sat, table: tA, sequence: 2 }),
  makeAssignment({
    id: 'g3',
    team: { id: 'c', name: 'Charlie' },
    day: sun,
    table: tB,
    sequence: 1,
  }),
]

const judge = { roles: [makeRole('judge', 'event1')] }

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  mocked.listAssignments.mockResolvedValue(rows)
  mocked.listPartsChecks.mockResolvedValue([])
})
afterEach(() => document.body.replaceChildren())

const games = (w: Awaited<ReturnType<typeof mountView>>['wrapper']) =>
  w.findAll('[data-game]').map((el) => el.attributes('data-game'))

describe('JudgeDashboardView', () => {
  it('M5-01 / M5-T01: lists the assigned games in order with their status', async () => {
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
    expect(games(wrapper)).toEqual(['g1', 'g2', 'g3'])
    expect(wrapper.get('[data-game=g1]').text()).toContain('Final')
    expect(wrapper.get('[data-game=g1]').text()).toContain('40')
    expect(wrapper.get('[data-game=g2]').text()).toContain('Not scored')
    expect(wrapper.get('[data-testid=progress]').text()).toBe('1 of 3 scored')
  })

  it('shows the next game to score prominently (one tap to the score sheet)', async () => {
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
    const next = wrapper.get('[data-testid=up-next]')
    expect(next.text()).toContain('Bravo')
    expect(next.attributes('href')).toContain('g2')
  })

  it('M5-02: filters by day and table', async () => {
    const { wrapper, router } = await mountView(JudgeDashboardView, { session: judge })
    await click(buttonByText('Sunday'))
    expect(games(wrapper)).toEqual(['g3'])
    expect(router.currentRoute.value.query.day).toBe('sun')
    await click(buttonByText('All'))
    await click(
      [...document.querySelectorAll('[aria-label=Table] button')].find((b) =>
        b.textContent?.includes('Table A'),
      ) as HTMLElement,
    )
    expect(games(wrapper)).toEqual(['g1', 'g2'])
    await click(buttonByText('To do'))
    expect(games(wrapper)).toEqual(['g2'])
  })

  it('explains an empty assignment list', async () => {
    mocked.listAssignments.mockResolvedValue([])
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
    // M10-01: a judge without a table is told so.
    const empty = wrapper.get('[data-testid=no-assignments]')
    expect(empty.text()).toContain('not assigned to a table')
    // D3-01: and what happens next, with the event's schedule one tap away.
    expect(empty.text()).toContain('appear here as soon as that happens')
    const schedule = wrapper.get('[data-testid=judge-events] a')
    expect(schedule.attributes('href')).toMatch(/event-planner.*event1/)
  })

  it('M5-T13: offline it shows the list saved on the device and pending drafts', async () => {
    cacheAssignments('user1', rows)
    writeDraft({
      gameId: 'g2',
      input: { outcome: 'completed', values: {}, time_ms: 0, points: null },
      stopwatch: IDLE,
      savedAt: 1,
      synced: false,
    })
    mocked.listAssignments.mockRejectedValue(new ClientResponseError({ status: 0 }))
    mocked.saveDraft.mockRejectedValue(new ClientResponseError({ status: 0 }))
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
    expect(wrapper.text()).toContain('No connection')
    expect(games(wrapper)).toEqual(['g1', 'g2', 'g3'])
    expect(wrapper.get('[data-testid=pending-sync]').text()).toContain('One score sheet')
  })

  it('M5-T14: pending drafts are sent when the dashboard opens', async () => {
    writeDraft({
      gameId: 'g2',
      input: { outcome: 'completed', values: { flag: true }, time_ms: 0, points: null },
      stopwatch: IDLE,
      savedAt: 1,
      synced: false,
    })
    mocked.saveDraft.mockResolvedValue({ sheet: makeSheet(), stale: false })
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
    expect(mocked.saveDraft).toHaveBeenCalledWith('g2', expect.anything(), 1, undefined, undefined)
    expect(wrapper.find('[data-testid=pending-sync]').exists()).toBe(false)
  })

  it('a head judge without a table is pointed to the review queue', async () => {
    mocked.listAssignments.mockResolvedValue([])
    const { wrapper } = await mountView(JudgeDashboardView, {
      session: { roles: [makeRole('head_judge', 'event1')] },
    })
    expect(wrapper.find('[role=tab]').exists()).toBe(false)
    expect(wrapper.get('[data-testid=no-assignments]').text()).toContain('review queue')
  })

  it('game links carry the filtered list as return path', async () => {
    const { wrapper } = await mountView(JudgeDashboardView, { session: judge, path: '/?day=sat' })
    const href = wrapper.get('[data-game=g2]').attributes('href')!
    expect(decodeURIComponent(href)).toContain('from=/?day=sat')
  })

  describe('M10-A', () => {
    it('M10-T01: names the table and category the judge is at on the shown day', async () => {
      const { wrapper, router } = await mountView(JudgeDashboardView, { session: judge })
      // All days: both tables.
      expect(wrapper.findAll('[data-testid=my-table-name]').map((e) => e.text())).toEqual([
        expect.stringContaining('Table A'),
        expect.stringContaining('Table B'),
      ])
      await router.push('/?day=sat')
      await flushPromises()
      const names = wrapper.findAll('[data-testid=my-table-name]').map((e) => e.text())
      expect(names).toHaveLength(1)
      expect(names[0]).toContain('Table A')
      expect(names[0]).toContain(rows[0]!.category.name)
    })

    it('M10-07: a head judge at a table loads that table’s games and can switch tables', async () => {
      const { wrapper } = await mountView(JudgeDashboardView, {
        session: { roles: [makeRole('head_judge', 'event1')] },
        path: '/?seat=tA',
      })
      expect(mocked.listAssignments).toHaveBeenCalledWith('tA')
      expect(wrapper.get('[data-testid=my-table]').text()).toContain('You are judging at')
      expect(wrapper.get('[data-testid=step-in]').text()).toContain('Switch table')
      // Games link back to this table's dashboard (M10-02 returns here).
      expect(wrapper.get('[data-testid=up-next]').attributes('href')).toContain('seat=tA')
    })

    it('judges have no step-in link', async () => {
      const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
      expect(mocked.listAssignments).toHaveBeenCalledWith(undefined)
      expect(wrapper.find('[data-testid=step-in]').exists()).toBe(false)
    })
  })

  describe('M10-B', () => {
    const parts = {
      id: 'p1',
      title: 'Parts check',
      place: '',
      day: sat,
      starts_at: '08:00',
      duration_minutes: 30,
      blocks_first_round: true,
      completed_at: '',
      table: tA,
      confirmed_at: '',
      confirmed_by: null,
    }

    it('M10-16: the parts check comes first and is confirmed for the table', async () => {
      mocked.listPartsChecks.mockResolvedValue([parts])
      mocked.confirmPartsCheck.mockResolvedValue({
        ...parts,
        confirmed_at: '2026-06-13 08:10:00.000Z',
        confirmed_by: { id: 'user1', name: 'Judy' },
      })
      const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
      const next = wrapper.get('[data-testid=up-next]')
      expect(next.text()).toContain('Parts check')
      await click(next.get('[data-testid=parts-confirm]').element as HTMLElement)
      expect(mocked.confirmPartsCheck).toHaveBeenCalledWith('p1', 'tA', true)
      expect(wrapper.get('[data-testid=up-next]').text()).toContain('Bravo')
      expect(wrapper.get('[data-parts-check=p1]').attributes('data-done')).toBe('true')
    })

    it('M10-T14: a locked game shows why in the list and up next', async () => {
      mocked.listAssignments.mockResolvedValue(
        rows.map((r) => (r.id === 'g2' ? { ...r, gate: 'not_released' as const } : r)),
      )
      const { wrapper } = await mountView(JudgeDashboardView, { session: judge })
      expect(wrapper.get('[data-testid=up-next-locked]').text()).toContain(
        'Waiting for the release',
      )
      expect(wrapper.get('[data-game=g2] [data-gate]').attributes('data-gate')).toBe('not_released')
    })

    it('E2-04: a release that arrives live is announced with the team up next; a tap opens it', async () => {
      const locked = rows.map((r) => (r.id === 'g2' ? { ...r, gate: 'not_released' as const } : r))
      mocked.listAssignments.mockResolvedValue(locked)
      const { router } = await mountView(JudgeDashboardView, { session: judge })
      // Nothing on the first load.
      expect(document.querySelector('[data-testid=released-moment]')).toBeNull()

      mocked.listAssignments.mockResolvedValue(rows)
      const reload = vi.mocked(useLiveUpdates).mock.calls.at(-1)![1] as () => Promise<void>
      await reload()
      await flushPromises()
      const moment = document.querySelector<HTMLElement>('[data-testid=released-moment]')!
      expect(moment.querySelector('[data-testid=released-team]')!.textContent).toContain('Bravo')
      moment.click()
      await new Promise((r) => setTimeout(r, 450))
      await flushPromises()
      expect(router.currentRoute.value.name).toBe('judging-game')
      expect(router.currentRoute.value.params.id).toBe('g2')
    })
  })
})
