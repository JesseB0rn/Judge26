// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { makeGame, makeTable } from '@/test/utils'
import {
  cardSelector,
  gameLabel,
  groupIssues,
  groupUnplaced,
  isPlaced,
  issuesByCard,
  reasonLabel,
} from '../lib'

describe('scheduling lib', () => {
  it('labels known unplaced reasons and passes unknown ones through', () => {
    expect(reasonLabel('no_compatible_table')).toMatch(/category/)
    expect(reasonLabel('something_new')).toBe('something_new')
  })

  it('groups teams without a place by category and reason (M14)', () => {
    const reasons = ['no_compatible_table']
    expect(
      groupUnplaced(
        [
          { gameId: 'a1', label: 'Alpha', category: 'RMJ', reasons },
          { gameId: 'a2', label: 'Alpha', category: 'RMJ', reasons },
          { gameId: 'b1', label: 'Bravo', category: 'RMJ', reasons },
          { gameId: 'c1', label: 'Charlie', category: 'RME', reasons },
        ],
        {},
      ).map((g) => [g.category, g.teams]),
    ).toEqual([
      ['RMJ', ['Alpha', 'Bravo']],
      ['RME', ['Charlie']],
    ])
  })

  it('names both teams of a head-to-head game (M14)', () => {
    const expand = { team: { name: 'Aces' } as never, opponent: { name: 'Volley' } as never }
    expect(gameLabel(makeGame({ opponent: 'o', expand }))).toBe('Aces vs Volley')
  })

  it('knows whether a game has a placement', () => {
    expect(isPlaced(makeGame({ table: 't1', sequence: 1 }))).toBe(true)
    expect(isPlaced(makeGame({ table: 't1' }))).toBe(false)
    expect(isPlaced(makeGame())).toBe(false)
  })

  it('labels a game by team and round when expanded', () => {
    expect(gameLabel(makeGame())).toBe('Unknown team')
    expect(
      gameLabel(
        makeGame({
          expand: { team: { name: 'Alpha' } as never, round: { name: 'Round 1' } as never },
        }),
      ),
    ).toBe('Alpha (Round 1)')
  })

  it('makeTable builds a table record with defaults', () => {
    expect(makeTable({ name: 'T9' })).toMatchObject({ name: 'T9', active: true, categories: [] })
  })
})

describe('groupIssues (D4-04)', () => {
  it('lists each cause once, with every game it affects, in first-seen order', () => {
    const issue = (gameId: string, code: string) => ({
      code,
      field: 'table',
      gameId,
      message: code,
    })
    const groups = groupIssues([
      issue('g1', 'no_table'),
      issue('g2', 'no_judge'),
      issue('g3', 'no_table'),
    ])
    expect(groups.map((g) => [g.message, g.issues.map((i) => i.gameId)])).toEqual([
      ['no_table', ['g1', 'g3']],
      ['no_judge', ['g2']],
    ])
  })
})

describe('conflicts on board cards (E3-04)', () => {
  const games = [
    { id: 'g1', team: 'alpha', table: '' },
    { id: 'g2', team: 'alpha', table: '' },
    { id: 'g3', team: 'bravo', table: 'tA' },
  ]
  const issues = [
    { code: 'missing_table', message: 'm', gameId: 'g1' },
    { code: 'missing_table', message: 'm', gameId: 'g2' },
    { code: 'missing_table_judge', message: 'j', gameId: 'g3' },
  ]

  it('puts a team without a table on its card, other conflicts on the table, each reason once', () => {
    expect(issuesByCard(issues, games)).toEqual({
      teams: { alpha: ['Assign this team to a table.'] },
      tables: { tA: ['A game has no judge yet. Assign one to it or to its table.'] },
    })
  })

  it('M13-08: marks a conflict of interest on the team’s card with the judges’ names', () => {
    const conflict = {
      code: 'conflict_of_interest',
      message: 'server text',
      gameId: 'g3',
      judges: ['Ada', 'Ben'],
    }
    expect(issuesByCard([conflict], games)).toEqual({
      teams: {
        bravo: [
          'A judge of this judging group shares the team’s organization or country: Ada, Ben.',
        ],
      },
      tables: {},
    })
  })

  it('names the card to scroll to', () => {
    expect(cardSelector(issues[0]!, games)).toBe('[data-team-id="alpha"]')
    expect(cardSelector(issues[2]!, games)).toBe('section[data-table="tA"]')
    expect(cardSelector({ code: 'x', gameId: 'nope' }, games)).toBeUndefined()
  })
})
