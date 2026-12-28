import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ClientResponseError } from 'pocketbase'
import { makeRole, mountView } from '@/test/utils'
import * as api from '../api'
import {
  categoryPages,
  filterTeams,
  gameSheetPages,
  roundKeyOptions,
  tablePages,
  teamSchedule,
  teamTables,
} from '../lib'
import type { PrintData } from '../types'
import PrintCenterView from '../views/PrintCenterView.vue'

vi.mock('../api')
// The page's frame loads the event for its header.
vi.mock('@/modules/events/api')
vi.mock('@/modules/live/api')
const mocked = vi.mocked(api)

const sat = { id: 'sat', date: '2026-06-13', label: 'Saturday' }
const sun = { id: 'sun', date: '2026-06-14', label: 'Sunday' }

const DATA: PrintData = {
  event: { id: 'event1', name: 'WRO Final', season: 2026, venue: 'Bern', status: 'published' },
  template: '',
  can_edit_template: false,
  days: [sat, sun],
  categories: [
    { id: 'rmj', name: 'RoboMission Junior', code: 'RMJ' },
    { id: 'rme', name: 'RoboMission Elementary', code: 'RME' },
  ],
  rounds: [
    {
      id: 'r1',
      category: 'rmj',
      key: 'R1',
      name: 'Round 1',
      position: 1,
      day: 'sat',
      phases: [
        { phase: 'maintenance', day: 'sat', starts_at: '09:00', duration_minutes: 30 },
        { phase: 'check', day: 'sat', starts_at: '09:30', duration_minutes: 10 },
        { phase: 'scoring', day: 'sat', starts_at: '10:00', duration_minutes: 60 },
      ],
    },
    {
      id: 'r2',
      category: 'rmj',
      key: 'R2',
      name: 'Round 2',
      position: 2,
      day: 'sun',
      phases: [{ phase: 'scoring', day: 'sun', starts_at: '13:00', duration_minutes: 60 }],
    },
    {
      id: 'e1',
      category: 'rme',
      key: 'R1',
      name: 'Round 1',
      position: 1,
      day: 'sat',
      phases: [{ phase: 'scoring', day: 'sat', starts_at: '11:00', duration_minutes: 60 }],
    },
  ],
  tables: [
    { id: 't1', name: 'Table 1', categories: ['rmj'], judges: [{ id: 'j1', name: 'Judy' }] },
    { id: 't2', name: 'Table 2', categories: ['rmj'], judges: [] },
    { id: 't3', name: 'Table 3', categories: ['rme'], judges: [{ id: 'j2', name: 'Jo' }] },
  ],
  teams: [
    {
      id: 'a',
      name: 'Alpha',
      organization: 'School A',
      country: 'CH',
      category: 'rmj',
      games: [
        { id: 'a1', round: 'r1', attempt: 1, table: 't1', sequence: 2 },
        { id: 'a2', round: 'r2', attempt: 1, table: 't2', sequence: 1 },
      ],
    },
    {
      id: 'b',
      name: 'Bravo',
      organization: '',
      country: 'CH',
      category: 'rmj',
      games: [{ id: 'b1', round: 'r1', attempt: 1, table: 't1', sequence: 1 }],
    },
    {
      id: 'c',
      name: 'Charlie',
      organization: 'Club C',
      country: 'CH',
      category: 'rme',
      games: [{ id: 'c1', round: 'e1', attempt: 1, table: 't3', sequence: 1 }],
    },
  ],
}

