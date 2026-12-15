import { describe, expect, it } from 'vitest'
import { pageTitle } from '../composables/useDocumentTitle'

// D1-08 (docs/design-review/design-review.md, ANI-07): every page has its own document title.

function dom(html: string) {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

describe('pageTitle', () => {
  it('names a plain page by its heading', () => {
    expect(pageTitle(dom('<main><h1> Sign  in </h1></main>'), 'Judge26')).toBe('Sign in · Judge26')
  })

  it('puts the current event section before the event name', () => {
    const root = dom(`
      <h1>WRO Demo Final 2026</h1>
      <nav data-testid="event-nav">
        <a href="#">Overview</a><a href="#" aria-current="page">Planner</a>
      </nav>`)
    expect(pageTitle(root, 'Judge26')).toBe('Planner · WRO Demo Final 2026 · Judge26')
  })

  it('does not repeat a part and falls back to the app name', () => {
    expect(pageTitle(dom('<h1>Judge26</h1>'), 'Judge26')).toBe('Judge26')
    expect(pageTitle(dom('<p>Loading…</p>'), 'Judge26')).toBe('Judge26')
  })
})
