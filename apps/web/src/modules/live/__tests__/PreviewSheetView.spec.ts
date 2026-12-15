import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ClientResponseError } from 'pocketbase'
import { mountView } from '@/test/utils'
import * as api from '../api'
import type { PublicPreview } from '../types'
import PreviewSheetView from '../views/PreviewSheetView.vue'

// Public score sheet preview: try the active score sheet, nothing saved; finishing a complete
// sheet plays the signature moment, then offers to reset.

vi.mock('../api')
const mocked = vi.mocked(api)

const preview: PublicPreview = {
  event: {
    id: 'event1',
    name: 'WRO Final',
    season: 2026,
    venue: '',
    description: '',
    status: 'published',
  },
  category: { id: 'rmj', name: 'RoboMission Junior', code: 'RM-J' },
  game_rule: { id: 'g1', name: 'Obstacle course', description: 'Season game' },
  ruleset: {
    version: 2,
    definition: {
      schemaVersion: 1,
      root: {
        id: 'total',
        label: 'Total',
        type: 'group',
        aggregate: 'sum',
        children: [{ id: 'task', label: 'Task', type: 'boolean', points: 30, required: true }],
      },
    },
  },
}

const guest = { user: null }
const q = (selector: string) => document.querySelector<HTMLElement>(selector)
const answer = (label: 'Yes' | 'No') =>
  [...document.querySelectorAll<HTMLElement>('[data-node=task] button')]
    .find((b) => b.textContent?.trim().startsWith(label))!
    .click()

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  mocked.getPublicPreview.mockResolvedValue(preview)
})
afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
})

describe('PreviewSheetView', () => {
  it('shows the active score sheet of the game to guests', async () => {
    const { wrapper } = await mountView(PreviewSheetView, {
      props: { rule: 'g1' },
      session: guest,
    })
    expect(mocked.getPublicPreview).toHaveBeenCalledWith('g1')
    expect(wrapper.text()).toContain('Obstacle course')
    expect(wrapper.text()).toContain('RoboMission Junior · WRO Final')
    expect(q('[data-node=task]')).not.toBeNull()
  })

  it('works without an event (a template category)', async () => {
    mocked.getPublicPreview.mockResolvedValue({ ...preview, event: null })
    const { wrapper } = await mountView(PreviewSheetView, { props: { rule: 'g1' }, session: guest })
    expect(wrapper.text()).toContain('RoboMission Junior')
    expect(wrapper.text()).not.toContain('WRO Final')
    expect(wrapper.text()).not.toContain('Back to the event')
    expect(q('[data-node=task]')).not.toBeNull()
  })

  it('marks missing criteria instead of finishing an incomplete sheet', async () => {
    await mountView(PreviewSheetView, { props: { rule: 'g1' }, session: guest })
    q('[data-testid=preview-finish]')!.click()
    await flushPromises()
    expect(q('[data-testid=preview-missing]')).not.toBeNull()
    expect(q('[data-testid=preview-moment]')).toBeNull()
  })

  it('plays the signature moment with the total, then asks to reset', async () => {
    await mountView(PreviewSheetView, { props: { rule: 'g1' }, session: guest })
    answer('Yes')
    await flushPromises()
    q('[data-testid=preview-finish]')!.click()
    await flushPromises()
    expect(q('[data-testid=preview-moment-total]')!.textContent).toContain('30')

    await vi.advanceTimersByTimeAsync(2500)
    await flushPromises()
    expect(q('[data-testid=preview-moment]')).toBeNull()
    const dialog = q('[data-testid=preview-reset-dialog]')!
    expect(dialog.textContent).toContain('30 points')

    q('[data-testid=preview-reset-confirm]')!.click()
    await flushPromises()
    expect(q('[data-testid=preview-reset-dialog]')).toBeNull()
    expect(q('[data-node=task] button[aria-pressed=true]')).toBeNull()
  })

  it('shows an error when the preview is not public', async () => {
    mocked.getPublicPreview.mockRejectedValue(
      new ClientResponseError({ status: 404, response: { message: 'Not found.' } }),
    )
    const { wrapper } = await mountView(PreviewSheetView, {
      props: { rule: 'g1' },
      session: guest,
    })
    expect(q('[data-node=task]')).toBeNull()
    expect(wrapper.find('[role=alert]').exists()).toBe(true)
  })
})
