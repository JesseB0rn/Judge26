import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// D1-T03 (docs/design-review/ROADMAP.md, ANI-03): the theme tokens meet the contrast minimums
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

/** sRGB (0–1) and alpha of an achromatic `oklch(L 0 0 / a%)` value, the only kind compared. */
function parse(value: string): { rgb: Rgb; alpha: number } {
  const m = /^oklch\(([\d.]+) 0 0(?: \/ ([\d.]+)%)?\)$/.exec(value)
  if (!m) throw new Error(`not an achromatic oklch value: ${value}`)
  // With chroma 0, OKLab's linear lightness is L³.
  const linear = Number(m[1]) ** 3
  const channel = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055
  return { rgb: [channel, channel, channel], alpha: m[2] ? Number(m[2]) / 100 : 1 }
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

  it.each(['background', 'muted'])('the focus halo (ring/70) on %s is at least 3:1', (surface) => {
    expect(contrast('ring', surface, 0.7)).toBeGreaterThanOrEqual(3)
  })
})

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
