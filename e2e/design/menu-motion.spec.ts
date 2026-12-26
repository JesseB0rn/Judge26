import { expect, test } from '@playwright/test'

// A menu grows out of the button that opened it; Reduce Motion replaces that with a fade.

type Page = import('@playwright/test').Page

const openMenu = async (page: Page, css = '') => {
  await page.goto('/login')
  if (css) await page.addStyleTag({ content: css })
  const trigger = page.getByRole('button', { name: 'Language' })
  // Read first: an open menu hides the rest of the page from roles.
  const button = (await trigger.boundingBox())!
  await trigger.click()
  await expect(page.getByRole('menu')).toBeVisible()
  return button
}

/** The menu's own animation at some points in time: its name, place and visible box. */
const frames = (page: Page, at: number[]) =>
  page.getByRole('menu').evaluate((menu, at) => {
    const style = menu.ownerDocument.defaultView!.getComputedStyle(menu)
    const [animation] = menu.getAnimations()
    animation!.pause()
    const end = Number(animation!.effect!.getComputedTiming().duration)
    return at.map((progress) => {
      animation!.currentTime = progress * end
      const box = menu.getBoundingClientRect()
      const inset = /inset\(([^)]*?)(?: round.*)?\)/.exec(style.clipPath)?.[1]?.split(' ') ?? ['0']
      const [top, right = top, bottom = top, left = right] = inset.map((v) => parseFloat(v))
      return {
        name: style.animationName,
        place: [box.x, box.y, box.width, box.height].join(' '),
        x: box.x + left!,
        width: box.width - left! - right!,
        height: box.height - top! - bottom!,
      }
    })
  }, at)

test('a menu unfolds from its button without moving, and closes on a choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // Slow enough to catch the opening.
  const button = await openMenu(page, ':root { --motion-slow: 5s }')
  const opening = await frames(page, [0, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.99])
  const first = opening[0]!
  expect(first.name).toBe('j-menu-open')
  expect(Math.abs(first.x - button.x)).toBeLessThan(1)
  expect(Math.abs(first.width - button.width)).toBeLessThan(1)
  expect(first.height).toBeLessThan(1)
  // It stays in one place, and what is visible only ever grows.
  expect(new Set(opening.map((f) => f.place)).size).toBe(1)
  for (const side of ['width', 'height'] as const) {
    const sizes = opening.map((f) => f[side])
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
  }

  await page.getByRole('menuitemradio').first().press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('Reduce Motion: a menu only fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openMenu(page, ':root { --motion-slow: 5s !important }')
  expect((await frames(page, [0]))[0]!.name).toBe('j-fade-in')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
})
