import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { FI_2026_RUBRICS } from '@judge26/scoring-engine'
import { buttonByText, click, makeRole, mountView } from '@/test/utils'
import * as judgingApi from '@/modules/judging/api'
import ScoreGameView from '@/modules/judging/views/ScoreGameView.vue'
import { makePayload, makeSheet } from '@/modules/judging/__tests__/fixtures'
import * as api from '../api'
import type { DeliberationPayload } from '../api'
import DeliberationPanel from '../components/DeliberationPanel.vue'
import PresentationTimer from '../components/PresentationTimer.vue'
import { awardKey, awardsToSave, certificate, criteria, deliberationKeys } from '../lib'
import AwardsPanel from '../components/AwardsPanel.vue'

vi.mock('@/modules/judging/api')
vi.mock('../api')
vi.mock('@/modules/live/useLiveUpdates', () => ({ useLiveUpdates: vi.fn<() => void>() }))
const judgingMocked = vi.mocked(judgingApi)
const mocked = vi.mocked(api)

describe('judged helpers (M13)', () => {
  it('M13-14: certificates by the best 25 % / 50 % of the ranked teams', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((r) => certificate(r, 8))).toEqual([
      'gold',
      'gold',
      'silver',
      'silver',
      'bronze',
      'bronze',
      'bronze',
      'bronze',
    ])
    // M15-20: the best team always gets gold.
    expect(certificate(1, 1)).toBe('gold')
    expect([1, 2, 3].map((r) => certificate(r, 3))).toEqual(['gold', 'bronze', 'bronze'])
    expect(certificate(2, 8, { gold: 10, silver: 30 })).toBe('silver')
  })

  it('M15-09: the deliberation is the round whose attempts are added up', () => {
    const round = (key: string, op: string) => ({ key, attempts: { op } })
    const config = (...rounds: unknown[]) => ({ rounds }) as never
    expect(deliberationKeys(config(round('V', 'AVG'), round('D', 'ADD')))).toEqual(['D'])
    expect(deliberationKeys(config(round('V', 'ADD')))).toEqual([])
    expect(deliberationKeys(null)).toEqual([])
  })

  it('lists the rubric criteria with their section, points and scale', () => {
    const rows = criteria(FI_2026_RUBRICS.junior)
    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual({
      id: 'idea',
      label: 'Idea, Quality & Creativity',
      section: 'Project & Innovation',
      points: 30,
      scale: 10,
    })
    expect(rows.at(-1)!.section).toBe('Presentation & Team Spirit')
    expect(criteria(null)).toEqual([])
  })
})

describe('PresentationTimer (M13-05)', () => {
  it('counts down 5 min presentation, then 5 min questions; skips and resets', async () => {
    let now = 0
    vi.useFakeTimers()
    const wrapper = mount(PresentationTimer, { props: { now: () => now } })
    const clock = () => wrapper.get('[data-testid=timer-clock]').text()
    const phase = () => wrapper.get('[data-testid=presentation-timer]').attributes('data-phase')
    expect(clock()).toBe('5:00')
    expect(phase()).toBe('ready')
    await wrapper.get('[data-testid=timer-start]').trigger('click')
    now = 61_000
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(phase()).toBe('presentation')
    expect(clock()).toBe('3:59')
    await wrapper.get('[data-testid=timer-questions]').trigger('click')
    expect(phase()).toBe('questions')
    expect(clock()).toBe('5:00')
    now = 61_000 + 5 * 60_000
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(phase()).toBe('over')
    expect(clock()).toBe('0:00')
    await wrapper.get('[data-testid=timer-reset]').trigger('click')
    expect(phase()).toBe('ready')
    vi.useRealTimers()
  })
})

