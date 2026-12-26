/**
 * The highlight of the current place in a navigation (the line in the event navigation, the
 * fill in the header) slides from place to place. Pages of an event each render their own
 * navigation, so a slide can start in one and go on in the next: what is under way is kept
 * here, by the navigation's name, outside the component.
 */
export interface Stretch {
  left: number
  width: number
}
interface Slide {
  from: Stretch
  to: Stretch
  startedAt: number
  /** How far the row was scrolled. */
  scroll: number
}
const slides = new Map<string, Slide>()

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim()
/** In ms, whichever unit the built stylesheet uses (`320ms` becomes `.32s`). */
export const milliseconds = (value: string) =>
  (parseFloat(value) || 0) * (value.endsWith('ms') ? 1 : 1000)
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const lastScroll = (name: string) => slides.get(name)?.scroll ?? 0
export function keepScroll(name: string, scroll: number) {
  const slide = slides.get(name)
  if (slide) slide.scroll = scroll
}
/** The next highlight of this navigation appears in its place instead of sliding there. */
export function forgetHighlight(name: string) {
  slides.delete(name)
}

const isAt = (slide: Slide | undefined, to: Stretch) =>
  slide?.to.left === to.left && slide.to.width === to.width
function put(el: HTMLElement, to: Stretch) {
  el.style.left = `${to.left}px`
  el.style.width = `${to.width}px`
}

/**
 * Puts the highlight at `to`. Coming from another place of the same navigation it slides there,
 * or goes on with a slide the previous page started. Reduce Motion: it fades in at its new place.
 */
export function moveHighlight(el: HTMLElement, name: string, to: Stretch) {
  const now = performance.now()
  // Where it is right now, so that a new click in mid-slide continues from there.
  const running = el.getAnimations?.()[0]
  const seen = running && !calm() ? getComputedStyle(el) : undefined
  const at = seen && { left: parseFloat(seen.left), width: parseFloat(seen.width) }
  put(el, to)

  let slide = slides.get(name)
  if (!slide || !isAt(slide, to)) {
    slide = {
      from: at ?? slide?.to ?? to,
      to,
      startedAt: slide ? now : -Infinity,
      scroll: slide?.scroll ?? 0,
    }
    slides.set(name, slide)
  } else if (running) return // Already on its way there in this very element.
  running?.cancel()

  const duration = milliseconds(token(calm() ? '--motion-fast' : '--motion-slow'))
  const elapsed = now - slide.startedAt
  if (elapsed >= duration || !el.animate) return
  const animation = el.animate(
    calm()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [slide.from, to].map((s) => ({ left: `${s.left}px`, width: `${s.width}px` })),
    { duration, easing: token('--ease-standard') || 'ease-out' },
  )
  animation.currentTime = elapsed
}

/** The labels changed size (language, font, a badge): the highlight follows without sliding. */
export function fitHighlight(el: HTMLElement, name: string, to: Stretch) {
  if (isAt(slides.get(name), to)) return
  for (const animation of el.getAnimations?.() ?? []) animation.cancel()
  put(el, to)
  slides.set(name, { from: to, to, startedAt: -Infinity, scroll: lastScroll(name) })
}
