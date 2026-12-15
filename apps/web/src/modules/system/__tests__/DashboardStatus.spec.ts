import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import * as eventsApi from '@/modules/events/api'
import * as judgingApi from '@/modules/judging/api'
import * as templatesApi from '@/modules/templates/api'
import { makeEvent, makeRole, mountView } from '@/test/utils'
import DashboardStatus from '../components/DashboardStatus.vue'
import { makeAssignment } from '@/modules/judging/__tests__/fixtures'

vi.mock('@/modules/events/api')
vi.mock('@/modules/judging/api')
vi.mock('@/modules/templates/api')
vi.mock('@/modules/live/useLiveUpdates', () => ({
  useLiveUpdates: vi.fn<() => unknown>(() => ({ status: ref('live'), lastChecked: ref() })),
}))

// D6-04 (docs/design-review/design-review.md, ANI-61) and E3-01 (polish-review.md, ANI-78): the
// home page says what needs the user now.

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 00:00:00.000Z`
}

describe('DashboardStatus', () => {
  afterEach(() => document.body.replaceChildren())

  it('lists a judge’s next game, sheets waiting, a draft’s setup and the next day, each a link', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({ waiting: 2, events: [] })
    vi.mocked(judgingApi.listAssignments).mockResolvedValue([
      makeAssignment({ team: { id: 'a', name: 'Alpha' } }),
    ])
    vi.mocked(eventsApi.listEvents).mockResolvedValue([
      makeEvent({ id: 'e1', name: 'WRO Final' }),
      makeEvent({ id: 'e2', name: 'Spring Cup', status: 'draft' }),
    ])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([
      { event: 'e1', date: '2999-06-13 00:00:00.000Z' },
    ])
    vi.mocked(templatesApi.getSetupStatus).mockResolvedValue({
      steps: [
        { key: 'days', done: true, needs: [] },
        { key: 'categories', done: false, needs: [] },
      ],
    } as never)
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin'), makeRole('judge', 'e1')] },
    })
    const text = wrapper.get('[data-testid=dashboard-status]').text()
    expect(text).toContain('Up next at Table A: Alpha')
    expect(text).toContain('2 score sheets waiting for review')
    expect(text).toContain('Spring Cup: setup 1 of 2 steps')
    expect(text).toContain('Next: WRO Final on')
    expect(wrapper.findAll('[data-testid=dashboard-status] a')).toHaveLength(4)
  })

  it('E4-04: the floor map follows the event live', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({ waiting: 0, events: [] })
    vi.mocked(eventsApi.listEvents).mockResolvedValue([makeEvent({ id: 'e1', name: 'WRO Final' })])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([{ event: 'e1', date: today() }])
    vi.mocked(judgingApi.getEventChecks).mockResolvedValue({
      event: { id: 'e1', name: 'WRO Final', status: 'running' },
      can_manage: true,
      parts_checks: [],
      rounds: [],
    })
    const day = { id: 'd1', date: today(), label: '' }
    const game = (sheet: null | { status: 'draft' }) =>
      makeAssignment({
        id: 'g1',
        day,
        table: { id: 'tA', name: 'Table A' },
        team: { id: 't1', name: 'Alpha' },
        sheet: sheet && { ...sheet, outcome: 'completed', points: 0, time_ms: 0, updated: '' },
      })
    vi.mocked(judgingApi.listEventScores).mockResolvedValue([game(null)])
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin')] },
    })
    const tile = () => wrapper.get('[data-testid=floor] [data-table="Table A"]')
    expect(tile().attributes('data-state')).toBe('ready')

    // A judge starts the sheet: the event's revision changes and the panel reloads.
    vi.mocked(judgingApi.listEventScores).mockResolvedValue([game({ status: 'draft' })])
    const calls = vi.mocked(useLiveUpdates).mock.calls
    const [key, reload] = calls.at(-1)!
    expect(key()).toBe('e1')
    await reload()
    await flushPromises()
    expect(tile().attributes('data-state')).toBe('scoring')
    expect(tile().text()).toContain('Alpha')
  })

  it('E3-01: an event on today gets its day panel: rounds, the round on now, the next gate', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({
      waiting: 1,
      events: [{ id: 'e1', name: 'WRO Final', waiting: 1 }],
    })
    vi.mocked(eventsApi.listEvents).mockResolvedValue([makeEvent({ id: 'e1', name: 'WRO Final' })])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([{ event: 'e1', date: today() }])
    const day = { id: 'd1', date: today(), label: '' }
    const round = (id: string, starts_at: string) => ({
      id,
      key: id,
      name: `Round ${id}`,
      position: 1,
      starts_at,
    })
    vi.mocked(judgingApi.listEventScores).mockResolvedValue([
      makeAssignment({
        id: 'g1',
        day,
        round: round('1', '09:00'),
        sheet: { status: 'finalized', outcome: 'completed', points: 1, time_ms: 0, updated: '' },
      }),
      makeAssignment({
        id: 'g2',
        day,
        round: round('2', '10:00'),
        sheet: { status: 'submitted', outcome: 'completed', points: 1, time_ms: 0, updated: '' },
      }),
    ])
    vi.mocked(judgingApi.getEventChecks).mockResolvedValue({
      event: { id: 'e1', name: 'WRO Final', status: 'running' },
      can_manage: true,
      parts_checks: [],
      rounds: [],
    })
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin')] },
    })
    const panel = wrapper.get('[data-testid=today-event]')
    expect(panel.text()).toContain('WRO Final')
    expect(
      panel.findAll('[data-testid=today-round]').map((r) => r.attributes('data-state')),
    ).toEqual(['done', 'now'])
    expect(panel.get('[data-testid=today-waiting]').text()).toContain('One score sheet waiting')
    // The sheet is counted once: in the panel, not again in the list.
    expect(wrapper.find('[data-line=review]').exists()).toBe(false)
  })

  it('stays out of the way when nothing needs the user', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({ waiting: 0, events: [] })
    vi.mocked(eventsApi.listEvents).mockResolvedValue([makeEvent({ id: 'e1' })])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([])
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin')] },
    })
    expect(wrapper.get('[data-testid=dashboard-quiet]').text()).toContain(
      'Nothing needs you right now.',
    )
    expect(wrapper.find('[data-testid=dashboard-status] a').exists()).toBe(false)
  })
})
