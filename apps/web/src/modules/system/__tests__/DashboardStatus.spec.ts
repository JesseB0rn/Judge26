import { afterEach, describe, expect, it, vi } from 'vitest'
import * as eventsApi from '@/modules/events/api'
import * as judgingApi from '@/modules/judging/api'
import * as templatesApi from '@/modules/templates/api'
import { makeEvent, makeRole, mountView } from '@/test/utils'
import DashboardStatus from '../components/DashboardStatus.vue'

vi.mock('@/modules/events/api')
vi.mock('@/modules/judging/api')
vi.mock('@/modules/templates/api')

// D6-04 (docs/design-review/ROADMAP.md, ANI-61): the dashboard says what needs the user now.

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} 00:00:00.000Z`
}

describe('DashboardStatus', () => {
  afterEach(() => document.body.replaceChildren())

  it('lists waiting sheets, today’s event and a draft’s setup progress, each a link', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({ waiting: 2, events: [] })
    vi.mocked(eventsApi.listEvents).mockResolvedValue([
      makeEvent({ id: 'e1', name: 'WRO Final' }),
      makeEvent({ id: 'e2', name: 'Spring Cup', status: 'draft' }),
    ])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([{ event: 'e1', date: today() }])
    vi.mocked(templatesApi.getSetupStatus).mockResolvedValue({
      steps: [
        { key: 'days', done: true, needs: [] },
        { key: 'categories', done: false, needs: [] },
      ],
    } as never)
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin')] },
    })
    const text = wrapper.get('[data-testid=dashboard-status]').text()
    expect(text).toContain('2 score sheets waiting for review')
    expect(text).toContain('WRO Final takes place today')
    expect(text).toContain('Spring Cup: setup 1 of 2 steps')
    expect(wrapper.findAll('[data-testid=dashboard-status] a')).toHaveLength(3)
  })

  it('stays out of the way when nothing needs the user', async () => {
    vi.mocked(judgingApi.getReviewCount).mockResolvedValue({ waiting: 0, events: [] })
    vi.mocked(eventsApi.listEvents).mockResolvedValue([makeEvent({ id: 'e1' })])
    vi.mocked(eventsApi.listAllDayDates).mockResolvedValue([])
    const { wrapper } = await mountView(DashboardStatus, {
      session: { roles: [makeRole('admin')] },
    })
    expect(wrapper.find('[data-testid=dashboard-status]').exists()).toBe(false)
  })
})
