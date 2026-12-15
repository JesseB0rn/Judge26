// Fits the text of planner cells into their boxes (no Vue). Every step writes all font sizes, then
// reads all boxes, so any number of cells costs only a handful of layouts.

const STEPS = 5

function overflows(el: HTMLElement): boolean {
  return el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1
}

/** Largest font size in [min, max] at which each element fits; returns those that overflow at min. */
function shrink(elements: HTMLElement[], max: number, min: number): HTMLElement[] {
  if (!elements.length) return []
  for (const el of elements) el.style.fontSize = `${min}px`
  const failing = elements.filter(overflows)
  const rest = elements.filter((el) => !failing.includes(el))
  const lo = new Map(rest.map((el) => [el, min]))
  const hi = new Map(rest.map((el) => [el, max]))
  for (let step = 0; step < STEPS; step++) {
    for (const el of rest) el.style.fontSize = `${(lo.get(el)! + hi.get(el)!) / 2}px`
    for (const el of rest) {
      const mid = (lo.get(el)! + hi.get(el)!) / 2
      if (overflows(el)) hi.set(el, mid)
      else lo.set(el, mid)
    }
  }
  for (const el of rest) el.style.fontSize = `${Math.floor(lo.get(el)! * 4) / 4}px`
  return failing
}

/**
 * The smallest font the planner uses: the HIG minimum for text (accessibility.md › Vision:
 * 11 pt on iOS/iPadOS; D1-02, ANI-02 in docs/design-review/design-review.md).
 */
export const MIN_FONT_PX = 11

/** Line height of fitted text at the smallest font, as set by the planner's CSS. */
const LINE_HEIGHT = 1.1

/**
 * Shrinks the font of each element (down to `min` px) until its content fits without breaking
 * words. Elements that still overflow are marked `data-compact`, so their lines flow inline, and
 * are fitted once more. Those that overflow even then are marked `data-overflow` and get
 * `--fit-lines`, the number of whole lines their box holds: on screen their CSS shows that many
 * lines, the last ending in an ellipsis (the full text is in their title and accessible name). A
 * box lower than one line grows to one line. In print, overflowing text grows its box instead,
 * so no text is hidden.
 * `max` is the font size of the elements' own CSS; elements that fit at it keep it.
 */
export function fitText(elements: Iterable<HTMLElement>, max = 12, min = MIN_FONT_PX) {
  const list = [...elements]
  for (const el of list) {
    el.style.fontSize = ''
    el.style.minHeight = ''
    el.style.removeProperty('--fit-lines')
    delete el.dataset.compact
    delete el.dataset.overflow
  }
  const tooBig = list.filter(overflows)
  const failing = shrink(tooBig, max, min)
  for (const el of failing) el.dataset.compact = ''
  const line = min * LINE_HEIGHT
  for (const el of shrink(failing, max, min)) {
    const lines = Math.floor(el.clientHeight / line)
    if (lines < 1) el.style.minHeight = `${Math.ceil(line) + 2}px`
    el.style.setProperty('--fit-lines', String(Math.max(1, lines)))
    el.dataset.overflow = ''
  }
}
