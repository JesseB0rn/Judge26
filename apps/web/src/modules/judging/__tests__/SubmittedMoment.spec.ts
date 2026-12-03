import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SubmittedMoment from '../components/SubmittedMoment.vue'

// E2-04 (docs/design-review/POLISH-ROADMAP.md, ANI-82): the "Submitted" moment hands over by
// itself, or at once on a tap or a key, and only once.

describe('SubmittedMoment', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  const show = () =>
    mount(SubmittedMoment, { props: { team: 'Robo Rangers', total: 145 }, attachTo: document.body })
  const moment = () => document.querySelector<HTMLElement>('[data-testid=submitted-moment]')

  it('shows the total and the team, then hands over after a moment by itself', async () => {
    const w = show()
    expect(moment()!.textContent).toContain('145')
    expect(moment()!.textContent).toContain('Robo Rangers')
    await vi.advanceTimersByTimeAsync(1500)
    expect(w.emitted('done')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(600)
    expect(w.emitted('done')).toHaveLength(1)
  })

  it('hands over at once on Enter or Escape, and only once', async () => {
    const w = show()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await vi.advanceTimersByTimeAsync(5000)
    expect(w.emitted('done')).toHaveLength(1)
  })

  it('gives a short haptic tick where the device has one', () => {
    const vibrate = vi.fn<(pattern: number) => boolean>()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    show()
    expect(vibrate).toHaveBeenCalledWith(18)
    Reflect.deleteProperty(navigator, 'vibrate')
  })
})
