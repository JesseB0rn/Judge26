// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { morphAxis } from '@/components/ui/dropdown-menu/morph'

// E1-T02 (docs/design-review/polish-review.md, ANI-71): one motion system, and Reduce Motion
// turns its movement off.

// Vitest runs from the package root (apps/web), see vitest.config.ts `root`.
const css = readFileSync(resolve('src/assets/main.css'), 'utf8')

/** The body of the first block of main.css that starts with `opening`. */
function block(opening: string): string {
  const start = css.indexOf(opening)
  if (start < 0) throw new Error(`no block ${opening}`)
  let depth = 0
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++
    if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1)
  }
  throw new Error(`unclosed block ${opening}`)
}

describe('motion tokens', () => {
  it.each(['--motion-fast', '--motion-base', '--motion-slow'])('%s is defined', (name) => {
    expect(block('\n:root {')).toMatch(new RegExp(`${name}: \\d+ms;`))
  })

  it.each(['--ease-standard', '--ease-spring'])('%s is a theme easing', (name) => {
    expect(block('\n@theme {')).toMatch(new RegExp(`${name}: cubic-bezier\\(`))
  })

  it('the shared transitions use the tokens, not their own timings', () => {
    const rules = [...css.matchAll(/\.j-[\w-]+\s*\{[^}]*transition:([^;]+);/g)].map((m) => m[1]!)
    expect(rules.length).toBeGreaterThan(0)
    for (const value of rules)
      expect(value.trim()).toMatch(/^none$|var\(--motion-\w+\) var\(--ease-\w+\)/)
  })
})

describe('Reduce Motion', () => {
  const reduced = block('@media (prefers-reduced-motion: reduce)')

  it('shortens every duration to the fast one', () => {
    expect(reduced).toContain('--motion-base: var(--motion-fast)')
    expect(reduced).toContain('--motion-slow: var(--motion-fast)')
  })

  it('drops the movement of list rows', () => {
    expect(reduced).toMatch(/\.j-list-move\s*\{\s*transition: none;/)
  })

  it('menus fade in place: no unfolding, no blink', () => {
    expect(reduced).toMatch(/\.j-menu\[data-state='open'\]\s*\{\s*animation-name: j-fade-in;/)
    expect(reduced).toMatch(/\.j-menu\[data-state='closed'\]\s*\{\s*animation-name: j-fade-out;/)
    expect(reduced).toMatch(/\[data-chosen\]\s*\{\s*animation: none;/)
  })
})

describe('morphAxis', () => {
  it('starts at the edge facing a trigger beside the menu', () => {
    const menu = { start: 44, size: 200 }
    expect(morphAxis({ start: 10, size: 30 }, menu)).toEqual({ start: 0, end: 200 })
    expect(morphAxis({ start: 248, size: 30 }, menu)).toEqual({ start: 200, end: 0 })
  })

  it('starts at the width of a trigger the menu spans', () => {
    expect(morphAxis({ start: 100, size: 40 }, { start: 60, size: 200 })).toEqual({
      start: 40,
      end: 120,
    })
  })

  it('cuts nothing off along a trigger longer than the menu', () => {
    expect(morphAxis({ start: 0, size: 300 }, { start: 0, size: 200 })).toEqual({
      start: 0,
      end: 0,
    })
  })
})

describe('menus do not jump', () => {
  it('opening and closing only cut and fade: nothing travels or bounces', () => {
    for (const name of ['j-menu-open', 'j-menu-close']) {
      expect(block(`@keyframes ${name} {`)).not.toMatch(/translate|scale|transform/)
      expect(css).toMatch(
        new RegExp(`animation: ${name} var\\(--motion-\\w+\\) var\\(--ease-standard\\)`),
      )
    }
  })
})
