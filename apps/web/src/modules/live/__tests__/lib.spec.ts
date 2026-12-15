import { describe, expect, it } from 'vitest'
import {
  newlyOfficial,
  podiumOf,
  currentDay,
  filterGames,
  isProvisional,
  localDate,
  pageCount,
  pageOf,
  parseRotate,
  parseTvView,
  pickRanking,
  progressOf,
  publishedCategories,
  scheduleGroups,
  tableQueues,
  tvBaseFontPx,
  tvRowsPerPage,
  tvRankingFontPx,
  tvSlides,
} from '../lib'
import {
  makePublicEvent,
  makePublicRanking,
  makeRankingResult,
  official,
  SAT,
  SUN,
} from './fixtures'

const ids = (games: { id: string }[]) => games.map((g) => g.id)

describe('live lib', () => {
  it('M6-06 / M6-07: filters games by category and by the day of their round', () => {
    const event = makePublicEvent()
    expect(ids(filterGames(event, { category: 'rme' }))).toEqual(['e1g'])
    expect(ids(filterGames(event, { day: 'sun' }))).toEqual(['a2'])
    expect(ids(filterGames(event, { category: 'rmj', day: 'sat' }))).toEqual([
      'a1',
      'b1',
      'c1',
      'd1',
    ])
    expect(filterGames(event, {})).toHaveLength(6)
  })

  it('M6-08: counts done, in-review and remaining games', () => {
    const event = makePublicEvent()
    expect(progressOf(filterGames(event, { day: 'sat' }))).toEqual({
      total: 5,
      done: 1,
      inReview: 1,
      remaining: 3,
      percent: 20,
    })
    expect(progressOf([])).toMatchObject({ total: 0, percent: 0 })
    expect(progressOf([{ state: 'done' }, { state: 'done' }, { state: 'upcoming' }]).percent).toBe(
      66,
    )
  })

  it('M6-09: starts on today, else on the first day with open games, else on the last day', () => {
    const event = makePublicEvent()
    expect(currentDay(event, SUN.date)).toBe('sun')
    expect(currentDay(event, '2026-06-01')).toBe('sat')
    const finishedSaturday = makePublicEvent({
      games: makePublicEvent().games.map((g) => (g.round === 'r2' ? g : { ...g, state: 'done' })),
    })
    expect(currentDay(finishedSaturday, '2026-06-20')).toBe('sun')
    const allDone = makePublicEvent({
      games: makePublicEvent().games.map((g) => ({ ...g, state: 'done' as const })),
    })
    expect(currentDay(allDone, '2026-06-20')).toBe('sun')
    expect(currentDay(makePublicEvent({ days: [] }), SAT.date)).toBe('')
  })

  it('formats local calendar dates', () => {
    expect(localDate(new Date(2026, 5, 3, 23, 59))).toBe('2026-06-03')
  })

  it('M6-04: groups the schedule by round in playing order', () => {
    const groups = scheduleGroups(makePublicEvent(), {})
    expect(groups.map((g) => [g.round.id, g.day?.id, ids(g.games)])).toEqual([
      ['e1', 'sat', ['e1g']],
      ['r1', 'sat', ['a1', 'b1', 'c1', 'd1']],
      ['r2', 'sun', ['a2']],
    ])
    expect(groups[1]!.progress).toMatchObject({ total: 4, done: 1, inReview: 1 })
    expect(groups[1]!.category?.name).toBe('RoboMission Junior')
  })

  it('M6-04: shows now/next per table; games in review have left the table', () => {
    const [a, b] = tableQueues(makePublicEvent(), { day: 'sat' })
    expect(a!.table.name).toBe('Table A')
    expect(a!.current?.id).toBe('c1')
    expect(ids(a!.next)).toEqual(['d1'])
    expect(a!.remaining).toBe(2)
    expect(b!.current?.id).toBe('e1g')
    const sunday = tableQueues(makePublicEvent(), { day: 'sun' })
    expect(sunday[0]!.current?.id).toBe('a2')
    expect(sunday[1]!.current).toBeNull()
  })

  it('M6-03: only categories with a published ranking are shown publicly', () => {
    const { categories } = makePublicEvent()
    expect(publishedCategories(categories).map((c) => c.id)).toEqual(['rmj'])
  })

  it('M6-02 / M6-10: prefers the official ranking; live results are provisional while games are open', () => {
    const liveOnly = makePublicRanking()
    expect(pickRanking(liveOnly)?.source).toBe('live')
    expect(isProvisional(liveOnly, 'live')).toBe(true)
    const both = makePublicRanking({ official: official(['Bravo', 'Alpha']) })
    expect(pickRanking(both)?.source).toBe('official')
    expect(pickRanking(both, 'live')?.source).toBe('live')
    expect(isProvisional(both, 'official')).toBe(false)
    expect(pickRanking(makePublicRanking({ live: null }))).toBeNull()
    expect(pickRanking(undefined)).toBeNull()
    const complete = makePublicRanking({ progress: { total: 2, done: 2, in_review: 0 } })
    expect(isProvisional(complete, 'live')).toBe(false)
  })

  it('M6-05: builds the TV rotation with one slide per ranking page', () => {
    const rankings = [
      { category: 'rmj', rows: 25 },
      { category: 'rme', rows: 3 },
    ]
    const slides = tvSlides({ view: 'auto', rankings, rowsPerPage: 10, hasTables: true })
    expect(slides).toEqual([
      { kind: 'ranking', category: 'rmj', page: 0, pages: 3 },
      { kind: 'ranking', category: 'rmj', page: 1, pages: 3 },
      { kind: 'ranking', category: 'rmj', page: 2, pages: 3 },
      { kind: 'ranking', category: 'rme', page: 0, pages: 1 },
      { kind: 'tables' },
      { kind: 'progress' },
    ])
    expect(tvSlides({ view: 'tables', rankings, rowsPerPage: 10, hasTables: true })).toEqual([
      { kind: 'tables' },
    ])
    expect(tvSlides({ view: 'auto', rankings: [], rowsPerPage: 10, hasTables: false })).toEqual([
      { kind: 'progress' },
    ])

    // The day's timetable (M4-14-26) comes after the tables when it has anything placed.
    expect(
      tvSlides({
        view: 'auto',
        rankings: [],
        rowsPerPage: 10,
        hasTables: true,
        hasTimetable: true,
      }),
    ).toEqual([{ kind: 'tables' }, { kind: 'timetable' }, { kind: 'progress' }])
    expect(
      tvSlides({
        view: 'timetable',
        rankings,
        rowsPerPage: 10,
        hasTables: true,
        hasTimetable: true,
      }),
    ).toEqual([{ kind: 'timetable' }])
  })

  it('paginates and parses TV options', () => {
    expect(pageCount(0, 10)).toBe(1)
    expect(pageCount(21, 10)).toBe(3)
    expect(pageOf([1, 2, 3, 4, 5], 1, 2)).toEqual([3, 4])
    expect(parseTvView('tables')).toBe('tables')
    expect(parseTvView('timetable')).toBe('timetable')
    expect(parseTvView('admin')).toBe('auto')
    expect(parseRotate('30')).toBe(30)
    expect(parseRotate('1')).toBe(5)
    expect(parseRotate('x')).toBe(15)
    expect(parseRotate('9999')).toBe(300)
  })
})

