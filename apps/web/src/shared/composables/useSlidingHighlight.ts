import { onBeforeUnmount, onMounted, onUpdated, watch } from 'vue'
import { fitHighlight, forgetHighlight, moveHighlight } from '@/shared/slidingHighlight'

/**
 * A highlight that slides to the current place of a navigation (a line under it, a fill behind
 * it). The current place in `row` carries `data-current`; `row` is positioned and the highlight
 * is an absolutely positioned element in it.
 */
export function useSlidingHighlight(options: {
  /** Which navigation this is: a slide goes on where the last one with this name was. */
  name: () => string
  row: () => HTMLElement | undefined
  highlight: () => HTMLElement | undefined
  current: () => unknown
}) {
  function update(put: typeof moveHighlight | typeof fitHighlight) {
    const highlight = options.highlight()
    if (!highlight) return
    const el = options.row()?.querySelector<HTMLElement>('[data-current]')
    const shown = !!el?.offsetWidth
    highlight.style.visibility = shown ? '' : 'hidden'
    if (shown) put(highlight, options.name(), { left: el.offsetLeft, width: el.offsetWidth })
    // No current place (or no row, on a phone): the next one starts afresh.
    else forgetHighlight(options.name())
  }
  watch(options.current, () => update(moveHighlight), { flush: 'post' })

  // Labels change width with the language, the font or a badge; places come and go with roles.
  let observer: ResizeObserver | undefined
  const observe = () => {
    const row = options.row()
    if (!observer || !row) return
    observer.observe(row)
    for (const el of row.querySelectorAll('a, button')) observer.observe(el)
  }
  onMounted(() => {
    update(moveHighlight)
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(() => update(fitHighlight))
    observe()
  })
  onUpdated(observe)
  onBeforeUnmount(() => observer?.disconnect())
}