const deliberation = (): DeliberationPayload => ({
  category: {
    id: 'cat1',
    name: 'FI Elementary',
    code: 'FIE',
    event: 'event1',
    format: 'judged',
    results_published_at: '',
  },
  rounds: [
    { id: 'rV', key: 'V', name: 'Judging', visits: true },
    { id: 'rD', key: 'D', name: 'Deliberation', visits: false },
  ],
  rulesets: { rs1: FI_2026_RUBRICS.elementary },
  teams: [
    {
      id: 'b',
      name: 'Bees',
      organization: 'School B',
      country: 'CH',
      visits: [
        {
          game: 'g3',
          round: 'rV',
          attempt: 1,
          session: 1,
          group: { id: 't1', name: 'Group 1' },
          conflict: [],
          status: 'completed',
          points: 120,
          sheet: {
            status: 'finalized',
            ruleset: 'rs1',
            values: { idea: 6 },
            comment: '',
            judge: 'J1',
          },
        },
        {
          game: 'g4',
          round: 'rV',
          attempt: 2,
          session: 2,
          group: { id: 't2', name: 'Group 2' },
          conflict: ['Judge Two'],
          status: 'scheduled',
          points: null,
          sheet: null,
        },
      ],
      corrections: [],
      planned: 2,
      scored: 1,
      average: 120,
      correction_total: 0,
      provisional: true,
    },
    {
      id: 'a',
      name: 'Ants',
      organization: '',
      country: 'DE',
      visits: [
        {
          game: 'g1',
          round: 'rV',
          attempt: 1,
          session: 1,
          group: { id: 't2', name: 'Group 2' },
          conflict: [],
          status: 'completed',
          points: 150,
          sheet: {
            status: 'finalized',
            ruleset: 'rs1',
            values: { idea: 8, research: 7 },
            comment: 'Great booth',
            judge: 'J2',
          },
        },
      ],
      corrections: [
        {
          id: 'c1',
          round: 'rD',
          points: 5,
          reason: 'Best demo',
          created_by: 'Head',
          created: '2026-12-15 10:00:00.000Z',
        },
      ],
      planned: 1,
      scored: 1,
      average: 150,
      correction_total: 5,
      provisional: false,
    },
  ],
  ranking: {
    keys: [{ label: 'Total', field: 'points', order: 'desc' }],
    issues: [],
    entries: [
      {
        team: 'a',
        name: 'Ants',
        rank: 1,
        shared: false,
        provisional: false,
        values: [155],
        decidedBy: null,
        results: {},
      },
      {
        team: 'b',
        name: 'Bees',
        rank: 2,
        shared: false,
        provisional: false,
        values: [120],
        decidedBy: 0,
        results: {},
      },
    ],
  },
})

describe('DeliberationPanel (M13-11, M13-12)', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => document.body.replaceChildren())

  it('ranks the teams with visits side by side, average, corrections, total and certificate', () => {
    const wrapper = mount(DeliberationPanel, { props: { data: deliberation(), editable: true } })
    const rows = wrapper.findAll('[data-testid=deliberation-row]')
    expect(rows.map((r) => r.attributes('data-team'))).toEqual(['a', 'b'])
    expect(rows[0]!.get('[data-testid=total]').text()).toBe('155')
    expect(rows[0]!.get('[data-testid=certificate]').text()).toBe('Gold')
    expect(rows[1]!.find('[data-testid=provisional]').text()).toBe('1 visit open')
    expect(wrapper.get('[data-testid=deliberation-progress]').text()).toContain(
      '2 of 3 visits scored',
    )
  })

  it('opens a team to its grades, comments and corrections', async () => {
    const wrapper = mount(DeliberationPanel, { props: { data: deliberation(), editable: true } })
    await wrapper.findAll('[data-testid=deliberation-row]')[0]!.trigger('click')
    const details = wrapper.get('[data-testid=details-a]')
    expect(details.get('[data-testid=grades]').text()).toContain('Idea, Quality & Creativity')
    expect(details.get('[data-testid=grades]').text()).toContain('8/10')
    expect(details.get('[data-testid=visit-comment]').text()).toContain('Great booth')
    expect(details.get('[data-testid=correction]').text()).toContain('+5')
  })

  it('M13-T08: a correction needs a reason before it is added', async () => {
    mocked.addCorrection.mockResolvedValue({} as never)
    const wrapper = mount(DeliberationPanel, { props: { data: deliberation(), editable: true } })
    await wrapper.findAll('[data-testid=deliberation-row]')[1]!.trigger('click')
    const form = wrapper.get('[data-testid=correction-form]')
    await form.get('input').setValue('-10')
    const add = form.get('button[type=submit]')
    expect(add.attributes('disabled')).toBeDefined()
    await form.get('textarea').setValue('Coach worked on the robot')
    expect(add.attributes('disabled')).toBeUndefined()
    await form.trigger('submit')
    await flushPromises()
    expect(mocked.addCorrection).toHaveBeenCalledWith({
      category: 'cat1',
      round: 'rD',
      team: 'b',
      points: -10,
      reason: 'Coach worked on the robot',
    })
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('shows no correction form to readers', async () => {
    const wrapper = mount(DeliberationPanel, { props: { data: deliberation(), editable: false } })
    await wrapper.findAll('[data-testid=deliberation-row]')[0]!.trigger('click')
    expect(wrapper.find('[data-testid=correction-form]').exists()).toBe(false)
  })
})

