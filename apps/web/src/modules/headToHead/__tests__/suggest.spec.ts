// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RoundPairing, RoundRecord } from '@/shared/types/records'
import { makeRound } from '@/test/utils'
import { suggestPairing } from '../suggest'

const round = (key: string, position: number, pairing?: Partial<RoundPairing>): RoundRecord => ({
  ...makeRound(key, position),
  pairing: pairing ? (pairing as RoundPairing) : null,
})

describe('suggestPairing (M15-06, M15-07)', () => {
  const rr = round('RR', 1, { kind: 'round_robin' })

  it('starts with a round robin', () => {
    expect(suggestPairing(round('RR', 1), [round('RR', 1), round('SF', 2)], 6).kind).toBe(
      'round_robin',
    )
  })

  it('suggests a semi-final of four when the final still follows', () => {
    const rounds = [rr, round('SF', 2), round('F', 3)]
    expect(suggestPairing(rounds[1]!, rounds, 6)).toEqual({ kind: 'knockout', size: 4, from: '' })
  })

  it('suggests no more places than there are teams', () => {
    const rounds = [rr, round('QF', 2), round('SF', 3), round('F', 4)]
    expect(suggestPairing(rounds[1]!, rounds, 6).size).toBe(4)
  })

  it('plays the final between the winners of the semi-final', () => {
    const semi = round('SF', 2, { kind: 'knockout', size: 4 })
    const rounds = [rr, semi, round('F', 3)]
    expect(suggestPairing(rounds[2]!, rounds, 6)).toMatchObject({ kind: 'knockout', from: semi.id })
  })

  it('goes on with Swiss rounds until a knock-out round follows', () => {
    const rounds = [round('R1', 1, { kind: 'swiss' }), round('R2', 2), round('F', 3)]
    expect(suggestPairing(rounds[1]!, rounds, 6).kind).toBe('swiss')
    expect(suggestPairing(rounds[2]!, rounds, 6)).toEqual({ kind: 'knockout', size: 2, from: '' })
  })

  it('keeps what a round was generated with', () => {
    const stored = round('SF', 2, { kind: 'knockout', size: 8 })
    expect(suggestPairing(stored, [rr, stored], 16)).toMatchObject({ kind: 'knockout', size: 8 })
  })
})
