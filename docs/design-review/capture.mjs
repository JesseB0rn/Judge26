// Design review capture (docs/design-review/design-review.md): screenshots of every route for each
// role at desktop, tablet and phone width, plus in-page probes (small targets, tiny text,
// unnamed controls, overflow, dark scheme, focus style).
//
// Usage, with `pnpm dev` running and `pnpm seed` done:
//   EVENT=<demo event id> CATEGORY=<RM-J id> GAME=<scheduled game id> ROUND=<round id> TEAM=<team id> \
//     node docs/design-review/capture.mjs <output dir> [page id filter]
// Writes <id>--<viewport>.png and probe.json. Do not commit captures of a database with real
// accounts (Users, Audit log, Emails).
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const require = createRequire(new URL('../../e2e/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const BASE = 'http://127.0.0.1:5173'
const OUT = process.argv[2]
if (!OUT || !process.env.EVENT) throw new Error('Usage: see the header of this file')
const ONLY = process.argv[3] // optional filter
fs.mkdirSync(OUT, { recursive: true })

const E = process.env.EVENT
const CAT = process.env.CATEGORY
const GAME = process.env.GAME
const ROUND = process.env.ROUND
const TEAM = process.env.TEAM

const VP = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 },
}

const pages = [
  // [id, role, url, viewports]
  ['login', null, '/login', ['desktop', 'phone']],
  ['register', null, '/register', ['phone']],
  ['forgot', null, '/auth/forgot-password', ['phone']],
  ['live-list', null, '/live', ['desktop', 'phone']],
  ['live-event', null, `/live/${E}`, ['desktop', 'phone']],
  ['live-tv', null, `/live/${E}/tv`, ['desktop']],
  ['status', null, '/status', ['desktop']],
  ['notfound', null, '/nope', ['desktop']],
  ['admin-dashboard', 'admin', '/', ['desktop', 'tablet', 'phone']],
  ['admin-events', 'admin', '/events', ['desktop', 'phone']],
  ['ev-overview', 'admin', `/events/${E}?tab=overview`, ['desktop', 'tablet', 'phone']],
  ['ev-setup', 'admin', `/events/${E}?tab=setup`, ['desktop', 'phone']],
  ['ev-categories', 'admin', `/events/${E}?tab=categories`, ['desktop', 'phone']],
  ['ev-teams', 'admin', `/events/${E}?tab=teams`, ['desktop', 'phone']],
  ['ev-staff', 'admin', `/events/${E}?tab=staff`, ['desktop', 'phone']],
  ['ev-assignments', 'admin', `/events/${E}?tab=assignments`, ['desktop', 'phone']],
  ['ev-publication', 'admin', `/events/${E}?tab=publication`, ['desktop']],
  ['ev-messages', 'admin', `/events/${E}?tab=messages`, ['desktop']],
  ['ev-activity', 'admin', `/events/${E}?tab=activity`, ['desktop']],
  ['ev-planner', 'admin', `/events/${E}/planner`, ['desktop', 'tablet', 'phone']],
  ['ev-print', 'admin', `/events/${E}/print`, ['desktop', 'phone']],
  ['cat-ranking', 'admin', `/categories/${CAT}/ranking`, ['desktop', 'phone']],
  ['cat-scoring', 'admin', `/categories/${CAT}/scoring`, ['desktop', 'phone']],
  ['team-edit', 'admin', `/teams/${TEAM}`, ['desktop', 'phone']],
  ['team-new', 'admin', `/events/${E}/teams/new`, ['desktop']],
  ['admin-users', 'admin', '/admin/users', ['desktop', 'phone']],
  ['admin-audit', 'admin', '/admin/audit', ['desktop']],
  ['admin-monitoring', 'admin', '/admin/monitoring', ['desktop']],
  ['admin-emails', 'admin', '/admin/emails', ['desktop']],
  ['admin-templates', 'admin', '/admin/templates', ['desktop']],
  ['admin-catlib', 'admin', '/admin/categories', ['desktop']],
  ['review', 'admin', '/review', ['desktop', 'phone']],
  ['judge-dashboard', 'judge', '/', ['phone']],
  ['judge-judging', 'judge', '/judging', ['desktop', 'tablet', 'phone']],
  ['judge-game', 'judge', `/judging/games/${GAME}`, ['tablet', 'phone']],
  ['judge-check', 'judge', `/judging/rounds/${ROUND}/check`, ['tablet', 'phone']],
  ['hj-tables', 'headjudge', '/judging/tables', ['tablet', 'phone']],
  ['hj-checks', 'headjudge', '/judging/checks', ['desktop', 'phone']],
  ['hj-review', 'headjudge', '/review', ['tablet']],
]

const creds = {
  admin: 'admin@judge26.local',
  manager: 'manager@judge26.local',
  headjudge: 'headjudge@judge26.local',
  judge: 'judge@judge26.local',
}

