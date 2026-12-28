import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import {
  makeCategory,
  makeEvent,
  makeGame,
  makeRole,
  makeRound,
  makeTable,
  mountView,
} from '@/test/utils'
import * as api from '../api'
import { listEventDays } from '@/modules/rankings/api'
import EventScheduleTab from '../components/EventScheduleTab.vue'

vi.mock('../api')
vi.mock('@/modules/rankings/api')
vi.mock('@/modules/headToHead/api')
const mocked = vi.mocked(api)
vi.mock('@/modules/board/api', async (original) => ({
  ...(await original<typeof import('@/modules/board/api')>()),
  loadBoard: vi.fn<typeof import('@/modules/board/api').loadBoard>(async () => ({
    table_labels: 'table_number' as const,
    categories: [],
    rounds: [],
    tables: [],
    teams: [],
    games: [],
    judges: [],
  })),
  subscribeBoard: vi.fn<typeof import('@/modules/board/api').subscribeBoard>(async () => () => {}),
}))

const round = makeRound('R1', 1)
const placed = makeGame({
  id: 'g1',
  team: 'alpha',
  table: 't1',
  sequence: 1,
  status: 'scheduled',
  expand: { team: { id: 'alpha', name: 'Alpha' } as never, round },
})
const waiting = makeGame({
  id: 'g2',
  team: 'bravo',
  status: 'scheduled',
  expand: { team: { id: 'bravo', name: 'Bravo' } as never, round },
})

beforeEach(() => {
  vi.resetAllMocks()
  mocked.listTables.mockResolvedValue([makeTable({ id: 't1', name: 'Table 1', judges: ['grace'] })])
  mocked.listEventCategories.mockResolvedValue([makeCategory()])
  vi.mocked(listEventDays).mockResolvedValue([])
  mocked.listEventRounds.mockResolvedValue([round])
  mocked.listEventJudges.mockResolvedValue([
    { id: 'grace', name: 'Grace' },
    { id: 'hugo', name: 'Hugo' },
  ])
  mocked.countTeams.mockResolvedValue({ cat1: 2 })
  mocked.listScheduleGames.mockResolvedValue([placed, waiting])
  mocked.listScheduleIssues.mockResolvedValue([])
})

const mountTab = () =>
  mountView(EventScheduleTab, {
    props: { event: makeEvent(), canManage: true },
    session: { roles: [makeRole('event_manager', 'event1')] },
  })

