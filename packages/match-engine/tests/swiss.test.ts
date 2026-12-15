import { describe, expect, it } from 'vitest'
import { swissPairs, type Pairing } from '../src'

// M12-21: Swiss-system pairing (rule 6.3).
const teams = ['t1', 't2', 't3', 't4', 't5', 't6']

describe('Swiss pairing', () => {
  it('pairs neighbours in the standings, best first', () => {
    expect(swissPairs(teams)).toEqual({
      pairs: [
        { a: 't1', b: 't2' },
        { a: 't3', b: 't4' },
        { a: 't5', b: 't6' },
      ],
      bye: null,
      rematches: [],
    })
  })

  it('avoids rematches, backtracking when the greedy choice would force one', () => {
    // t5 and t6 met: t5 takes t6's place; and t3–t4 met, so t3 plays t5.
    const played: Pairing[] = [
      { a: 't1', b: 't2' },
      { a: 't4', b: 't3' },
      { a: 't5', b: 't6' },
    ]
    const r = swissPairs(teams, { played })
    expect(r.rematches).toEqual([])
    expect(r.pairs).toEqual([
      { a: 't1', b: 't3' },
      { a: 't2', b: 't5' },
      { a: 't4', b: 't6' },
    ])
  })

  it('gives the bye to the lowest-ranked team without one', () => {
    const odd = teams.slice(0, 5)
    expect(swissPairs(odd).bye).toBe('t5')
    const r = swissPairs(odd, { byes: ['t5', 't4'] })
    expect(r.bye).toBe('t3')
    expect(r.pairs.flatMap((p) => [p.a, p.b]).sort()).toEqual(['t1', 't2', 't4', 't5'])
    // Everyone had one: the lowest-ranked again.
    expect(swissPairs(odd, { byes: odd }).bye).toBe('t5')
  })

  it('lets teams meet again only when no other pairing exists', () => {
    const four = ['a', 'b', 'c', 'd']
    const all: Pairing[] = [
      { a: 'a', b: 'b' },
      { a: 'a', b: 'c' },
      { a: 'a', b: 'd' },
      { a: 'b', b: 'c' },
      { a: 'b', b: 'd' },
      { a: 'c', b: 'd' },
    ]
    const r = swissPairs(four, { played: all })
    expect(r.pairs).toHaveLength(2)
    expect(r.rematches).toHaveLength(2)
    // a met everyone except nobody: it still gets the best-ranked opponent.
    expect(r.pairs[0]).toEqual({ a: 'a', b: 'b' })
  })

  it('stays fast for large fields where rematches are unavoidable', () => {
    const many = Array.from({ length: 40 }, (_, i) => `t${String(i).padStart(2, '0')}`)
    // Everyone met everyone in the first half: no rematch-free pairing within that half.
    const played: Pairing[] = []
    for (let i = 0; i < 40; i++)
      for (let j = i + 1; j < 40; j++) played.push({ a: many[i]!, b: many[j]! })
    const started = Date.now()
    const r = swissPairs(many, { played })
    expect(Date.now() - started).toBeLessThan(2000)
    expect(r.pairs).toHaveLength(20)
    expect(new Set(r.pairs.flatMap((p) => [p.a, p.b])).size).toBe(40)
  })

  it('ignores duplicate teams', () => {
    expect(swissPairs(['a', 'b', 'a']).pairs).toEqual([{ a: 'a', b: 'b' }])
  })
})