describe('TV sizing (D1-06)', () => {
  it('scales the base font with the screen height, 24–48 px', () => {
    expect(tvBaseFontPx(600)).toBe(24)
    expect(tvBaseFontPx(1080)).toBeCloseTo(34.56)
    expect(tvBaseFontPx(2160)).toBe(48)
  })

  it('keeps the smallest TV text (0.75 em) at 18 px or more', () => {
    for (const height of [600, 720, 800, 1080, 2160]) {
      expect(tvBaseFontPx(height) * 0.75).toBeGreaterThanOrEqual(18)
    }
  })

  it('fits as many rows as the screen holds at that size, at least 3', () => {
    // Measured in the browser: a row is 2.2 em + 6 px, and these counts leave room above the
    // footer at 1280 × 720, 1280 × 800, 1920 × 1080 and 3840 × 2160.
    expect(tvRowsPerPage(720)).toBe(7)
    expect(tvRowsPerPage(800)).toBe(8)
    expect(tvRowsPerPage(1080)).toBe(9)
    expect(tvRowsPerPage(2160)).toBe(15)
    expect(tvRowsPerPage(300)).toBe(3)
  })

  // E2-02 (polish-review.md, ANI-72): a short page fills the screen.
  it('grows the type of a short ranking page, up to 1.5 × the base', () => {
    for (const height of [720, 800, 1080, 2160]) {
      const base = tvBaseFontPx(height)
      expect(tvRankingFontPx(height, 3)).toBeCloseTo(base * 1.5)
      expect(tvRankingFontPx(height, tvRowsPerPage(height))).toBeLessThan(base * 1.2)
      expect(tvRankingFontPx(height, 40)).toBe(base)
    }
  })

  it('never grows a page past the screen height (same row model as tvRowsPerPage)', () => {
    for (const height of [720, 800, 1080, 2160])
      for (let rows = 1; rows <= tvRowsPerPage(height); rows++) {
        const font = tvRankingFontPx(height, rows)
        expect(height * 0.1 + 150 + font * 1.2 + rows * (font * 2.2 + 6)).toBeLessThanOrEqual(
          height + 1e-6,
        )
      }
  })
})