describe('EventScheduleTab', () => {
  it('shows placed and unplaced games and reports no conflicts', async () => {
    const { wrapper } = await mountTab()
    expect(wrapper.get('[data-testid=schedule-summary]').text()).toBe('1 assigned · 1 unassigned')
    expect(wrapper.get('[data-tree-table="Table 1"] [data-game=g1]').text()).toContain('Grace')
    expect(wrapper.get('[data-tree-table=""] [data-game=g2]').text()).toContain('No judge')
    expect(wrapper.get('[data-testid=schedule-issues]').text()).toContain('No conflicts')
  })

  it('lists conflicts of the current schedule with team names', async () => {
    mocked.listScheduleIssues.mockResolvedValue([
      { code: 'sequence_in_use', field: 'sequence', gameId: 'g1', message: 'Sequence is used.' },
    ])
    const { wrapper } = await mountTab()
    expect(wrapper.get('[data-testid=schedule-issues]').text()).toContain(
      'One conflict in the current schedule',
    )
    const group = wrapper.get('[data-testid=issue-group]').text()
    expect(group).toContain('That sequence number is already used on this table in this round.')
    expect(group).toContain('Alpha (Round 1)')
  })

  it('shows the server message for issue codes it does not know', async () => {
    mocked.listScheduleIssues.mockResolvedValue([
      { code: 'something_new', field: 'sequence', gameId: 'g1', message: 'As sent.' },
    ])
    const { wrapper } = await mountTab()
    expect(wrapper.get('[data-testid=issue-group]').text()).toContain('As sent.')
  })

  it('explains why staff without manager access cannot generate the schedule', async () => {
    const { wrapper } = await mountView(EventScheduleTab, {
      props: { event: makeEvent(), canManage: false },
      session: { roles: [makeRole('judge', 'event1')] },
    })

    expect(wrapper.get('[data-testid=schedule-permission]').text()).toContain(
      'Only event managers and admins can create games or generate schedules.',
    )
    expect(wrapper.text()).not.toContain('Generate schedule')
    // The board is for managers; judges see the game list.
    expect(wrapper.find('[data-testid=event-board]').exists()).toBe(false)
  })

  it('preview shows why games do not fit, without saving', async () => {
    mocked.generateSchedule.mockResolvedValue({
      status: 'infeasible',
      message: 'Only 1 of 2 games fit without conflicts.',
      placedCount: 1,
      unplaced: [{ gameId: 'g2', reasons: ['no_compatible_table'] }],
    })
    const { wrapper } = await mountTab()
    const preview = wrapper.findAll('button').find((b) => b.text() === 'Preview')!
    await preview.trigger('click')
    await flushPromises()

    expect(mocked.generateSchedule).toHaveBeenCalledWith('event1', true)
    expect(wrapper.get('[data-testid=generation-summary]').text()).toContain(
      'Some teams have no active table in their category.',
    )
    expect(wrapper.get('[data-testid=unplaced]').text()).toContain(
      'No active table accepts this category. Add one on the board. (Bravo (Round 1))',
    )
  })

  it('reloads the schedule after a generated schedule is saved', async () => {
    mocked.generateSchedule.mockResolvedValue({
      status: 'complete',
      placements: [],
      dry_run: false,
      created_games: 2,
    })
    const { wrapper } = await mountTab()
    mocked.listScheduleGames.mockClear()
    const generate = wrapper.findAll('button').find((b) => b.text().includes('Generate schedule'))!
    await generate.trigger('click')
    await flushPromises()
    expect(mocked.generateSchedule).toHaveBeenCalledWith('event1', false)
    expect(mocked.listScheduleGames).toHaveBeenCalled()
    expect(wrapper.get('[data-testid=generation-summary]').text()).toContain(
      '2 missing games created.',
    )
  })

  it('M8-E: managers assign tables, judges and teams on the board in this tab', async () => {
    const { wrapper } = await mountTab()
    expect(wrapper.find('[data-testid=event-board]').exists()).toBe(true)
    expect(wrapper.find('[data-testid=assignment-board]').exists()).toBe(true)
  })

  // --- M14: judges on the games -----------------------------------------------------------

  const menuItem = (name: string) =>
    [...document.querySelectorAll<HTMLElement>('[role=menuitemcheckbox]')]
      .reverse()
      .find((el) => el.dataset.judge === name)!
  const openMenu = async (button: { trigger: (e: string) => Promise<void> }) => {
    await button.trigger('click')
    await flushPromises()
  }

  it('M14: a judge is added to one game, then taken off again', async () => {
    mocked.changeGameJudges.mockResolvedValue([{ id: 'g2', judges: ['hugo'], updated: 'v2' }])
    const { wrapper } = await mountTab()
    expect(wrapper.get('[data-testid=schedule-without-judge]').text()).toContain('1 without')
    await openMenu(wrapper.get('[data-game=g2] [data-testid=judge-menu]'))
    menuItem('Hugo').click()
    await flushPromises()
    const [event, games, change] = mocked.changeGameJudges.mock.calls[0]!
    expect([event, games.map((g) => g.id), change]).toEqual(['event1', ['g2'], { add: ['hugo'] }])
    expect(wrapper.get('[data-game=g2]').text()).toContain('Hugo')
    expect(wrapper.find('[data-testid=schedule-without-judge]').exists()).toBe(false)

    mocked.changeGameJudges.mockResolvedValue([{ id: 'g2', judges: [], updated: 'v3' }])
    await wrapper.get('[aria-label="Remove Hugo from Bravo"]').trigger('click')
    await flushPromises()
    // The version the first change returned is the one the second is based on.
    const last = mocked.changeGameJudges.mock.calls[1]!
    expect(last[1][0]!.updated).toBe('v2')
    expect(last[2]).toEqual({ remove: ['hugo'] })
    expect(wrapper.get('[data-game=g2]').text()).toContain('No judge')
  })

  it('M14: a whole round gets a judge; judges of the table are fixed', async () => {
    mocked.changeGameJudges.mockResolvedValue([])
    const { wrapper } = await mountTab()
    await openMenu(wrapper.get('[data-tree-round=R1] [data-testid=judge-menu]'))
    menuItem('Hugo').click()
    await flushPromises()
    expect(mocked.changeGameJudges.mock.calls[0]![1].map((g) => g.id)).toEqual(['g1', 'g2'])
    document.body.replaceChildren()

    const second = await mountTab()
    await openMenu(second.wrapper.get('[data-game=g1] [data-testid=judge-menu]'))
    expect(menuItem('Grace').getAttribute('aria-disabled')).toBe('true')
  })

  it('M14: creates the missing games of one category, or says why it cannot', async () => {
    mocked.generateSchedule.mockResolvedValue({
      status: 'infeasible',
      message: '',
      placedCount: 0,
      unplaced: [{ gameId: '', label: 'Bravo', category: 'RM-J', reasons: ['no_active_table'] }],
    })
    const { wrapper } = await mountTab()
    const button = wrapper.get('[data-testid=create-runs]')
    expect(button.text()).toBe('Schedule 1 game')
    await button.trigger('click')
    await flushPromises()
    expect(mocked.generateSchedule).toHaveBeenCalledWith('event1', false, 'cat1')
    expect(wrapper.get('[data-testid=create-runs-failed]').text()).toContain('(Bravo)')
  })

  it('M14: a head-to-head round offers to generate its games', async () => {
    mocked.listEventCategories.mockResolvedValue([makeCategory({ format: 'head_to_head' })])
    mocked.listScheduleGames.mockResolvedValue([])
    const { wrapper } = await mountTab()
    expect(wrapper.find('[data-testid=create-runs]').exists()).toBe(false)
    await wrapper.get('[data-testid=create-round-games]').trigger('click')
    await flushPromises()
    const dialog = document.querySelector('[role=dialog]')!
    // Filled in on the first opening: every team against every other.
    expect([...dialog.querySelectorAll('input')].map((i) => i.value)).toContain('1')
    expect(dialog.querySelector<HTMLButtonElement>('[data-testid=generate-games]')!.disabled).toBe(
      false,
    )
  })

  it('M14: staff without manager access see the judges but cannot change them', async () => {
    const { wrapper } = await mountView(EventScheduleTab, {
      props: { event: makeEvent(), canManage: false },
      session: { roles: [makeRole('judge', 'event1')] },
    })
    expect(wrapper.get('[data-game=g1]').text()).toContain('Grace')
    expect(wrapper.find('[data-testid=judge-menu]').exists()).toBe(false)
  })
})
