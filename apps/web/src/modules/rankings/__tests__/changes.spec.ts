import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import {
  CHANGE_HOLD_MS,
  diffRanking,
  resetRankChanges,
  useRankChanges,
  type RankedEntry,
} from '../changes'

// E2-03 (docs/design-review/POLISH-ROADMAP.md, ANI-72 / ANI-85): what changed since the viewer
// last looked.

const e = (team: string, rank: number | null, best: number): RankedEntry => ({
  team,
  rank,
  values: [best, 0],
})
const seenOf = (entries: RankedEntry[]) =>
  new Map(entries.map((x) => [x.team, { rank: x.rank, first: JSON.stringify(x.values[0]) }]))

describe('diffRanking', () => {
  it('reports moves up and down and new scores, and leaves unchanged and new teams out', () => {
    const before = seenOf([e('a', 1, 110), e('b', 2, 100), e('c', 3, 60)])
    const after = [e('b', 1, 120), e('a', 2, 110), e('c', 3, 60), e('d', 4, 10)]
    expect(Object.fromEntries(diffRanking(before, after))).toEqual({
      b: { moved: 1, scored: true },
      a: { moved: -1, scored: false },
    })
  })

  it('marks a new score that does not change the rank', () => {
    const before = seenOf([e('a', 1, 110)])
    expect(diffRanking(before, [e('a', 1, 130)]).get('a')).toEqual({ moved: 0, scored: true })
  })

  it('does not count a move from or to no rank', () => {
    const before = seenOf([e('a', null, 0)])
    expect(diffRanking(before, [e('a', 1, 0)]).size).toBe(0)
  })
})

describe('useRankChanges', () => {
  afterEach(() => {
    resetRankChanges()
    vi.useRealTimers()
  })

  function track(key: string, entries: ReturnType<typeof ref<RankedEntry[]>>) {
    const scope = effectScope()
    const api = scope.run(() =>
      useRankChanges(
        () => key,
        () => entries.value,
      ),
    )!
    return { ...api, stop: () => scope.stop() }
  }

  it('marks nothing on the first load, then each change for CHANGE_HOLD_MS', async () => {
    vi.useFakeTimers()
    const entries = ref([e('a', 1, 110), e('b', 2, 100)])
    const r = track('cat', entries)
    expect(r.change('a')).toBeUndefined()

    entries.value = [e('b', 1, 120), e('a', 2, 110)]
    await nextTick()
    expect(r.change('b')).toEqual({ moved: 1, scored: true })
    expect(r.change('a')).toEqual({ moved: -1, scored: false })

    vi.advanceTimersByTime(CHANGE_HOLD_MS + 1)
    expect(r.change('b')).toBeUndefined()
    r.stop()
  })

  it('keeps what it saw across remounts, as the TV remounts its ranking per slide', async () => {
    const entries = ref([e('a', 1, 110), e('b', 2, 100)])
    track('cat', entries).stop()
    // The ranking changed while another slide was showing.
    entries.value = [e('b', 1, 120), e('a', 2, 110)]
    const again = track('cat', entries)
    await nextTick()
    expect(again.change('b')).toEqual({ moved: 1, scored: true })
    again.stop()
  })

  it('tracks each key on its own', async () => {
    const one = ref([e('a', 1, 10)])
    const two = ref([e('a', 1, 10)])
    const r1 = track('one', one)
    const r2 = track('two', two)
    one.value = [e('a', 1, 20)]
    await nextTick()
    expect(r1.change('a')?.scored).toBe(true)
    expect(r2.change('a')).toBeUndefined()
    r1.stop()
    r2.stop()
  })
})
