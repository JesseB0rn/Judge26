import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RollingNumber from '@/shared/components/RollingNumber.vue'
import { enterFrom, glide, leaveList, nudge, scrollBehavior } from '@/shared/motion'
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
  it.each(['--motion-fast', '--motion-base', '--motion-slow', '--motion-travel'])(
    '%s is defined',
    (name) => {
      expect(block('\n:root {')).toMatch(new RegExp(`${name}: \\d+ms;`))
    },
  )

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
    expect(reduced).toContain('--motion-travel: var(--motion-fast)')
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

describe('dialogs', () => {
  const reduced = block('@media (prefers-reduced-motion: reduce)')

  it('animate on the attribute Reka UI sets, and only fade with Reduce Motion', () => {
    for (const state of ['open', 'closed']) {
      expect(css).toContain(`.j-dialog[data-state='${state}'] {`)
      expect(reduced).toMatch(
        new RegExp(`\\.j-dialog\\[data-state='${state}'\\]\\s*\\{\\s*animation-name: j-fade-`),
      )
    }
    for (const file of [
      'src/components/ui/dialog/DialogContent.vue',
      'src/components/ui/dialog/DialogOverlay.vue',
      'src/shared/components/ConfirmHost.vue',
    ])
      expect(readFileSync(resolve(file), 'utf8')).not.toMatch(/data-(open|closed):/)
  })
})

describe('scripted motion', () => {
  const setCalm = (matches: boolean) =>
    vi.stubGlobal('matchMedia', () => ({ matches }) as unknown as MediaQueryList)
  afterEach(() => vi.unstubAllGlobals())
  const element = () => {
    const el = document.createElement('div')
    const animate = vi.fn<(keyframes: Keyframe[]) => Animation>()
    el.animate = animate
    return { el, animate }
  }

  it('a step enters from its side; with Reduce Motion it only fades', () => {
    const { el, animate } = element()
    setCalm(false)
    enterFrom(el, 32)
    expect(animate.mock.lastCall![0][0]).toEqual({ opacity: 0, transform: 'translateX(32px)' })
    setCalm(true)
    enterFrom(el, 32)
    expect(animate.mock.lastCall![0][0]).toEqual({ opacity: 0, transform: 'none' })
  })

  it('a row leaves to its side and closes its gap; with Reduce Motion it only fades', () => {
    const { el, animate } = element()
    animate.mockReturnValue({ finished: Promise.resolve() } as unknown as Animation)
    setCalm(false)
    void leaveList(el, -1)
    expect(animate.mock.lastCall![0].at(-1)).toMatchObject({
      height: '0px',
      transform: 'translateX(-96px)',
    })
    setCalm(true)
    void leaveList(el, -1)
    expect(animate.mock.lastCall![0]).toEqual([{ opacity: 1 }, { opacity: 0 }])
  })

  it('with Reduce Motion nothing glides or shakes, and scrolling arrives at once', () => {
    const { el, animate } = element()
    setCalm(true)
    glide(el, 100, 0)
    nudge(el)
    expect(animate).not.toHaveBeenCalled()
    expect(scrollBehavior()).toBe('auto')
    setCalm(false)
    glide(el, 100, 0)
    nudge(el)
    expect(animate).toHaveBeenCalledTimes(2)
    expect(scrollBehavior()).toBe('smooth')
  })

  it('no screen scrolls smoothly without asking for Reduce Motion', () => {
    const files = readdirSync(resolve('src'), { recursive: true, encoding: 'utf8' })
    const own = files.filter((f) => /\.(vue|ts)$/.test(f) && !f.includes('__tests__'))
    expect(own.length).toBeGreaterThan(100)
    expect(
      own.filter((f) => /behavior: 'smooth'/.test(readFileSync(resolve('src', f), 'utf8'))),
    ).toEqual([])
  })
})

describe('RollingNumber', () => {
  it('is the new number at once and rolls only the digits that changed', async () => {
    const wrapper = mount(RollingNumber, { props: { value: 10 } })
    expect(wrapper.text()).toBe('10')
    expect(wrapper.find('.j-roll').exists()).toBe(false)
    await wrapper.setProps({ value: 15 })
    expect(wrapper.text()).toBe('15')
    expect(wrapper.get('.j-roll-up').text()).toBe('5')
    expect(wrapper.get('.j-roll-up').attributes('data-old')).toBe('0')
    await wrapper.setProps({ value: 5 })
    expect(wrapper.text()).toBe('5')
    expect(wrapper.get('.j-roll-down').attributes('data-old')).toBe('15')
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
