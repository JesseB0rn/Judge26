import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { makeCategory, makeEvent, mountView } from '@/test/utils'
import * as api from '../api'
import * as card from '../shareCard'
import ShareCards from '../components/ShareCards.vue'
import { makePublicRanking, official } from './fixtures'

vi.mock('../api')
vi.mock('../shareCard', async (orig) => ({
  ...(await orig<typeof card>()),
  renderCard: vi.fn<typeof card.renderCard>(async () => new Blob(['png'])),
}))
const mocked = vi.mocked(api)

/** Ten pixels per character. */
const ctx = { measureText: (s: string) => ({ width: s.length * 10 }) } as never

describe('share cards (E4-03)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(card.renderCard).mockResolvedValue(new Blob(['png']))
    mocked.listShareCards.mockResolvedValue([])
    mocked.uploadShareCard.mockResolvedValue({ id: 'x', category: '', image: 'x.png' })
  })
  afterEach(() => document.body.replaceChildren())

  it('wraps at words and ends a cut line with an ellipsis', () => {
    expect(card.wrapLines(ctx, 'WRO Demo Final', 100, 2)).toEqual(['WRO Demo', 'Final'])
    expect(card.wrapLines(ctx, 'one two three four five six', 90, 2)).toEqual([
      'one two',
      'three fo…',
    ])
    // A word longer than the line stays whole on its own line.
    expect(card.wrapLines(ctx, 'Supercalifragilistic', 50, 1)).toEqual(['Supercalifragilistic'])
  })

  it('draws one card for the event and one per category, with the official podium', async () => {
    const rmj = makeCategory({ id: 'rmj', name: 'RoboMission Junior', code: 'RM-J' })
    mocked.getPublicRanking.mockResolvedValue(
      makePublicRanking({ official: official(['Alpha', 'Bravo', 'Charlie', 'Delta']) }),
    )
    const { wrapper } = await mountView(ShareCards, {
      props: { event: makeEvent({ status: 'published' }), categories: [rmj], editable: true },
    })
    await wrapper.get('[data-testid=share-cards-update]').trigger('click')
    await flushPromises()
    expect(mocked.uploadShareCard.mock.calls.map((c) => c[1])).toEqual(['', 'rmj'])
    const specs = vi.mocked(card.renderCard).mock.calls.map((c) => c[0])
    expect(specs[0]!.category).toBeUndefined()
    expect(specs[1]!.category).toEqual({ code: 'RM-J', name: 'RoboMission Junior' })
    expect(specs[1]!.podium!.map((p) => p.name)).toEqual(['Alpha', 'Bravo', 'Charlie'])
    expect(mocked.listShareCards).toHaveBeenCalledTimes(2)
  })

  it('makes nothing for a draft event', async () => {
    const { wrapper } = await mountView(ShareCards, {
      props: { event: makeEvent({ status: 'draft' }), categories: [], editable: true },
    })
    expect(wrapper.find('[data-testid=share-cards-update]').exists()).toBe(false)
    expect(mocked.listShareCards).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('once the event is published')
  })
})
