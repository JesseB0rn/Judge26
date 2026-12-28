// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { makeCategory, makeGame, makeRound, makeTable } from '@/test/utils'
import { buildTree, filterTree, judgeChoices, judgesOf } from '../matchTree'

const category = makeCategory({ code: 'RS' })
const rounds = [makeRound('R2', 2), makeRound('R1', 1)]
const tables = [
  makeTable({ id: 'b', name: 'B', position: 2 }),
  makeTable({ id: 'a', name: 'A', position: 1, judges: ['ann'] }),
]
const byId = new Map(tables.map((x) => [x.id, x]))
const game = (id: string, table: string, sequence: number, judges: string[] = []) =>
  makeGame({ id, round: rounds[1]!.id, table, sequence, judges, status: 'scheduled' })
const games = [
  game('b1', 'b', 1, ['ben']),
  game('x', '', 0),
  game('a2', 'a', 2),
  game('a1', 'a', 1),
]

describe('match tree (M14)', () => {
  it('orders rounds, tables and games; games without a table come last', () => {
    const [c] = buildTree([category], rounds, tables, games)
    expect(c!.rounds.map((r) => r.round.key)).toEqual(['R1', 'R2'])
    expect(c!.rounds[0]!.tables.map((x) => [x.id, x.games.map((g) => g.id)])).toEqual([
      ['a', ['a1', 'a2']],
      ['b', ['b1']],
      ['', ['x']],
    ])
    expect(c!.rounds[1]!.games).toEqual([])
  })

  it('filters games and drops empty branches', () => {
    const tree = filterTree(buildTree([category], rounds, tables, games), (g) => g.id === 'x')
    expect(tree[0]!.rounds.map((r) => r.tables.map((x) => x.id))).toEqual([['']])
    expect(filterTree(tree, () => false)).toEqual([])
  })

  it('separates judges of the table from those of the game, each named once', () => {
    expect(judgesOf(game('g', 'a', 1, ['ann', 'ben']), byId)).toEqual({
      table: ['ann'],
      own: ['ben'],
    })
  })

  it('tells who judges all or some games, through a table, and who is busy then', () => {
    const people = ['ann', 'ben', 'cleo'].map((id) => ({ id, name: id }))
    const pick = (ids: string[]) =>
      judgeChoices(
        people,
        games.filter((g) => ids.includes(g.id)),
        games,
        byId,
      ).map((c) => [c.id, c.state, c.viaTable, c.load, c.busy])
    expect(pick(['a1'])).toEqual([
      ['ann', 'all', true, 2, false],
      ['ben', 'none', false, 1, true],
      ['cleo', 'none', false, 0, false],
    ])
    expect(pick(['a1', 'b1'])).toEqual([
      ['ann', 'some', false, 2, true],
      ['ben', 'some', false, 1, true],
      ['cleo', 'none', false, 0, false],
    ])
  })
})