// In-page heuristic probes.
function probe(vpName) {
  const vis = (el) => {
    const r = el.getBoundingClientRect()
    const s = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
  }
  const name = (el) =>
    (
      el.getAttribute('aria-label') ||
      (el.getAttribute('aria-labelledby') &&
        document.getElementById(el.getAttribute('aria-labelledby'))?.textContent) ||
      el.textContent ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder') ||
      ''
    ).trim()
  const desc = (el) => {
    const t = name(el).slice(0, 40)
    return `${el.tagName.toLowerCase()}${t ? ` "${t}"` : ''}`
  }
  const interactive = [
    ...document.querySelectorAll(
      'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=checkbox],[role=switch],[role=menuitem],[role=combobox]',
    ),
  ].filter(vis)
  const minT = vpName === 'phone' || vpName === 'tablet' ? 44 : 28
  const small = []
  for (const el of interactive) {
    // A checkbox or radio is tapped through its label (D1-01).
    const label = el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')
    const r = (label || el).getBoundingClientRect()
    if (r.width <= 1 && r.height <= 1) continue // visually hidden (sr-only), reached via its label
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue // inline text links
    if (r.height < minT || r.width < minT)
      small.push(`${desc(el)} ${Math.round(r.width)}×${Math.round(r.height)}`)
  }
  const unnamed = interactive
    .filter((el) => !name(el) && !(el.labels && el.labels.length) && !el.closest('label'))
    .map((el) => el.outerHTML.slice(0, 120))
  const fonts = {}
  const tiny = []
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el)) continue
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
    if (!own) continue
    const fs = parseFloat(getComputedStyle(el).fontSize)
    fonts[fs] = (fonts[fs] || 0) + 1
    if (fs < 12) tiny.push(`${fs}px "${el.textContent.trim().slice(0, 30)}"`)
  }
  const overflowX = document.documentElement.scrollWidth - window.innerWidth
  return {
    title: document.title,
    h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim()),
    interactiveCount: interactive.length,
    smallTargets: small.length,
    smallTargetSamples: [...new Set(small)].slice(0, 60),
    unnamed: unnamed.slice(0, 8),
    unnamedCount: unnamed.length,
    fontSizes: fonts,
    tiny: [...new Set(tiny)].slice(0, 10),
    tinyCount: tiny.length,
    overflowX,
    docHeight: document.documentElement.scrollHeight,
  }
}

const browser = await chromium.launch()
const states = {}
async function stateFor(role) {
  if (!role) return undefined
  if (states[role]) return states[role]
  const ctx = await browser.newContext({ viewport: VP.desktop })
  const p = await ctx.newPage()
  await p.goto(BASE + '/login')
  await p.getByLabel('Email').fill(creds[role])
  await p.getByLabel('Password').fill('password123')
  await p.getByRole('button', { name: 'Sign in' }).click()
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
  await p.waitForLoadState('networkidle')
  states[role] = await ctx.storageState()
  await ctx.close()
  return states[role]
}

const results = []
for (const [id, role, url, vps] of pages) {
  if (ONLY && !id.includes(ONLY)) continue
  for (const vp of vps) {
    const ctx = await browser.newContext({
      viewport: VP[vp],
      storageState: await stateFor(role),
      deviceScaleFactor: vp === 'phone' ? 2 : 1,
      colorScheme: 'light',
      // Phones and tablets are touch screens: `pointer: coarse` applies, as on the device.
      hasTouch: vp !== 'desktop',
      isMobile: vp === 'phone',
    })
    const p = await ctx.newPage()
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    try {
      await p.goto(BASE + url, { waitUntil: 'networkidle', timeout: 20000 })
    } catch (e) {
      errors.push('nav: ' + e.message.split('\n')[0])
    }
    await p.waitForTimeout(600)
    const file = `${id}--${vp}.png`
    // Probe before the full-page screenshot: it resizes the viewport and restarts transitions.
    const data = await p.evaluate(probe, vp)
    await p.screenshot({ path: path.join(OUT, file), fullPage: true })
    results.push({ id, role, url, vp, file, finalUrl: p.url().replace(BASE, ''), errors, ...data })
    console.log(
      id,
      vp,
      'small',
      data.smallTargets,
      'unnamed',
      data.unnamedCount,
      'tiny',
      data.tinyCount,
      'ovx',
      data.overflowX,
    )
    await ctx.close()
  }
}

// Dark-mode response + keyboard focus check on two pages.
{
  const ctx = await browser.newContext({
    viewport: VP.desktop,
    storageState: await stateFor('admin'),
    colorScheme: 'dark',
  })
  const p = await ctx.newPage()
  await p.goto(BASE + `/events/${E}?tab=overview`, { waitUntil: 'networkidle' })
  await p.screenshot({ path: path.join(OUT, 'dark-scheme--desktop.png') })
  const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor)
  results.push({ id: 'dark-scheme', bodyBgWhenOsDark: bg })
  // Keyboard: tab 6 times and screenshot focus
  for (let i = 0; i < 6; i++) await p.keyboard.press('Tab')
  await p.emulateMedia({ colorScheme: 'light' })
  const focus = await p.evaluate(() => {
    const el = document.activeElement
    const s = getComputedStyle(el)
    return { el: el.outerHTML.slice(0, 120), outline: s.outline, boxShadow: s.boxShadow }
  })
  await p.screenshot({ path: path.join(OUT, 'keyboard-focus--desktop.png') })
  results.push({ id: 'keyboard-focus', ...focus })
  // Reduced motion: does any CSS respond?
  const rm = await p.evaluate(() => {
    let n = 0
    for (const sh of document.styleSheets) {
      try {
        for (const r of sh.cssRules) if (r.conditionText?.includes('prefers-reduced-motion')) n++
      } catch {}
    }
    return n
  })
  results.push({ id: 'reduced-motion-rules', count: rm })
  await ctx.close()
}

fs.writeFileSync(path.join(OUT, 'probe.json'), JSON.stringify(results, null, 2))
await browser.close()