describe('print center builders', () => {
  it('filters teams by category and day', () => {
    expect(filterTeams(DATA, { category: 'rmj', day: '' }).map((t) => t.name)).toEqual([
      'Alpha',
      'Bravo',
    ])
    expect(filterTeams(DATA, { category: '', day: 'sun' }).map((t) => t.name)).toEqual(['Alpha'])
  })

  it('M10-T47: a team’s schedule has every phase and game with day, time and table', () => {
    const lines = teamSchedule(DATA, DATA.teams[0]!)
    expect(lines.map((l) => [l.round, l.what, l.day, l.time, l.table, l.sequence])).toEqual([
      ['R1 · Round 1', 'Practice Time', 'Saturday', '09:00–09:30', '', 0],
      ['R1 · Round 1', 'Robot check', 'Saturday', '09:30–09:40', '', 0],
      ['R1 · Round 1', 'Scoring Run', 'Saturday', 'from 10:00', 'Table 1', 2],
      ['R2 · Round 2', 'Scoring Run', 'Sunday', 'from 13:00', 'Table 2', 1],
    ])
    expect(teamTables(DATA, DATA.teams[0]!).map((t) => t.name)).toEqual(['Table 1', 'Table 2'])
  })

  it('single page: one page per category with every table of its round of that key', () => {
    expect(roundKeyOptions(DATA, { category: '', day: '' })).toEqual(['R1', 'R2'])
    const pages = categoryPages(DATA, 'R1', { category: '', day: '' })
    expect(
      pages.map((p) => [p.category.code, p.round.id, p.tables.map((tb) => tb.table.name)]),
    ).toEqual([
      ['RME', 'e1', ['Table 3']],
      ['RMJ', 'r1', ['Table 1']],
    ])
    expect(categoryPages(DATA, 'R2', { category: '', day: '' }).map((p) => p.round.id)).toEqual([
      'r2',
    ])
  })

  it('M12-08: a head-to-head game is on both teams’ schedules and once on the table page', () => {
    const game = { id: 'h1', round: 'r1', attempt: 1, table: 't1', sequence: 5 }
    const data: PrintData = {
      ...DATA,
      teams: DATA.teams.map((team, i) =>
        i === 0
          ? { ...team, games: [{ ...game, opponent: DATA.teams[1]!.id, second: false }] }
          : i === 1
            ? { ...team, games: [{ ...game, opponent: DATA.teams[0]!.id, second: true }] }
            : { ...team, games: [] },
      ),
    }
    const [a, b] = data.teams
    expect(teamSchedule(data, b!).find((l) => l.key === 'h1')!.what).toBe(`against ${a!.name}`)
    expect(tablePages(data, 'r1').map((p) => p.teams.map((t) => t.name))).toEqual([
      [`${a!.name} vs ${b!.name}`],
    ])
  })

  it('M10-T48: one table page per table of the round, teams in playing order', () => {
    const pages = tablePages(DATA, 'r1')
    expect(pages.map((p) => [p.table.name, p.teams.map((t) => t.name)])).toEqual([
      ['Table 1', ['Bravo', 'Alpha']],
    ])
  })
})

beforeEach(() => {
  vi.resetAllMocks()
  mocked.getPrintData.mockResolvedValue(DATA)
})
afterEach(() => document.body.replaceChildren())

const headJudge = { roles: [makeRole('head_judge', 'event1')] }
const mountPrint = (query = '') =>
  mountView(PrintCenterView, {
    props: { id: 'event1' },
    session: headJudge,
    path: `/events/event1/print${query}`,
  })
const pages = (w: Awaited<ReturnType<typeof mountPrint>>['wrapper']) =>
  w.findAll('[data-page]').map((p) => p.attributes('data-record'))

