import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { installZoom, zoom } from '@/shared/zoom'

const root = document.documentElement
const page = { render: () => null }
let router: Router
let stop: () => void
/** Ends the running transition, as the browser does. */
let finish: () => void
const start = vi.fn<(update: () => Promise<void>) => unknown>()

function show(html: string) {
  document.body.innerHTML = `<main id="main">${html}</main>`
}
const list = (kinds = ['next', 'row']) =>
  show(
    kinds
      .map(
        (k) => `<a data-zoom="${k}" href="/list/1?from=x"><b data-zoom-title id="${k}">A</b></a>`,
      )
      .join(''),
  )
const sheet = () => show('<a data-zoom-back href="/list">Back</a><h1 data-zoom-title>A</h1>')
const click = (selector: string) => {
  const el = document.querySelector<HTMLElement>(selector)!
  el.addEventListener('click', (e) => e.preventDefault())
  el.click()
}
const nameOf = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!.style.viewTransitionName

beforeEach(async () => {
  start.mockReset().mockImplementation((update) => {
    const updated = Promise.resolve().then(update)
    const finished = new Promise<void>((resolve) => (finish = resolve))
    return { ready: updated, finished, updateCallbackDone: updated, skipTransition: finish }
  })
  Object.assign(document, { startViewTransition: start })
  vi.stubGlobal('scrollTo', vi.fn<() => void>())
  Element.prototype.scrollIntoView = vi.fn<() => void>()
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/list', name: 'list', component: page },
      { path: '/list/:id', name: 'sheet', component: page },
    ],
  })
  stop = installZoom(router, ['list'], ['sheet'])
  await router.push('/list')
  list()
})
afterEach(() => {
  stop()
  Reflect.deleteProperty(document, 'startViewTransition')
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

/** Opens the page; the new page is on screen when the browser asks for it. */
async function open(selector = '#row') {
  click(selector)
  router.afterEach(() => (router.currentRoute.value.name === 'list' ? list() : sheet()))
  await router.push('/list/1?from=x')
  await vi.waitFor(() => expect(nameOf('h1')).toBe('j-zoom-title'))
}

describe('zoom from a list into a page', () => {
  it('grows out of the clicked entry, and leaves nothing behind', async () => {
    await open()
    expect(zoom.value).toBe('in')
    expect(root.classList).toContain('j-zoom-in')
    expect(root.style.getPropertyValue('--zoom-entry')).not.toBe('')
    finish()
    await vi.waitFor(() => expect(zoom.value).toBe(''))
    expect(root.className).toBe('')
    expect(root.style.getPropertyValue('--zoom-entry')).toBe('')
    expect(nameOf('h1')).toBe('')
  })

  it('closes back into the entry it was opened from', async () => {
    await open('#row')
    finish()
    await nextTick()
    click('[data-zoom-back]')
    await router.push('/list')
    await vi.waitFor(() => expect(nameOf('#row')).toBe('j-zoom-title'))
    expect(nameOf('#next')).toBe('')
    expect(root.classList).toContain('j-zoom-out')
  })

  it('a new navigation ends the running one', async () => {
    await open()
    await router.push('/list')
    expect(zoom.value).toBe('')
    expect(root.className).toBe('')
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('pages reached in another way cross-fade', async () => {
    await router.push('/list/1')
    expect(start).not.toHaveBeenCalled()
  })

  it('Reduce Motion and older browsers cross-fade', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    click('#row')
    await router.push('/list/1')
    expect(start).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    vi.stubGlobal('scrollTo', vi.fn<() => void>())
    await router.push('/list')
    Reflect.deleteProperty(document, 'startViewTransition')
    click('#row')
    await router.push('/list/1')
    expect(zoom.value).toBe('')
  })
})
