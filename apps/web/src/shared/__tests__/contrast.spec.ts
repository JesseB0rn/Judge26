// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// D1-T03 (docs/design-review/design-review.md, ANI-03): the theme tokens meet the contrast minimums
// of HIG accessibility.md › Vision (4.5:1 for text up to 17 pt) and WCAG 1.4.11 (3:1 for field
// outlines and focus indicators), in the light and the dark appearance.

// Vitest runs from the package root (apps/web), see vitest.config.ts `root`.
const css = readFileSync(resolve('src/assets/main.css'), 'utf8')

type Rgb = [number, number, number]

/** The custom properties of the first block of main.css that starts with `opening`. */
function tokens(opening: string): Record<string, string> {
  const start = css.indexOf(`\n${opening}`)
  if (start < 0) throw new Error(`no block ${opening}`)
  const body = css.slice(start, css.indexOf('\n}', start))
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]),
  )
}

/** sRGB (0–1, clipped to the gamut) and alpha of an `oklch(L C H / a%)` value. */
function parse(value: string): { rgb: Rgb; alpha: number } {
  const m = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+)%)?\)$/.exec(value)
  if (!m) throw new Error(`not an oklch value: ${value}`)
  const [L, C, H] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180]
  const [a, b] = [C * Math.cos(H), C * Math.sin(H)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const linear = [
    4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s,
  ].map((c) => Math.min(1, Math.max(0, c)))
  const encode = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
  return { rgb: linear.map(encode) as Rgb, alpha: m[4] ? Number(m[4]) / 100 : 1 }
}

/** A color with alpha over an opaque one, as the browser composites in sRGB. */
function over(top: { rgb: Rgb; alpha: number }, bottom: Rgb): Rgb {
  return top.rgb.map((c, i) => c * top.alpha + bottom[i]! * (1 - top.alpha)) as Rgb
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function ratio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const appearances = {
  light: tokens(':root {'),
  dark: { ...tokens(':root {'), ...tokens('@media screen and (prefers-color-scheme: dark) {') },
}

describe.each(Object.entries(appearances))('%s appearance', (_, t) => {
  const solid = (name: string) => parse(t[name]!).rgb
  /** Contrast of a token, composited over the surface it is drawn on. */
  const contrast = (name: string, surface: string, alpha = 1) => {
    const color = parse(t[name]!)
    return ratio(over({ ...color, alpha: color.alpha * alpha }, solid(surface)), solid(surface))
  }

  it.each(['background', 'card', 'muted'])('secondary text on %s is at least 4.5:1', (surface) => {
    expect(contrast('muted-foreground', surface)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['background', 'card'])('field outlines on %s are at least 3:1', (surface) => {
    expect(contrast('input-border', surface)).toBeGreaterThanOrEqual(3)
  })

  it.each(['background', 'card'])('Field Blue (primary) as text on %s is at least 4.5:1', (s) => {
    expect(contrast('primary', s)).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['primary-foreground', 'primary'],
    ['highlight-foreground', 'highlight'],
  ])('%s on %s is at least 4.5:1', (text, fill) => {
    expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5)
  })

  // E1-T01 (ANI-70): menu and select items show their focus as accent-foreground on accent.
  it('a focused menu item (accent-foreground on accent) is at least 4.5:1', () => {
    expect(contrast('accent-foreground', 'accent')).toBeGreaterThanOrEqual(4.5)
  })

  it.each(['background', 'muted'])('the focus halo (ring/70) on %s is at least 3:1', (surface) => {
    expect(contrast('ring', surface, 0.7)).toBeGreaterThanOrEqual(3)
  })
})

it.each(Object.entries(appearances))('%s: snack bar text is at least 4.5:1', (_, tone) => {
  for (const text of ['snack-foreground', 'snack-muted'])
    expect(ratio(parse(tone[text]!).rgb, parse(tone.snack!).rgb)).toBeGreaterThanOrEqual(4.5)
})

it('E1-04: dark surfaces step up in lightness: page < raised < overlay', () => {
  // A card that matches the page is invisible in the dark (ANI-76).
  const L = (name: string) => Number(/^oklch\(([\d.]+)/.exec(appearances.dark[name]!)![1])
  expect(L('background')).toBeLessThan(L('card'))
  expect(L('card')).toBeLessThan(L('popover'))
})

it.each([':root {', '@theme inline {', '@media screen and (prefers-color-scheme: dark) {'])(
  'E1-T01: no token is declared twice in the block %s',
  (opening) => {
    // A second `--accent` (the violet tone) silently overwrote the hover and focus fill (ANI-70).
    const start = css.indexOf(`\n${opening}`)
    const body = css.slice(start, css.indexOf('\n}', start))
    const names = [...body.matchAll(/(--[\w-]+):/g)].map((m) => m[1]!)
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([])
  },
)

it('every ring halo in the components uses the 70 % that the ratios above assume', () => {
  // A lighter halo, such as shadcn's default ring-ring/50, falls below 3:1 (D1-03).
  const sources = import.meta.glob('/src/**/*.{vue,ts}', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const lighter = Object.entries(sources)
    .filter(([path]) => !path.includes('__tests__'))
    .flatMap(([path, text]) =>
      [...String(text).matchAll(/ring-ring\/(\d+)/g)]
        .filter((m) => Number(m[1]) < 70)
        .map((m) => `${path}: ${m[0]}`),
    )
  expect(lighter).toEqual([])
})

it('D6-T01: fonts come from the bundle, not a third-party host', () => {
  // A Google Fonts import was an extra render-blocking request that told Google about every
  // visitor, children at public result pages included (ANI-60).
  expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
  expect(css).toContain("@import '@fontsource-variable/inter'")
})
