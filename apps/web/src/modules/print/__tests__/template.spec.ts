import { describe, expect, it } from 'vitest'
import {
  defaultTemplate,
  fillTemplate,
  pageDocument,
  PLACEHOLDERS,
  templateFilename,
} from '../template'

describe('print template', () => {
  it('fills placeholders as escaped text and keeps unknown ones', () => {
    const out = fillTemplate('<h1 title="{{team.name}}">{{ team.name }}</h1>{{nope}}', {
      'team.name': '<b>"A&B"</b>',
    })
    expect(out).toBe(
      '<h1 title="&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;">&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;</h1>{{nope}}',
    )
  })

  it('removes scripts, frames and meta refreshes and puts the policy first', () => {
    const doc = pageDocument(
      '<html><head><meta http-equiv="refresh" content="0;url=https://x"><style>p{}</style></head>' +
        '<body><script>alert(1)</script><iframe src="https://x"></iframe><p>ok</p></body></html>',
    )
    expect(doc).not.toMatch(/<script|<iframe|refresh/)
    expect(doc).toContain('<p>ok</p>')
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf('p{}'))
    expect(pageDocument('<p>fragment</p>')).toContain('<body><p>fragment</p></body>')
  })

  it('the default template uses the documented placeholders', () => {
    const used = [...defaultTemplate.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1])
    expect(used.length).toBeGreaterThan(0)
    for (const name of used) expect(PLACEHOLDERS).toContain(name)
    expect(templateFilename('WRO Final 2026')).toBe('wro-final-2026-print-template.html')
  })
})
