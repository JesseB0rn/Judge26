import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { CDPSession, Page } from '@playwright/test'

const OUT = resolve(process.env.STRIPS_OUT ?? 'test-results/strips')

interface Clip {
  x: number
  y: number
  width: number
  height: number
}

/** Animations run this many times slower while frames are taken. */
const SLOW = 6
const sessions = new WeakMap<Page, CDPSession>()

async function speed(page: Page, rate: number) {
  // Timers too: Vue ends a transition by timer if its end event is late.
  await page.evaluate(`{
    window.realSetTimeout ??= window.setTimeout
    window.setTimeout = (f, ms, ...args) => window.realSetTimeout(f, (ms ?? 0) * ${1 / rate}, ...args)
  }`)
  let cdp = sessions.get(page)
  if (!cdp) {
    cdp = await page.context().newCDPSession(page)
    await cdp.send('Animation.enable')
    sessions.set(page, cdp)
  }
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate })
}

/**
 * One interaction as a row of frames in one image: the state before, then the page at `at` (in ms
 * of the animation's own time) after `act`. CSS and Web Animations are slowed down through the
 * DevTools protocol, so the times are right even though a screenshot takes a while, as are
 * the page's timers; smooth scrolling is not slowed.
 */
export async function strip(
  page: Page,
  name: string,
  act: () => Promise<unknown>,
  options: { clip?: Clip; at?: number[]; width?: number } = {},
) {
  const reduced = await page.evaluate<boolean>(
    `matchMedia('(prefers-reduced-motion: reduce)').matches`,
  )
  const at = options.at ?? [0, 40, 80, 130, 200, 300, 450]
  const shoot = () => page.screenshot({ type: 'jpeg', quality: 85, clip: options.clip })
  await page.waitForTimeout(250)
  const frames = [{ label: 'before', image: await shoot() }]
  await speed(page, 1 / SLOW)
  await act()
  const start = performance.now()
  for (const ms of at) {
    await new Promise((r) => setTimeout(r, Math.max(0, ms * SLOW - (performance.now() - start))))
    const label = `${Math.round((performance.now() - start) / SLOW)} ms`
    frames.push({ label, image: await shoot() })
  }
  await speed(page, 1)
  await page.waitForTimeout(500)
  frames.push({ label: 'after', image: await shoot() })

  mkdirSync(OUT, { recursive: true })
  const sheet = await page
    .context()
    .browser()!
    .newPage({ viewport: { width: 1800, height: 400 } })
  const width = options.width ?? 420
  await sheet.setContent(
    `<style>body{margin:0;padding:12px;font:600 15px system-ui;background:#d7dbe3;display:inline-grid;
      grid-template-columns:repeat(${Math.min(frames.length, Math.floor(1770 / (width + 8)))},${width}px);gap:8px}
      figure{margin:0}img{width:100%;display:block}h1{font-size:17px;margin:0;grid-column:1/-1}</style>
     <h1>${name}${reduced ? ' (Reduce Motion)' : ''}</h1>` +
      frames
        .map(
          (f) =>
            `<figure>${f.label}<img src="data:image/jpeg;base64,${f.image.toString('base64')}"></figure>`,
        )
        .join(''),
  )
  await sheet.locator('body').screenshot({
    path: join(OUT, `${name}${reduced ? '--reduced' : ''}.jpg`),
    type: 'jpeg',
    quality: 80,
  })
  await sheet.close()
}
