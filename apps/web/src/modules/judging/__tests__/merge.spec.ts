// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { mergeInputs } from '../merge'
import type { SheetInput } from '../types'

const input = (values: Record<string, unknown>, extra: Partial<SheetInput> = {}): SheetInput => ({
  outcome: 'completed',
  values: values as SheetInput['values'],
  time_ms: 0,
  points: null,
  ...extra,
})

describe('mergeInputs (M15-01)', () => {
  it('keeps the changes of both devices', () => {
    const result = mergeInputs(
      input({ a: 1, b: 1 }),
      input({ a: 2, b: 1 }, { time_ms: 90_000 }),
      input({ a: 1, b: 3 }, { comment: 'Well done' }),
    )
    expect(result).toEqual({
      input: input({ a: 2, b: 3 }, { time_ms: 90_000, comment: 'Well done' }),
      clashes: false,
    })
  })

  it('combines matches ball by ball', () => {
    const { input: merged, clashes } = mergeInputs(
      input({ matches: [] }),
      input({ matches: [{ balls: { a: { orange: 1 } } }] }),
      input({ matches: [{ balls: { b: { orange: 2 } } }, { balls: { a: { purple: 1 } } }] }),
    )
    expect(clashes).toBe(false)
    expect(merged.values).toEqual({
      matches: [{ balls: { a: { orange: 1 }, b: { orange: 2 } } }, { balls: { a: { purple: 1 } } }],
    })
  })

  it('reports an entry both changed and keeps the stored one', () => {
    const result = mergeInputs(input({ a: 1 }), input({ a: 2 }), input({ a: 3 }))
    expect(result.clashes).toBe(true)
    expect(result.input.values).toEqual({ a: 3 })
  })
})
