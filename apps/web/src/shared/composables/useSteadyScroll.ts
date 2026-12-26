import { onBeforeUnmount, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { sharesEventFrame } from '@/shared/navigation'

/**
 * Between pages of one event the navigation stays where it is. A page that is still loading is
 * short, and the browser would scroll up to fit it: keep the main area tall enough for the
 * current scroll position, and give the extra height back as the reader scrolls up.
 */
export function useSteadyScroll(main: () => HTMLElement | undefined) {
  const router = useRouter()
  const needed = (el: HTMLElement) =>
    window.scrollY > 0 ? window.innerHeight - el.getBoundingClientRect().top : 0
  const set = (el: HTMLElement, height: number) =>
    (el.style.minHeight = height > 0 ? `${Math.ceil(height)}px` : '')

  function onScroll() {
    const el = main()
    if (el?.style.minHeight && needed(el) < parseFloat(el.style.minHeight)) set(el, needed(el))
  }
  const stop = router.beforeResolve((to, from) => {
    const el = main()
    if (el) set(el, sharesEventFrame(to, from) ? needed(el) : 0)
  })
  onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
  onBeforeUnmount(() => {
    stop()
    window.removeEventListener('scroll', onScroll)
  })
}
