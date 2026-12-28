// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** E4-01 (ANI-81): the app installs with its own icon, and the browser bar matches the page. */
const root = resolve(__dirname, '../../..')
const read = (path: string) => readFileSync(resolve(root, path), 'utf8')

describe('app identity', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
    display: string
    icons: { src: string; sizes: string; purpose: string }[]
  }

  it('has a manifest with an installable icon set, every file present', () => {
    expect(manifest.display).toBe('standalone')
    const sizes = manifest.icons.map((i) => `${i.sizes}/${i.purpose}`)
    expect(sizes).toEqual(
      expect.arrayContaining(['192x192/any', '512x512/any', '512x512/maskable']),
    )
    for (const icon of manifest.icons)
      expect(existsSync(resolve(root, 'public', icon.src.slice(1)))).toBe(true)
  })

  it('links the manifest, icons and a theme colour per appearance', () => {
    const html = read('index.html')
    for (const href of ['/manifest.webmanifest', '/icon.svg', '/apple-touch-icon.png'])
      expect(html).toContain(`href="${href}"`)
    expect(html).toMatch(
      /theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: light\)"/,
    )
    expect(html).toMatch(
      /theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: dark\)"/,
    )
  })
})
