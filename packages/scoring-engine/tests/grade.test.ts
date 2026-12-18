import { describe, expect, it } from 'vitest'
import {
  FI_2026_RUBRICS,
  compileRuleset,
  evaluate,
  validateRuleset,
  type RulesetDefinition,
} from '../src'

// M13-01, M13-03: grade criteria and the Future Innovators rubrics.
const rubric = (points: number, scale?: number): RulesetDefinition => ({
  schemaVersion: 1,
  precision: 1,
  root: {
    id: 'root',
    label: 'Sheet',
    type: 'group',
    aggregate: 'sum',
    children: [
      {
        id: 'idea',
        label: 'Idea',
        type: 'grade',
        points,
        ...(scale !== undefined ? { scale } : {}),
        required: true,
      },
    ],
  },
})

describe('grade criterion (M13-01)', () => {
  it('M13-T01: grade ÷ scale × maximum points', () => {
    expect(evaluate(compileRuleset(rubric(30)), { idea: 5 }).total).toBe(15)
    expect(evaluate(compileRuleset(rubric(20)), { idea: 10 }).total).toBe(20)
    expect(evaluate(compileRuleset(rubric(15)), { idea: 7 }).total).toBe(10.5)
    expect(evaluate(compileRuleset(rubric(30, 5)), { idea: 4 }).total).toBe(24)
    const explanation = evaluate(compileRuleset(rubric(30)), { idea: 5 }).explanation.children![0]!
    expect(explanation.formula).toBe('5 / 10 × 30 = 15')
  })

  it('M13-T02: grades outside 0 – 10 or with decimals are refused', () => {
    const ruleset = compileRuleset(rubric(30))
    for (const value of [11, -1, 5.5, '5']) {
      const result = evaluate(ruleset, { idea: value as number }, { mode: 'final' })
      expect(result.valid).toBe(false)
      expect(result.issues[0]!.code).toBe('invalid_grade')
    }
  })

  it('validates the scale and the points', () => {
    const bad = rubric(-5, 0)
    const codes = validateRuleset(bad).issues.map((i) => `${i.path}:${i.code}`)
    expect(codes).toEqual(
      expect.arrayContaining([
        '$.root.children[0].points:negative_value',
        '$.root.children[0].scale:invalid_range',
      ]),
    )
  })
})

describe('Future Innovators 2026 rubrics (M13-03)', () => {
  it.each(Object.entries(FI_2026_RUBRICS))(
    'M13-T03: %s, all grades 10, is 200 points; all 0 is 0',
    (_, definition) => {
      const ruleset = compileRuleset(definition)
      const ids = [...ruleset.nodes.values()].filter((n) => n.type === 'grade').map((n) => n.id)
      const all = (g: number) => Object.fromEntries(ids.map((id) => [id, g]))
      expect(evaluate(ruleset, all(10), { mode: 'final' }).total).toBe(200)
      expect(evaluate(ruleset, all(0), { mode: 'final' }).total).toBe(0)
    },
  )

  it('M15-03: judging sheets need every grade, whatever the ruleset requires', () => {
    const ruleset = compileRuleset(FI_2026_RUBRICS.elementary)
    const partial = { idea: 8, research: 5, booth: 7 }
    expect(evaluate(ruleset, partial, { mode: 'final' }).valid).toBe(true)
    const strict = evaluate(ruleset, partial, { mode: 'final', requireGrades: true })
    expect(strict.issues).toHaveLength(8)
    expect(strict.issues[0]).toMatchObject({ nodeId: 'usage', code: 'required' })
    expect(evaluate(ruleset, partial, { mode: 'draft', requireGrades: true }).valid).toBe(true)
  })

  it('section totals follow the age group (Part 2)', () => {
    const sections = (d: RulesetDefinition) =>
      d.root.children.map((s) =>
        s.type === 'group'
          ? s.children.reduce((sum, c) => sum + (c.type === 'grade' ? c.points : 0), 0)
          : 0,
      )
    expect(sections(FI_2026_RUBRICS.elementary)).toEqual([70, 65, 65])
    expect(sections(FI_2026_RUBRICS.junior)).toEqual([75, 70, 55])
    expect(sections(FI_2026_RUBRICS.senior)).toEqual([75, 70, 55])
  })
})
