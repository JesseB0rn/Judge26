/** Motion that scripts start themselves; everything else is CSS (`j-*` in main.css). */

/** Reduce Motion is on: nothing travels, zooms or bounces; changes fade. */
export const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** For `scrollIntoView` and `scrollTo`: Reduce Motion arrives at once. */
export const scrollBehavior = (): ScrollBehavior => (calm() ? 'auto' : 'smooth')

const token = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim()
/** In ms, whichever unit the built stylesheet uses (`320ms` becomes `.32s`). */
export const milliseconds = (value: string) =>
  (parseFloat(value) || 0) * (value.endsWith('ms') ? 1 : 1000)

/** The timing of a Web Animation from the motion tokens in main.css. */
export const timing = (
  duration: 'fast' | 'base' | 'slow' | 'travel',
  easing: 'standard' | 'spring' = 'standard',
) => ({
  duration: milliseconds(token(`--motion-${duration}`)),
  easing: token(`--ease-${easing}`) || 'ease-out',
})

/**
 * A new step comes in from the side it lies on: `from` in px, positive from the right. It is in
 * place and can be used from the first frame. Reduce Motion: it fades in.
 */
export function enterFrom(el: HTMLElement | null | undefined, from: number) {
  const still = calm()
  el?.animate?.(
    [
      { opacity: 0, transform: still ? 'none' : `translateX(${from}px)` },
      // Readable at once, while it still moves.
      { opacity: 1, offset: 0.4 },
      { transform: 'none' },
    ],
    timing(still ? 'fast' : 'slow'),
  )
}

/** Moves an element from where it was (`x`, `y` px away) to its place. Reduce Motion: no movement. */
export function glide(el: HTMLElement, x: number, y: number) {
  if (calm() || Math.hypot(x, y) < 1) return
  el.animate?.([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], timing('slow'))
}

/** "Not yet": a short shake of what still needs an answer. Its highlight stays without motion. */
export function nudge(el: Element | null | undefined) {
  if (calm()) return
  const at = (x: number) => ({ transform: `translateX(${x}px)` })
  el?.animate?.([at(0), at(-6), at(5), at(-3), at(2), at(0)], timing('travel'))
}

/**
 * A row that is done leaves its list: it moves off to one side (`toward` 1 right, -1 left) while
 * the rows below close the gap. Resolves when it is gone, with the function that undoes it, to
 * call once the row is no longer rendered. Reduce Motion: it fades.
 */
export async function leaveList(el: HTMLElement, toward: 1 | -1): Promise<() => void> {
  if (!el.animate) return () => undefined
  const gap = parseFloat(getComputedStyle(el.parentElement ?? el).rowGap) || 0
  const before = el.style.overflow
  el.style.overflow = 'clip'
  const frames: Keyframe[] = calm()
    ? [{ opacity: 1 }, { opacity: 0 }]
    : [
        { height: `${el.offsetHeight}px`, marginBottom: '0px', opacity: 1, transform: 'none' },
        { opacity: 0, offset: 0.6 },
        {
          height: '0px',
          marginBottom: `${-gap}px`,
          opacity: 0,
          transform: `translateX(${toward * 96}px)`,
        },
      ]
  const animation = el.animate(frames, { ...timing('travel'), fill: 'forwards' })
  await animation.finished.catch(() => undefined)
  return () => {
    animation.cancel()
    el.style.overflow = before
  }
}
