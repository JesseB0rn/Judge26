import type { Component } from 'vue'

/**
 * Generic block diagram model: blocks with ordered inputs on the left, one output on the right
 * and an optional condition input on top, connected by wires. The scoring and ranking builders map their formats onto this model.
 */

/** Colour family of a block or wire, by the kind of value it carries (tones.css). */
export type Tone =
  'boolean' | 'number' | 'select' | 'group' | 'round' | 'calc' | 'sink' | 'condition'

/** How a definition is shown: as a diagram, as a list or as its JSON text. */
export type EditorMode = 'visual' | 'list' | 'json'

/** Phones start with the list: a diagram that fits them is too small to read. */
export const defaultEditorMode = (): EditorMode =>
  window.matchMedia?.('(max-width: 639px)').matches ? 'list' : 'visual'

export type Shape = 'control' | 'function' | 'indicator'

export interface DiagramPort {
  id: string
  label?: string
  /** An empty terminal: dropping a wire here appends a new connection. */
  spare?: boolean
}

export interface DiagramNode {
  id: string
  x: number
  y: number
  shape: Shape
  tone: Tone
  icon: Component
  title: string
  subtitle?: string
  inputs: DiagramPort[]
  output: boolean
  /** Has an enable (condition) terminal on top. */
  enable?: boolean
  /** What is special about the block, in words, e.g. "Required", "Only if Tower is Built". */
  badges?: string[]
  /** Subtracts its value. */
  negated?: boolean
  /** Inactive in the current probe values (greyed out). */
  inactive?: boolean
  /** Probe value shown on the output, e.g. "15". */
  probe?: string
  /** Validation messages for this block. */
  errors?: string[]
}

export interface DiagramWire {
  id: string
  from: string
  to: string
  /** Input port id on the target, or "enable". */
  port: string
  tone: Tone
  dashed?: boolean
  error?: boolean
}

export const NODE_WIDTH = 220
export const HEADER_HEIGHT = 52
export const PORT_HEIGHT = 24
/** Height of the line of badges at the bottom of a block. */
export const FOOTER_HEIGHT = 24
/** Outputs sit beside the title, so a wire visibly leaves the block it is named after. */
export const OUTPUT_Y = HEADER_HEIGHT / 2

export function nodeHeight(node: Pick<DiagramNode, 'inputs' | 'badges'>) {
  const inputs = node.inputs.length ? node.inputs.length * PORT_HEIGHT + 6 : 0
  return HEADER_HEIGHT + inputs + (node.badges?.length ? FOOTER_HEIGHT : 0)
}

export function inputPoint(node: DiagramNode, portId: string) {
  if (portId === 'enable') return { x: node.x + NODE_WIDTH / 2, y: node.y }
  const index = Math.max(
    0,
    node.inputs.findIndex((p) => p.id === portId),
  )
  return { x: node.x, y: node.y + HEADER_HEIGHT + PORT_HEIGHT * (index + 0.5) }
}

export function outputPoint(node: DiagramNode) {
  return { x: node.x + NODE_WIDTH, y: node.y + OUTPUT_Y }
}

type Point = { x: number; y: number }

/** An SVG path through `points` (horizontal and vertical segments) with rounded corners. */
export function roundedPath(points: Point[], radius = 10): string {
  // Without repeated points every corner has two real sides.
  const list = points.filter((p, i) => !i || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y)
  const [first] = list
  if (!first) return ''
  let d = `M${first.x},${first.y}`
  for (let i = 1; i < list.length; i++) {
    const p = list[i]!
    const before = list[i - 1]!
    const after = list[i + 1]
    if (!after) {
      d += ` L${p.x},${p.y}`
      continue
    }
    const inLength = Math.abs(p.x - before.x) + Math.abs(p.y - before.y)
    const outLength = Math.abs(after.x - p.x) + Math.abs(after.y - p.y)
    const r = Math.min(radius, inLength / 2, outLength / 2)
    const from = {
      x: p.x - Math.sign(p.x - before.x) * r,
      y: p.y - Math.sign(p.y - before.y) * r,
    }
    const to = { x: p.x + Math.sign(after.x - p.x) * r, y: p.y + Math.sign(after.y - p.y) * r }
    d += ` L${from.x},${from.y} Q${p.x},${p.y} ${to.x},${to.y}`
  }
  return d
}

/**
 * Wire path from an output to an input or condition input. `lane` gives every wire entering a
 * column its own vertical segment, so wires never overlap and stay traceable.
 */
export function wirePath(from: Point, to: Point, enable = false, lane = 0, spacing = 7): string {
  const stub = 14
  if (enable) {
    const above = to.y - stub
    const x = from.x + stub
    return roundedPath([from, { x, y: from.y }, { x, y: above }, { x: to.x, y: above }, to])
  }
  if (to.x - from.x >= stub * 2) {
    const x = Math.max(from.x + stub, to.x - 18 - lane * spacing)
    return roundedPath([from, { x, y: from.y }, { x, y: to.y }, to])
  }
  // Backwards wire: route around between the two blocks.
  const midY = Math.round((from.y + to.y) / 2)
  return roundedPath([
    from,
    { x: from.x + stub, y: from.y },
    { x: from.x + stub, y: midY },
    { x: to.x - stub, y: midY },
    { x: to.x - stub, y: to.y },
    to,
  ])
}

/** Shortens `text` to about `width` pixels of 13 px Inter (SVG text does not wrap or clip). */
export function clip(text: string, width: number, bold = false) {
  const max = Math.max(1, Math.floor(width / (bold ? 7.4 : 6.5)))
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** Places blocks on a grid: `columns[c]` lists node ids top to bottom. */
export function gridLayout(
  columns: string[][],
  heights: Map<string, number>,
  options: { columnGap?: number; rowGap?: number; centres?: Map<string, number> } = {},
) {
  const columnGap = options.columnGap ?? 76
  const rowGap = options.rowGap ?? 18
  const positions = new Map<string, { x: number; y: number }>()
  columns.forEach((ids, c) => {
    let y = 0
    for (const id of ids) {
      const h = heights.get(id) ?? 80
      const wanted = options.centres?.get(id)
      const top = wanted === undefined ? y : Math.max(y, Math.round(wanted - h / 2))
      positions.set(id, { x: c * (NODE_WIDTH + columnGap), y: top })
      y = top + h + rowGap
    }
  })
  return positions
}

/** A row of the list view: the block with this id, its place in the tree, what it is made of. */
export interface OutlineRow {
  id: string
  depth: number
  /** Heading shown above this row. */
  section?: string
  /** Further lines, e.g. the ranking keys in order. */
  details?: string[]
}

/** A hint about something valid but probably not intended. */
export interface BuilderHint {
  text: string
  /** The block to show. */
  block?: string
}
