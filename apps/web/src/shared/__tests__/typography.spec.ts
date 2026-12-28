// @vitest-environment node
import { expect, it } from 'vitest'

// E1-T03 (docs/design-review/polish-review.md, ANI-75): one typeface. Monospace is kept for
// text people read or edit as code, and for fingerprints; times, totals, category codes and
// program names use Inter (`numeral`, `display-number`, `code-label` in main.css).
const MONO_ALLOWED = [
  // JSON and expression editors, mail template source.
  'modules/rankings/components/RankingConfigEditor.vue',
  'modules/scoring/components/RulesetEditor.vue',
  'modules/scoring/components/ScoringInspector.vue',
  'modules/communication/components/TemplateEditor.vue',
  // Glyph tokens of the visual rule builders.
  'modules/rankings/components/RankingBuilder.vue',
  'modules/scoring/components/RulesetBuilder.vue',
  // Fingerprints (hashes).
  'modules/rankings/views/RankingView.vue',
  'modules/rankings/views/RankingReportView.vue',
  'modules/scoring/views/RulesetsView.vue',
]

it('E1-T03: font-mono is used only for code and fingerprints', () => {
  const sources = import.meta.glob('/src/**/*.vue', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  const offenders = Object.entries(sources)
    .filter(([, text]) => /\bfont-mono\b/.test(String(text)))
    .map(([path]) => path.replace(/^\/src\//, ''))
    .filter((path) => !MONO_ALLOWED.includes(path))
  expect(offenders).toEqual([])
})
