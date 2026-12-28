// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { makeAssignment } from '@/modules/judging/__tests__/fixtures'
import type { EventCheckProgress, RoundProgress } from '@/modules/judging/types'
import { floorTables, nextGate, roundDrift, todayRounds } from '../today'

// E3-01 (docs/design-review/polish-review.md, ANI-78): the state of a competition day.

const sat = { id: 'sat', date: '2026-06-13 00:00:00.000Z', label: 'Saturday' }
const sun = { id: 'sun', date: '2026-06-14 00:00:00.000Z', label: 'Sunday' }
const r = (id: string, startsAt: string, position = 1) => ({
  id,
  key: id,
  name: `Round ${id}`,
  position,
  starts_at: startsAt,
})
const final = {
  status: 'finalized' as const,
  outcome: 'completed' as const,
  points: 1,
  time_ms: 0,
  updated: '',
}
const submitted = { ...final, status: 'submitted' as const }

describe('todayRounds', () => {
  it('orders the day by start time; the first round not final is on now', () => {
    const games = [
      makeAssignment({ id: 'a', round: r('2', '10:30'), day: sat }),
      makeAssignment({ id: 'b', round: r('1', '09:00'), day: sat, sheet: final }),
      makeAssignment({ id: 'c', round: r('1', '09:00'), day: sat, sheet: final }),
      makeAssignment({ id: 'd', round: r('2', '10:30'), day: sat, sheet: submitted }),
      makeAssignment({ id: 'e', round: r('3', '13:00'), day: sat }),
      makeAssignment({ id: 'f', round: r('4', '09:00'), day: sun }),
    ]
    expect(
      todayRounds(games, '2026-06-13').map((x) => [x.id, x.state, x.done, x.total, x.waiting]),
    ).toEqual([
      ['1', 'done', 2, 2, 0],
      ['2', 'now', 0, 2, 1],
      ['3', 'later', 0, 1, 0],
    ])
  })

  it('puts rounds without a start time last', () => {
    const games = [
      makeAssignment({ id: 'a', round: r('x', ''), day: sat }),
      makeAssignment({ id: 'b', round: r('y', '11:00'), day: sat }),
    ]
    expect(todayRounds(games, '2026-06-13').map((x) => x.id)).toEqual(['y', 'x'])
  })
})

describe('nextGate', () => {
  const round = (id: string, over: Partial<RoundProgress> = {}): RoundProgress =>
    ({
      id,
      key: id,
      name: `Round ${id}`,
      position: Number(id),
      check_mode: 'synchronous',
      released_at: '',
      released_by: null,
      release_reason: '',
      category: { id: 'c', name: 'RM-J', code: 'RM-J' },
      day: sat,
      checks_recorded: false,
      parts_check: null,
      file: null,
      tables: [
        { id: 't1', name: 'A', checked: 2, total: 2, ready: { at: 'x', by: null } },
        { id: 't2', name: 'B', checked: 0, total: 2, ready: null },
      ],
      ...over,
    }) as RoundProgress
  const checks = (over: Partial<EventCheckProgress>): EventCheckProgress => ({
    event: { id: 'e', name: 'E', status: 'running' },
    can_manage: true,
    parts_checks: [],
    rounds: [],
    ...over,
  })

  it('names the next round waiting for the release, in playing order, with its ready tables', () => {
    const gate = nextGate(
      checks({ rounds: [round('1', { released_at: 'x' }), round('3'), round('2')] }),
      'sat',
      ['1', '2', '3'],
    )
    expect(gate).toMatchObject({ kind: 'release', round: { id: '2' }, ready: 1, tables: 2 })
  })

  it('puts an open parts check first, and ignores other days and other modes', () => {
    const parts = {
      id: 'p',
      title: 'Parts check',
      place: '',
      day: sat,
      starts_at: '08:30',
      duration_minutes: 30,
      categories: [],
      blocks_first_round: true,
      completed_at: '',
      completed_by: null,
      completion_note: '',
      tables: [
        { id: 't1', name: 'A', confirmed_at: 'x', confirmed_by: null },
        { id: 't2', name: 'B', confirmed_at: '', confirmed_by: null },
      ],
    }
    expect(nextGate(checks({ parts_checks: [parts], rounds: [round('1')] }), 'sat')).toMatchObject({
      kind: 'parts',
      confirmed: 1,
      tables: 2,
    })
    expect(
      nextGate(
        checks({ rounds: [round('1', { day: sun }), round('2', { check_mode: 'asynchronous' })] }),
        'sat',
      ),
    ).toBeUndefined()
  })
})

describe('schedule drift (E4-04)', () => {
  // A 60-minute round of 6 games from 10:00.
  const round = { startsAt: '10:00', minutes: 60, total: 6 }
  const at = (hh: number, mm = 0) => hh * 60 + mm

  it('needs a plan, a start in the past and a pace', () => {
    expect(roundDrift({ ...round, played: 0 }, at(9, 59))).toBeUndefined()
    expect(roundDrift({ ...round, startsAt: '', played: 1 }, at(10, 30))).toBeUndefined()
    expect(roundDrift({ ...round, played: 0 }, at(10, 20))).toBeUndefined()
    expect(roundDrift({ ...round, played: 6 }, at(10, 30))).toBeUndefined()
  })

  it('projects the end at the pace so far', () => {
    // 3 of 6 after 30 minutes: on time.
    expect(roundDrift({ ...round, played: 3 }, at(10, 30))).toEqual({ kind: 'on-time' })
    // 2 of 6 after 40 minutes: ends at 12:00, an hour late.
    expect(roundDrift({ ...round, played: 2 }, at(10, 40))).toEqual({
      kind: 'behind',
      minutes: 60,
      end: at(12),
    })
    // 4 of 6 after 20 minutes: ends at 10:30.
    expect(roundDrift({ ...round, played: 4 }, at(10, 20))).toMatchObject({
      kind: 'ahead',
      minutes: 30,
    })
    // Overdue with nothing run: behind by at least the round's length.
    expect(roundDrift({ ...round, played: 0 }, at(11, 10))).toMatchObject({ kind: 'behind' })
  })
})

describe('floor map (E4-04)', () => {
  const tA = { id: 'tA', name: 'Table A' }
  const tB = { id: 'tB', name: 'Table B' }
  const draft = { ...final, status: 'draft' as const }
  const g = (id: string, table: typeof tA, sequence: number, sheet: unknown = null) =>
    makeAssignment({
      id,
      round: r('1', '09:00'),
      day: sat,
      table,
      sequence,
      team: { id, name: `Team ${id}` },
      sheet: sheet as never,
    })

  it('shows each table’s state, its team and whether it falls behind', () => {
    const games = [
      g('a1', tA, 1, final),
      g('a2', tA, 2, final),
      g('a3', tA, 3, draft),
      g('a4', tA, 4),
      g('b1', tB, 1),
      g('b2', tB, 2),
      g('b3', tB, 3),
      g('b4', tB, 4),
    ]
    expect(
      floorTables(games, '2026-06-13').map((t) => [t.name, t.state, t.team, t.played, t.behind]),
    ).toEqual([
      ['Table A', 'scoring', 'Team a3', 2, false],
      ['Table B', 'ready', 'Team b1', 0, true],
    ])
  })
})