describe('judged visit sheet (M13-04 – M13-06)', () => {
  const judge = { roles: [makeRole('judge', 'event1')] }
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    judgingMocked.saveDraft.mockImplementation(async (_id, input, savedAt) => ({
      sheet: makeSheet({ ...input, points: 0, client_saved_at: savedAt }),
      stale: false,
    }))
  })
  afterEach(() => document.body.replaceChildren())

  const allGrades = (g: number) =>
    Object.fromEntries(criteria(FI_2026_RUBRICS.elementary).map((c) => [c.id, g]))

  async function open(values: Record<string, number> = {}) {
    judgingMocked.getSheet.mockResolvedValue(
      makePayload({
        category: { id: 'cat1', name: 'FI Elementary', code: 'FIE', format: 'judged' },
        game: {
          id: 'game1',
          status: 'scheduled',
          attempt: 2,
          sequence: 4,
          points: 0,
          time_ms: 0,
          updated: '',
        },
        table: { id: 't1', name: 'Group 1' },
        ruleset: { id: 'rs1', version: 1, definition: FI_2026_RUBRICS.elementary },
        sheet: makeSheet({ ruleset: 'rs1', values }),
      }),
    )
    const view = await mountView(ScoreGameView, { props: { id: 'game1' }, session: judge })
    await flushPromises()
    return view.wrapper
  }

  it('speaks of sessions and visits, with the presentation timer instead of a stopwatch', async () => {
    const wrapper = await open()
    expect(wrapper.get('[data-testid=game-context]').text()).toContain('Session 4 · Visit 2')
    expect(wrapper.find('[data-testid=presentation-timer]').exists()).toBe(true)
    expect(wrapper.find('[data-testid=stopwatch]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=program-name]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid=grade]')).toHaveLength(11)
  })

  it('M13-16: nominates the team for the category’s special awards', async () => {
    judgingMocked.getSheet.mockResolvedValue(
      makePayload({
        category: {
          id: 'cat1',
          name: 'FI Elementary',
          code: 'FIE',
          format: 'judged',
          awards: [
            { key: 'team_spirit', name: 'Team Spirit Award' },
            { key: 'team_award', name: 'Team Award' },
          ],
        },
        ruleset: { id: 'rs1', version: 1, definition: FI_2026_RUBRICS.elementary },
        sheet: makeSheet({ ruleset: 'rs1', values: {} }),
      }),
    )
    const { wrapper } = await mountView(ScoreGameView, { props: { id: 'game1' }, session: judge })
    await flushPromises()
    const spirit = wrapper.get('[data-award=team_spirit]')
    expect(spirit.attributes('aria-pressed')).toBe('false')
    await spirit.trigger('click')
    expect(spirit.attributes('aria-pressed')).toBe('true')
    await vi.waitFor(() =>
      expect(judgingMocked.saveDraft).toHaveBeenCalledWith(
        'game1',
        expect.objectContaining({ nominations: ['team_spirit'] }),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      ),
    )
  })

  it('saves the comment and submits without the team signing', async () => {
    const wrapper = await open(allGrades(5))
    expect(wrapper.get('[data-testid=live-total]').text()).toBe('100')
    await wrapper.get('[data-testid=sheet-comment]').setValue('Clear pitch')
    await vi.waitFor(() =>
      expect(judgingMocked.saveDraft).toHaveBeenCalledWith(
        'game1',
        expect.objectContaining({ comment: 'Clear pitch' }),
        expect.anything(),
        expect.anything(),
        expect.anything(),
      ),
    )
    judgingMocked.submitSheet.mockResolvedValue({ sheet: makeSheet({ status: 'submitted' }) })
    await click(buttonByText('Submit score'))
    const dialog = document.querySelector('[role=dialog]') as HTMLElement
    expect(dialog.querySelector('[data-testid=slide-thumb]')).toBeNull()
    await click(buttonByText('Submit score', dialog))
    expect(judgingMocked.submitSheet).toHaveBeenCalledWith(
      'game1',
      expect.objectContaining({ comment: 'Clear pitch' }),
      undefined,
      expect.anything(),
    )
  })
})

