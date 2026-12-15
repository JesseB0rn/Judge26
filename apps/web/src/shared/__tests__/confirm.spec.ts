import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ConfirmHost from '../components/ConfirmHost.vue'
import { confirmAction } from '../confirm'

// D4-01 (docs/design-review/design-review.md, ANI-30): one confirmation dialog for actions that
// cannot be undone, with the action's own verb and Cancel as the safe default.

describe('ConfirmHost', () => {
  afterEach(() => document.body.replaceChildren())

  async function ask(destructive = true) {
    const host = mount(ConfirmHost, { attachTo: document.body })
    const answer = confirmAction({
      title: 'Delete round R1?',
      description: 'Its results are deleted too.',
      confirmLabel: 'Delete round',
      destructive,
    })
    await nextTick()
    await flushPromises()
    const dialog = document.querySelector<HTMLElement>('[data-testid=confirm-dialog]')!
    return { host, answer, dialog }
  }

  it('asks with the title, the consequence and a button named for the action', async () => {
    const { dialog, host } = await ask()
    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(dialog.textContent).toContain('Delete round R1?')
    expect(dialog.textContent).toContain('Its results are deleted too.')
    const action = dialog.querySelector<HTMLElement>('[data-testid=confirm-action]')!
    expect(action.textContent).toBe('Delete round')
    expect(action.dataset.variant ?? action.className).toContain('destructive')
    expect(dialog.textContent).not.toContain('OK')
    host.unmount()
  })

  it('Cancel is focused first and answers no', async () => {
    const { dialog, answer, host } = await ask()
    const cancel = dialog.querySelector<HTMLElement>('[data-cancel]')!
    expect(document.activeElement).toBe(cancel)
    cancel.click()
    expect(await answer).toBe(false)
    host.unmount()
  })

  it('the action answers yes', async () => {
    const { dialog, answer, host } = await ask(false)
    dialog.querySelector<HTMLElement>('[data-testid=confirm-action]')!.click()
    expect(await answer).toBe(true)
    host.unmount()
  })
})

it('D4-T01: no view asks with the browser’s confirm()', () => {
  // Only shared/confirm.ts may fall back to it, for views tested without the host.
  const sources = import.meta.glob('/src/**/*.{vue,ts}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const native = Object.entries(sources)
    .filter(([path]) => !path.includes('__tests__') && !path.endsWith('shared/confirm.ts'))
    .filter(([, text]) => /(^|[^\w.])confirm\(/m.test(String(text)))
    .map(([path]) => path)
  expect(native).toEqual([])
})
