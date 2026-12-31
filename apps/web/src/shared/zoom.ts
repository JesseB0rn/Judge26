import { nextTick, ref } from 'vue'
import type { Router } from 'vue-router'
import { calm } from '@/shared/motion'

/**
 * An entry of a list opens into its page and the page closes back into the entry, so it is clear
 * where the page came from and where "back" leads. The page grows out of the entry's box while
 * the title travels to its place (`j-zoom-*` in main.css). In the templates:
 * - `data-zoom="<kind>"` on the entry's link; the kind tells several links to one page apart,
 * - `data-zoom-back` on the page's back link,
 * - `data-zoom-title` on the same text in both.
 *
 * Runs on the View Transitions API. Without it, with Reduce Motion, and when the page is reached in
 * any other way, pages cross-fade as everywhere else.
 */

/** The page opens (`in`) or closes (`out`) right now. */
export const zoom = ref<'' | 'in' | 'out'>('')

/** The next navigation to the list closes the page, as its back link does. */
let closing = false
export const closePage = () => {
  closing = true
}

const TITLE = 'j-zoom-title'
const linkPath = (link: HTMLAnchorElement) => new URL(link.href, location.href).pathname

/** Follows the navigation between lists and their pages, given by route name. Returns the undo. */
export function installZoom(router: Router, lists: readonly string[], pages: readonly string[]) {
  let clicked: HTMLAnchorElement | null = null
  /** Safari's swipe back already moved the page itself. */
  let swiped = false
  /** The entry the open page came from, and how far the list was scrolled. */
  let origin = { list: '', path: '', kind: '', scroll: 0 }
  /** Ends the running transition at once. */
  let end: (() => void) | undefined
  let arrived: (() => void) | undefined

  const onClick = (e: MouseEvent) => {
    const target = e.target instanceof Element ? e.target : null
    clicked = target?.closest<HTMLAnchorElement>('a[data-zoom], a[data-zoom-back]') ?? null
  }
  const onPop = (e: PopStateEvent) => {
    swiped = !!(e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition
  }

  const pathOf = (path: string) => new URL(router.resolve(path).href, location.href).pathname
  /** The entry of a page in the list on screen: the one it was opened from, or another one. */
  function entryOf(path: string) {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[data-zoom]')].filter(
      (a) => linkPath(a) === path,
    )
    return links.find((a) => a.dataset.zoom === origin.kind) ?? links[0]
  }

  const stopResolve = router.beforeResolve(async (to, from) => {
    const link = clicked
    const asked = closing
    clicked = null
    closing = false
    end?.()

    const direction =
      lists.includes(String(from.name)) && pages.includes(String(to.name))
        ? 'in'
        : lists.includes(String(to.name)) && pages.includes(String(from.name))
          ? 'out'
          : ''
    if (!direction || !document.startViewTransition || calm()) return
    const path = pathOf(direction === 'in' ? to.path : from.path)
    if (direction === 'in') {
      if (!link?.isConnected || !link.dataset.zoom || linkPath(link) !== path) return
      origin = {
        list: String(from.name),
        path,
        kind: link.dataset.zoom,
        scroll: window.scrollY,
      }
    } else if (!asked && !link?.hasAttribute('data-zoom-back')) {
      // The browser's back has changed the address already; a push does so only afterwards.
      const { pathname, search, hash } = location
      if (router.resolve(to.fullPath).href !== pathname + search + hash) return
      // The router hears of it before `onPop` does.
      await new Promise((resolve) => setTimeout(resolve))
      if (swiped) return
    }

    const root = document.documentElement
    const named: HTMLElement[] = []
    const name = (within: ParentNode | null | undefined) => {
      const title = within?.querySelector<HTMLElement>('[data-zoom-title]')
      if (!title) return
      title.style.viewTransitionName = TITLE
      named.push(title)
    }
    const main = () => document.querySelector<HTMLElement>('#main')
    /** Boxes of an entry or page and of its title, measured while it is on screen. */
    const measure = (el: HTMLElement | null) => ({
      box: el?.getBoundingClientRect() ?? new DOMRect(),
      title: el?.querySelector('[data-zoom-title]')?.getBoundingClientRect(),
    })
    type Measured = ReturnType<typeof measure>
    /**
     * The page starts (or ends) where its title is on the entry's, so both travel as one and the
     * title never crosses other text. The window onto it is the entry's box.
     */
    const frame = (entry: Measured, sheet: Measured) => {
      const { top, left, width, height } = entry.box
      const shift =
        entry.title && sheet.title
          ? entry.title.bottom - sheet.title.bottom
          : entry.box.top - sheet.box.top
      root.style.setProperty('--zoom-shift', `${shift}px`)
      root.style.setProperty(
        '--zoom-entry',
        `${top - shift}px calc(100% - ${left + width}px) calc(100% - ${top - shift + height}px) ${left}px`,
      )
    }

    const old = measure(direction === 'in' ? link : main())
    name(direction === 'in' ? link : main())
    root.classList.add(`j-zoom-${direction}`)
    zoom.value = direction

    return new Promise<void>((proceed) => {
      const transition = document.startViewTransition(async () => {
        // The new page is rendered in here, while the screen still shows the old one.
        const navigated = new Promise<void>((resolve) => (arrived = resolve))
        proceed()
        await navigated
        await nextTick()
        // Each name may be on screen once.
        for (const el of named) el.style.viewTransitionName = ''
        if (direction === 'in') {
          window.scrollTo(0, 0)
          frame(old, measure(main()))
          name(main())
          return
        }
        if (origin.path === path && origin.list === to.name) window.scrollTo(0, origin.scroll)
        const entry = entryOf(path)
        // Filtered out in the meantime: the pages cross-fade.
        if (!entry) return root.classList.remove('j-zoom-out')
        const { top, bottom } = entry.getBoundingClientRect()
        if (top < 0 || bottom > window.innerHeight) entry.scrollIntoView({ block: 'center' })
        frame(measure(entry), old)
        name(entry)
      })
      let over = false
      const finish = () => {
        if (over) return
        over = true
        end = undefined
        zoom.value = ''
        for (const el of named) el.style.viewTransitionName = ''
        root.classList.remove(`j-zoom-${direction}`)
        root.style.removeProperty('--zoom-entry')
        root.style.removeProperty('--zoom-shift')
      }
      end = () => {
        transition.skipTransition()
        finish()
      }
      // Skipped (another navigation, a hidden tab): the new page is simply there.
      transition.ready.catch(() => undefined)
      transition.finished.catch(() => undefined).then(finish)
    })
  })
  // Also after a navigation that failed or was replaced by another one.
  const settle = () => {
    arrived?.()
    arrived = undefined
  }
  const stopAfter = router.afterEach(settle)
  const stopError = router.onError(settle)

  document.addEventListener('click', onClick, true)
  window.addEventListener('popstate', onPop)
  return () => {
    end?.()
    stopResolve()
    stopAfter()
    stopError()
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('popstate', onPop)
  }
}