describe('PrintCenterView (M10-31)', () => {
  it('M10-T46: parking labels of one category, one page per team with name and category', async () => {
    const { wrapper } = await mountPrint('?kind=parking&category=rmj')
    expect(pages(wrapper)).toEqual(['a', 'b'])
    const label = wrapper.get('[data-record=a][data-page]')
    expect(label.text()).toContain('Alpha')
    // E4-02 (ANI-80): the category band names the code and the category.
    expect(label.get('[data-testid=category-band]').text()).toMatch(/RMJ\s*RoboMission Junior/)
    expect(label.text()).toContain('School A')
    expect(wrapper.get('[data-testid=print-button]').text()).toContain('Print 2 pages')
  })

  it('E4-02: a label links to its team in the live ranking while the event is public; it also folds', async () => {
    const { wrapper } = await mountPrint('?kind=parking&category=rmj')
    const qr = wrapper.get('[data-record=a][data-page] [data-testid=label-qr]')
    const url = new URL(qr.attributes('data-qr-value')!)
    expect(url.searchParams.get('category')).toBe('rmj')
    expect(url.searchParams.get('team')).toBe('a')
    const tent = await mountPrint('?kind=parking&category=rmj&style=tent')
    const card = tent.wrapper.get('[data-record=a][data-page]')
    expect(card.attributes('data-style')).toBe('tent')
    expect(card.findAll('[data-testid=parking-label]')).toHaveLength(2)
  })

  it('printing a selection gives one page per selected record', async () => {
    const { wrapper } = await mountPrint('?kind=parking')
    const box = wrapper.get('input[data-record=b]')
    ;(box.element as HTMLInputElement).checked = false
    await box.trigger('change')
    // By category code, then name.
    expect(pages(wrapper)).toEqual(['c', 'a'])
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    await wrapper.get('[data-testid=print-button]').trigger('click')
    expect(print).toHaveBeenCalled()
    print.mockRestore()
  })

  it('M10-T47: the workplace sheet names the table’s judges and lists the schedule', async () => {
    const { wrapper } = await mountPrint('?kind=workplace&category=rmj')
    const sheet = wrapper.get('[data-record=a][data-page]')
    expect(sheet.get('[data-table="Table 1"]').text()).toContain('Judy')
    expect(sheet.findAll('[data-testid=workplace-schedule] tbody tr')).toHaveLength(4)
  })

  it('M10-T48: table assignments in three variants', async () => {
    const { wrapper } = await mountPrint('?kind=tables&round=r1&variant=teams')
    const page = () => wrapper.get('[data-page=table]')
    expect(pages(wrapper)).toEqual(['t1'])
    expect(
      page()
        .findAll('[data-team]')
        .map((t) => t.attributes('data-team')),
    ).toEqual(['Bravo', 'Alpha'])
    expect(page().find('[data-testid=table-judges]').exists()).toBe(false)
    await wrapper.get('[data-testid=print-variant]').setValue('judges')
    await flushPromises()
    expect(page().find('[data-testid=table-teams]').exists()).toBe(false)
    expect(page().get('[data-testid=table-judges]').text()).toContain('Judy')
    await wrapper.get('[data-testid=print-variant]').setValue('both')
    await flushPromises()
    expect(page().find('[data-testid=table-teams]').exists()).toBe(true)
    expect(page().find('[data-testid=table-judges]').exists()).toBe(true)
  })

  it('M10-T46: a judge is denied', async () => {
    mocked.getPrintData.mockRejectedValue(
      new ClientResponseError({
        status: 403,
        response: {
          message: 'Forbidden',
          data: { _error: { code: 'print_not_allowed', message: 'x' } },
        },
      }),
    )
    const { wrapper } = await mountPrint()
    expect(wrapper.text()).toContain(
      'Only event managers and head judges can use the print center.',
    )
    expect(wrapper.find('[data-page]').exists()).toBe(false)
  })

  it('table assignment on a single page per category, as an orderly table', async () => {
    const { wrapper } = await mountPrint('?kind=tables&layout=single&key=R1&variant=both')
    expect(pages(wrapper)).toEqual(['e1', 'r1'])
    const rmj = wrapper.get('[data-page=category-tables][data-record=r1]')
    expect(rmj.text()).toContain('RoboMission Junior (RMJ)')
    const row = rmj.get('[data-table="Table 1"]')
    expect(row.get('[data-testid=row-judges]').text()).toBe('Judy')
    expect(row.findAll('[data-team]').map((t) => t.attributes('data-team'))).toEqual([
      'Bravo',
      'Alpha',
    ])
    expect(wrapper.get('[data-testid=print-button]').text()).toContain('Print 2 pages')
    await wrapper.get('[data-testid=print-variant]').setValue('judges')
    await flushPromises()
    expect(rmj.find('[data-testid=row-teams]').exists()).toBe(false)
    expect(rmj.find('[data-testid=row-judges]').exists()).toBe(true)
  })
})

describe('custom print template', () => {
  it('pages show the default template filled per team, in a sandboxed frame', async () => {
    const { wrapper } = await mountPrint('?kind=custom&category=rmj')
    expect(pages(wrapper)).toEqual(['a', 'b'])
    const frame = wrapper.get('iframe[data-record=a]')
    expect(frame.attributes('sandbox')).toBe('')
    const doc = frame.attributes('srcdoc')!
    expect(doc).toContain('Alpha')
    expect(doc).toContain('RoboMission Junior (RMJ)')
    expect(doc).toContain('Content-Security-Policy')
    expect(wrapper.get('[data-testid=print-template-status]').text()).toContain('default')
    // Head judges print but do not change the template.
    expect(wrapper.find('[data-testid=print-template-upload]').exists()).toBe(false)
    expect(wrapper.find('[data-testid=print-template-default]').exists()).toBe(true)
  })

  it('managers upload a template; the pages use it', async () => {
    mocked.getPrintData.mockResolvedValue({ ...DATA, can_edit_template: true })
    const html = '<p class="x">{{ team.name }} / {{team.tables}}</p>'
    mocked.savePrintTemplate.mockResolvedValue({ template: html })
    const { wrapper } = await mountPrint('?kind=custom&category=rmj')
    const input = wrapper.get('[data-testid=print-template-file]')
    const file = new File([html], 'tpl.html', { type: 'text/html' })
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change')
    await flushPromises()
    expect(mocked.savePrintTemplate).toHaveBeenCalledWith('event1', html)
    const doc = wrapper.get('iframe[data-record=a]').attributes('srcdoc')!
    expect(doc).toContain('<p class="x">Alpha / Table 1, Table 2</p>')
    expect(wrapper.find('[data-testid=print-template-remove]').exists()).toBe(true)
  })
})

