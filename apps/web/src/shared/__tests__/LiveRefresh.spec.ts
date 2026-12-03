import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import LiveRefresh from '../components/LiveRefresh.vue'

// E2-01 (docs/design-review/POLISH-ROADMAP.md, ANI-73): one quiet live state; a reload only
// when the live connection is lost.

const at = new Date(2026, 5, 13, 9, 41, 7)

describe('LiveRefresh', () => {
  it('while live: a dot and "Live", the time only in the tooltip and for screen readers', () => {
    const w = mount(LiveRefresh, { props: { status: 'live', updatedAt: at } })
    const indicator = w.get('[data-testid=live-indicator]')
    expect(indicator.get('[aria-hidden=true]:not(.relative)').text()).toBe('Live')
    expect(indicator.attributes('title')).toMatch(/^Live · updated 09:41/)
    expect(indicator.get('.sr-only').text()).toMatch(/^Live · updated 09:41/)
    expect(w.find('[data-testid=refresh]').exists()).toBe(false)
  })

  it('while polling: still live, no reload', () => {
    const w = mount(LiveRefresh, { props: { status: 'polling', updatedAt: at } })
    expect(w.get('[data-testid=live-indicator]').attributes('data-status')).toBe('polling')
    expect(w.find('[data-testid=refresh]').exists()).toBe(false)
  })

  it('offline: the warning names the age of the data, and a reload is offered', async () => {
    const w = mount(LiveRefresh, { props: { status: 'offline', updatedAt: at } })
    const indicator = w.get('[data-testid=live-indicator]')
    expect(indicator.attributes('data-status')).toBe('offline')
    expect(indicator.text()).toContain('Offline · data from 09:41')
    await w.get('[data-testid=refresh]').trigger('click')
    expect(w.emitted('refresh')).toHaveLength(1)
  })
})
