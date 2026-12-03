import { describe, expect, it } from 'vitest'
import { makeAssignment } from '@/modules/judging/__tests__/fixtures'
import type { EventCheckProgress, RoundProgress } from '@/modules/judging/types'
import { nextGate, todayRounds } from '../today'

// E3-01 (docs/design-review/POLISH-ROADMAP.md, ANI-78): the state of a competition day.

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
