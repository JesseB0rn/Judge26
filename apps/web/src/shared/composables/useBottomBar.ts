import { onBeforeUnmount, watch } from 'vue'

/**
 * Bars fixed to the bottom of the screen (tab bar, score sheet actions, robot check steps) tell
 * how high they are, as `--bottom-bar`, so that snack bars stay above them.
 */
const bars = new Map<symbol, number>()
function publish() {
  document.documentElement.style.setProperty('--bottom-bar', `${Math.max(0, ...bars.values())}px`)
}

export function useBottomBar(bar: () => HTMLElement | null | undefined) {
  const id = Symbol('bottom-bar')
  let observer: ResizeObserver | undefined
  function clear() {
    observer?.disconnect()
    observer = undefined
    if (bars.delete(id)) publish()
  }
  watch(
    bar,
    (el) => {
      clear()
      if (!el || typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(() => {
        bars.set(id, el.offsetHeight)
        publish()
      })
      observer.observe(el)
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(clear)
}
