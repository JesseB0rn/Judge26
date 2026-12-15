import { SCHEMA_VERSION, type GradeCriterion, type Group, type RulesetDefinition } from './types'

// WRO 2026 Future Innovators scoring sheets (General Rules, Part 2), M13-03. Judges grade every
// criterion 0 – 10; a grade g gives g ÷ 10 × the criterion's maximum. Each sheet totals 200.

type Row = [id: string, label: string, points: number]

const grade = ([id, label, points]: Row): GradeCriterion => ({
  id,
  label,
  type: 'grade',
  scale: 10,
  points,
})

const section = (id: string, label: string, rows: Row[]): Group => ({
  id,
  label,
  type: 'group',
  aggregate: 'sum',
  children: rows.map(grade),
})

function sheet(project: Row[], robotic: Row[], presentation: Row[]): RulesetDefinition {
  return {
    schemaVersion: SCHEMA_VERSION,
    precision: 1,
    root: {
      id: 'root',
      label: 'Future Innovators',
      type: 'group',
      aggregate: 'sum',
      children: [
        section('project', 'Project & Innovation', project),
        section('robotic', 'Robotic Solution', robotic),
        section('presentation', 'Presentation & Team Spirit', presentation),
      ],
    },
  }
}

const IDEA = 'Idea, Quality & Creativity'
const RESEARCH = 'Research & Report'
const KEY = 'Key Innovation & Slogan'
const SOCIAL = 'Social Impact & Need'
const ENTREPRENEURSHIP =
  'Extra element of entrepreneurship (cost structure, revenue stream, key resources, partners)'
const ROBOTIC = 'Robotic Solution'
const ENGINEERING = 'Meaningful use of engineering concepts'
const CODE = 'Code Efficiency & Software Automation'
const DEMO = 'Demonstration of Robotic Solution'
const BOOTH = 'Presentation & Project booth'
const TECH = 'Technical Understanding & Quick Thinking'
const SPIRIT = 'Team Spirit'

export const FI_2026_ELEMENTARY = sheet(
  [
    ['idea', IDEA, 30],
    ['research', RESEARCH, 15],
    ['usage', 'Usage of the idea', 15],
    ['key', KEY, 10],
  ],
  [
    ['robotic_solution', ROBOTIC, 30],
    ['engineering', ENGINEERING, 10],
    ['code', CODE, 10],
    ['demonstration', DEMO, 15],
  ],
  [
    ['booth', BOOTH, 30],
    ['technical', TECH, 15],
    ['spirit', SPIRIT, 20],
  ],
)

export const FI_2026_JUNIOR = sheet(
  [
    ['idea', IDEA, 30],
    ['research', RESEARCH, 15],
    ['social', SOCIAL, 10],
    ['key', KEY, 10],
    ['entrepreneurship', ENTREPRENEURSHIP, 10],
  ],
  [
    ['robotic_solution', ROBOTIC, 30],
    ['engineering', ENGINEERING, 15],
    ['code', CODE, 10],
    ['demonstration', DEMO, 15],
  ],
  [
    ['booth', BOOTH, 25],
    ['technical', TECH, 15],
    ['spirit', SPIRIT, 15],
  ],
)

export const FI_2026_SENIOR = sheet(
  [
    ['idea', IDEA, 20],
    ['research', RESEARCH, 15],
    ['social', SOCIAL, 10],
    ['key', KEY, 10],
    ['entrepreneurship', ENTREPRENEURSHIP, 10],
    ['next_steps', 'Next Steps & Prototype Development', 10],
  ],
  [
    ['robotic_solution', ROBOTIC, 30],
    ['engineering', ENGINEERING, 15],
    ['code', CODE, 10],
    ['demonstration', DEMO, 15],
  ],
  [
    ['booth', BOOTH, 25],
    ['technical', TECH, 15],
    ['spirit', SPIRIT, 15],
  ],
)

/** The 2026 sheets by age group. */
export const FI_2026_RUBRICS = {
  elementary: FI_2026_ELEMENTARY,
  junior: FI_2026_JUNIOR,
  senior: FI_2026_SENIOR,
} as const