describe('RoboSports game sheets (M12-17)', () => {
  const sports: PrintData = {
    ...DATA,
    categories: [
      {
        id: 'rmj',
        name: 'RoboSports',
        code: 'RS',
        format: 'head_to_head',
        head_to_head: {
          matches: 3,
          balls: [
            { id: 'orange', label: 'Orange', value: 1 },
            { id: 'purple', label: 'Purple', value: -2 },
          ],
        },
      },
      {
        id: 'rme',
        name: 'RoboMission Elementary',
        code: 'RME',
        format: 'runs',
        head_to_head: null,
      },
    ],
    teams: DATA.teams.map((team, i) => {
      const game = { round: 'r1', attempt: 1, table: 't1' }
      if (i === 0) {
        return {
          ...team,
          games: [
            { ...game, id: 'g2', sequence: 2, opponent: 'b', second: false },
            { ...game, id: 'g1', sequence: 1, opponent: 'b', second: true, table: 't2' },
          ],
        }
      }
      if (i === 1) {
        return {
          ...team,
          games: [
            { ...game, id: 'g2', sequence: 2, opponent: 'a', second: true },
            { ...game, id: 'g1', sequence: 1, opponent: 'a', second: false, table: 't2' },
          ],
        }
      }
      return team
    }),
  }

  it('builds one sheet per game, in playing order, with the category’s matches and balls', () => {
    const pages = gameSheetPages(sports, 'r1')
    expect(pages.map((p) => [p.game, p.teamA.name, p.teamB.name, p.table])).toEqual([
      ['g1', 'Bravo', 'Alpha', 'Table 2'],
      ['g2', 'Alpha', 'Bravo', 'Table 1'],
    ])
    expect(pages[0]!.matches).toBe(3)
    expect(gameSheetPages(sports, 'e1')).toEqual([])
  })

  it('prints the sheets with both teams’ signature lines; only offered with head to head', async () => {
    mocked.getPrintData.mockResolvedValue(sports)
    const { wrapper } = await mountPrint('?kind=gamesheets')
    expect(pages(wrapper)).toEqual(['g1', 'g2'])
    const sheet = wrapper.get('[data-page=gamesheet]')
    expect(sheet.text()).toContain('Bravo vs Alpha')
    expect(sheet.findAll('[data-testid=game-sheet-matches] tbody tr')).toHaveLength(3)
    expect(sheet.get('[data-testid=game-sheet-matches] thead').text()).toContain('Purple (-2)')
    const signatures = sheet.get('[data-testid=game-sheet-signatures]').text()
    expect(signatures).toContain('A · Bravo')
    expect(signatures).toContain('B · Alpha')
    expect(signatures).toContain('Judge')

    document.body.replaceChildren()
    mocked.getPrintData.mockResolvedValue(DATA)
    const runs = await mountPrint()
    expect(runs.wrapper.find('[data-kind=gamesheets]').exists()).toBe(false)
  })
})

describe('certificates (M13-14)', () => {
  const judged: PrintData = {
    ...DATA,
    categories: [
      {
        id: 'rmj',
        name: 'Future Innovators Junior',
        code: 'FIJ',
        format: 'judged',
        certificates: {
          thresholds: { gold: 25, silver: 50 },
          teams: [
            { team: 'b', rank: 1, certificate: 'gold' },
            { team: 'a', rank: 2, certificate: 'silver' },
          ],
        },
      },
      {
        id: 'rme',
        name: 'RoboMission Elementary',
        code: 'RME',
        format: 'runs',
        certificates: null,
      },
    ],
  }

  it('prints one certificate per ranked team, by rank', async () => {
    mocked.getPrintData.mockResolvedValue(judged)
    const { wrapper } = await mountPrint('?kind=certificates')
    expect(pages(wrapper)).toEqual(['b', 'a'])
    const first = wrapper.get('[data-page=certificate]')
    expect(first.get('[data-certificate]').attributes('data-certificate')).toBe('gold')
    expect(first.text()).toContain('Gold certificate')
    expect(first.text()).toContain('Bravo')
  })

  it('says so before the ranking is published; not offered without a judged category', async () => {
    mocked.getPrintData.mockResolvedValue({
      ...judged,
      categories: judged.categories.map((c) => ({ ...c, certificates: null })),
    })
    const { wrapper } = await mountPrint('?kind=certificates')
    expect(pages(wrapper)).toEqual([])
    expect(wrapper.text()).toContain('Certificates are printed once')

    document.body.replaceChildren()
    mocked.getPrintData.mockResolvedValue(DATA)
    const runs = await mountPrint()
    expect(runs.wrapper.find('[data-kind=certificates]').exists()).toBe(false)
  })
})
