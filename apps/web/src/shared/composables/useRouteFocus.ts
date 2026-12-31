import { onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { sharesEventFrame } from '@/shared/navigation'
import { zoom } from '@/shared/zoom'

/** How long to wait for a lazily loaded page to render its heading. */
const MAX_FRAMES = 120

/**
 * After navigating to another page, moves keyboard and screen-reader focus to its heading, the
 * way a new page load would start at the top (D1-07, ANI-06 in docs/design-review/design-review.md;
 * HIG accessibility.md: "Let people use the keyboard alone to navigate"). A change of query
 * only (e.g. an event tab) keeps focus where it is, as does a page that focused a field itself.
 */
export function useRouteFocus(main: () => HTMLElement | undefined) {
  const router = useRouter()
  let frame = 0
  let steady = false

  function focusHeading(frames = 0) {
    frame = 0
    const root = main()
    if (!root) return
    // E1-02: pages cross-fade out, then in (App.vue). Until the old page has left, its heading
    // and the link just clicked in it are still here; wait for the new page.
    if (root.querySelector('.j-page-leave-active')) {
      if (frames < MAX_FRAMES) frame = requestAnimationFrame(() => focusHeading(frames + 1))
      return
    }
    const active = document.activeElement
    if (active && active !== document.body && root.contains(active)) return
    if (document.querySelector('[role=dialog]')) return
    const heading = root.querySelector<HTMLElement>('h1')
    if (!heading) {
      if (frames < MAX_FRAMES) frame = requestAnimationFrame(() => focusHeading(frames + 1))
      return
    }
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
    // The event frame, or the list a page closed into, is in place: focus must not scroll it.
    heading.focus({ preventScroll: steady })
  }

  const stop = router.afterEach((to, from, failure) => {
    // The first navigation is the page load itself; the browser already starts at the top.
    if (failure || !from.matched.length || to.path === from.path) return
    if (frame) cancelAnimationFrame(frame)
    steady = sharesEventFrame(to, from) || zoom.value === 'out'
    frame = requestAnimationFrame(() => focusHeading())
  })

  onBeforeUnmount(() => {
    stop()
    if (frame) cancelAnimationFrame(frame)
  })
}