describe('deliberation exports (M13-14)', () => {
  it('lists teams in ranking order with visits, total and certificate', async () => {
    const { deliberationTable, gradesTable } = await import('../export')
    const table = deliberationTable(deliberation())
    expect(table.columns.map((c) => c.header)).toEqual([
      'Rank',
      'Team',
      'School or organization',
      'Country',
      'Visit 1',
      'Visit 2',
      'Average',
      'Corrections',
      'Total',
      'Certificate',
    ])
    expect(table.rows[0]).toEqual([1, 'Ants', '', 'DE', 150, null, 150, 5, 155, 'Gold'])
    expect(table.rows[1]![9]).toBe('Bronze')
    const grades = gradesTable(deliberation())
    expect(grades.rows).toHaveLength(3)
    expect(grades.rows[2]).toEqual(
      expect.arrayContaining(['Ants', 'Group 2', 1, 8, 7, 150, 'Great booth']),
    )
  })
})

describe('special awards (M13-16)', () => {
  const withAwards = (): DeliberationPayload => ({
    ...deliberation(),
    awards: [
      {
        key: 'team_spirit',
        name: 'Team Spirit Award',
        nominations: [
          { team: 'a', count: 2 },
          { team: 'b', count: 1 },
        ],
        winner: { id: 'd1', team: 'a', decided_by: 'Head', updated: '' },
      },
      { key: 'team_award', name: 'Team Award', nominations: [], winner: null },
    ],
  })
  beforeEach(() => vi.resetAllMocks())

  it('makes stable unique keys for new awards', () => {
    expect(awardKey('Team Spirit Award', [])).toBe('team_spirit_award')
    expect(awardKey('Prix spécial', [])).toBe('prix_special')
    expect(awardKey('Team', ['team'])).toBe('team_2')
    expect(awardKey('!!!', [])).toBe('award')
    expect(
      awardsToSave([
        { key: 'team', name: ' Team Award ' },
        { key: '', name: 'Team' },
        { key: '', name: '   ' },
      ]),
    ).toEqual([
      { key: 'team', name: 'Team Award' },
      { key: 'team_2', name: 'Team' },
    ])
  })

  it('shows nominations and winners; head judges choose or change the winner', async () => {
    vi.mocked(api.decideAward).mockResolvedValue({})
    const wrapper = mount(AwardsPanel, { props: { data: withAwards(), editable: true } })
    const spirit = wrapper.get('[data-award=team_spirit]')
    expect(spirit.get('[data-testid=award-winner]').text()).toContain('Ants')
    const rows = spirit.findAll('[data-testid=nomination]')
    expect(rows.map((r) => r.text())).toEqual([
      expect.stringContaining('2 visits'),
      expect.stringContaining('1 visit'),
    ])
    // The current winner has no "choose" button; Bees has.
    expect(rows[0]!.find('button').exists()).toBe(false)
    await rows[1]!.get('button').trigger('click')
    await flushPromises()
    expect(api.decideAward).toHaveBeenCalledWith(
      'cat1',
      expect.objectContaining({ key: 'team_spirit' }),
      'b',
    )
    expect(wrapper.emitted('changed')).toHaveLength(1)

    // An award without nominations (the teams' vote): any team.
    const team = wrapper.get('[data-award=team_award]')
    expect(team.text()).toContain('No nominations yet.')
    await team.get('select').setValue('b')
    await team.get('form').trigger('submit')
    await flushPromises()
    expect(api.decideAward).toHaveBeenLastCalledWith(
      'cat1',
      expect.objectContaining({ key: 'team_award' }),
      'b',
    )
  })

  it('is read-only without the right to decide', () => {
    const wrapper = mount(AwardsPanel, { props: { data: withAwards(), editable: false } })
    expect(wrapper.findAll('button')).toHaveLength(0)
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('exports each award with its winner and nominations', async () => {
    const { awardsTable } = await import('../export')
    expect(awardsTable(withAwards()).rows).toEqual([
      ['Team Spirit Award', 'Ants', 'Ants (2), Bees (1)'],
      ['Team Award', '', ''],
    ])
  })
})
