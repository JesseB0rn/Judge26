import { onBeforeUnmount, onMounted } from 'vue'

/**
 * The document title of a page (D1-08, ANI-07 in docs/design-review/design-review.md): the current
 * place in the event navigation, the page heading and the app name, e.g.
 * "Planner · WRO Demo Final 2026 · Judge26". Taken from what the page shows, so it follows the
 * language and needs no per-route configuration. Browser tabs, history and screen readers can
 * then tell pages apart.
 */
export function pageTitle(root: ParentNode, appName: string): string {
  const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim()
  const section = text(root.querySelector('[data-testid=event-nav] [aria-current=page]'))
  const heading = text(root.querySelector('h1'))
  return [...new Set([section, heading, appName].filter((part): part is string => !!part))].join(
    ' · ',
  )
}

/** Keeps `document.title` equal to pageTitle() of the app while it changes. */
export function useDocumentTitle(appName: string, root = () => document.body) {
  let observer: MutationObserver | undefined
  let frame = 0
  const update = () => {
    frame = 0
    const title = pageTitle(root(), appName)
    if (document.title !== title) document.title = title
  }
  onMounted(() => {
    update()
    observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(update)
    })
    observer.observe(root(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-current'],
    })
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    if (frame) cancelAnimationFrame(frame)
  })
}