describe('podium (E2-04)', () => {
  it('takes places 1 to 3 and keeps every team of a shared place', () => {
    const entries = makeRankingResult(['A', 'B', 'C', 'D']).entries
    entries[2] = { ...entries[2]!, rank: 2, shared: true }
    entries[3] = { ...entries[3]!, rank: 4 }
    expect(podiumOf(entries).map((s) => [s.rank, s.entries.map((e) => e.name)])).toEqual([
      [1, ['A']],
      [2, ['B', 'C']],
    ])
  })

  it('names a category when a new official ranking is published, not on the first load', () => {
    const seen = new Map<string, string | null>()
    expect(newlyOfficial(seen, { rmj: makePublicRanking() })).toEqual([])
    const published = makePublicRanking({ official: official(['A']) })
    expect(newlyOfficial(seen, { rmj: published })).toEqual(['rmj'])
    expect(newlyOfficial(seen, { rmj: published })).toEqual([])
    // A screen that opens after the publication shows the ranking, without the reveal.
    expect(newlyOfficial(new Map(), { rmj: published })).toEqual([])
  })
})

describe('live match score (M12-15)', () => {
  it('shows the wins and every complete match of a head-to-head game in play', async () => {
    const { liveScore } = await import('../lib')
    expect(liveScore({ live: null })).toBeNull()
    expect(
      liveScore({
        live: {
          matches: [
            { score: { a: 0, b: 4 }, winner: 'a' },
            { score: { a: 2, b: 2 }, winner: null },
            null,
          ],
          wins: { a: 1, b: 0 },
        },
      }),
    ).toEqual({
      wins: '1 : 0',
      matches: [
        { n: 1, text: '0 : 4', winner: 'a' },
        { n: 2, text: '2 : 2', winner: null },
      ],
    })
  })

  it('appears on the field’s card of the public schedule', async () => {
    const { mount } = await import('@vue/test-utils')
    const { default: ScheduleBoard } = await import('../components/ScheduleBoard.vue')
    const { makePublicEvent, game } = await import('./fixtures')
    const event = makePublicEvent({
      games: [
        game({
          id: 'h1',
          table: 'tA',
          state: 'scoring',
          team: { id: 'a', name: 'Alpha', organization: '', country: '' },
          opponent: { id: 'b', name: 'Bravo', organization: '', country: '' },
          live: {
            matches: [{ score: { a: 0, b: 4 }, winner: 'a' }, null, null],
            wins: { a: 1, b: 0 },
          },
        }),
      ],
    })
    const wrapper = mount(ScheduleBoard, { props: { event, filters: { category: '', day: '' } } })
    const score = wrapper.get('[data-testid=table-live-score]').text()
    expect(score).toContain('1 : 0')
    expect(score).toContain('Match 1 0 : 4')
  })
})
