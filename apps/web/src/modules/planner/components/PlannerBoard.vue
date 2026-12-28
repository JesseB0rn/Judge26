<script setup lang="ts">
import { glide, scrollBehavior } from '@/shared/motion'
import { t } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { AlertTriangleIcon, EyeOffIcon, GripVerticalIcon, PencilIcon } from '@lucide/vue'
import { formatDay } from '@/shared/format'
import { beginDrag, endDrag } from '@/shared/dragSelection'
import { localDate } from '@/modules/live/lib'
import {
  axisRange,
  blockClasses,
  coverageCount,
  clamp,
  clampStart,
  DAY_MINUTES,
  dayName,
  formatTime,
  issuesByItem,
  layoutDay,
  MIN_DRAG_MINUTES,
  PHASE_CLASSES,
  PHASE_LABELS,
  PHASE_SHORT,
  placedRanges,
  refKey,
  snap,
  SNAP_MINUTES,
  timeRange,
  toMinutes,
  unplacedPhases,
  type LayoutItem,
  issueText,
} from '../lib'
import type {
  Coverage,
  CreateRequest,
  ItemRef,
  MoveRequest,
  PlannerBlock,
  GridColumn,
  PlannerData,
  PlannerDay,
  PlannerPhase,
} from '../types'
import { fitText } from '../fitText'

/**
 * The planner grid (M4-14-05): all days next to one another, one column per category, rows are
 * time of day. Editors move blocks by drag (or keyboard), resize them at the lower edge, create
 * blocks by double-clicking empty space or dragging across it (over several columns: one block
 * covering all of them, M10-22/M10-23), place phases from the tray and edit a day's times from
 * its header (M10-21). The parent stores the changes.
 */
const props = withDefaults(
  defineProps<{
    data: PlannerData
    days: PlannerDay[]
    /** Categories, then custom columns (M4-14-33). */
    columns: GridColumn[]
    editable?: boolean
    /** Key of the selected item ("phase:<id>"). */
    selected?: string
    /** Moving a phase also moves the round's later phases (M4-14-11). */
    moveLater?: boolean
    /** Pixels per minute on screen. */
    scale?: number
    /** Limit the height of the scroll area (off for TV and print). */
    contained?: boolean
    /** Printable page area in CSS px while printing: each day fills one page (M4-14-31). */
    print?: { width: number; height: number } | null
    /** Heading repeated on every printed page, e.g. the event and venue. */
    printTitle?: string
    printSubtitle?: string
    /** Remembers adjusted column widths in this browser under this key, e.g. the event id. */
    storageKey?: string
  }>(),
  {
    editable: false,
    selected: '',
    moveLater: false,
    scale: 1.6,
    contained: true,
    print: null,
    printTitle: '',
    printSubtitle: '',
    storageKey: '',
  },
)

const emit = defineEmits<{
  open: [ref: ItemRef]
  move: [request: MoveRequest]
  resize: [ref: ItemRef, duration: number]
  create: [request: CreateRequest]
  editDay: [day: PlannerDay]
}>()

const COL_W = 168
const COL_MIN = 48
const COL_MAX = 640
const AXIS_W = 56
const HEADER_H = 60
const PRINT_AXIS_W = 40
const PRINT_TITLE_H = 32
/** Slack so rounding never pushes a day onto a second page. */
const PRINT_SLACK = 6

const rounds = computed(() => new Map(props.data.rounds.map((r) => [r.id, r])))
const phases = computed(() => new Map(props.data.phases.map((p) => [p.id, p])))
const blocks = computed(() => new Map(props.data.blocks.map((b) => [b.id, b])))
const columnIds = computed(() => props.columns.map((c) => c.id))
const issues = computed(() => issuesByItem(props.data.issues))
const axis = computed(() => axisRange(props.days, placedRanges(props.data)))
const hours = computed(() => {
  const list: number[] = []
  for (let m = axis.value.start; m <= axis.value.end; m += 60) list.push(m)
  return list
})
const layouts = computed(() => {
  const map: Record<string, LayoutItem[]> = {}
  for (const day of props.days) map[day.id] = layoutDay(day.id, columnIds.value, props.data)
  return map
})
const tray = computed(() => (props.editable ? unplacedPhases(props.data) : []))
/**
 * D4-05 (ANI-34): unplaced phases under their category, so three "R1 Check" rows of three
 * categories can be told apart. Categories in the board's order.
 */
const trayGroups = computed(() => {
  const byCategory = new Map<string, typeof tray.value>()
  for (const phase of tray.value) {
    const category = rounds.value.get(phase.round)?.category ?? ''
    byCategory.set(category, [...(byCategory.get(category) ?? []), phase])
  }
  const order = props.data.categories.map((c) => c.id)
  return [...byCategory]
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([id, phases]) => ({ category: props.data.categories.find((c) => c.id === id), phases }))
})

// --- Column widths: adjustable, remembered per browser --------------------------------

const storageName = computed(() =>
  props.storageKey ? `judge26.planner.columnWidths.${props.storageKey}` : '',
)
function loadWidths(): Record<string, number> {
  try {
    const raw = storageName.value && localStorage.getItem(storageName.value)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {}
  } catch {
    return {}
  }
}
const widths = ref<Record<string, number>>(loadWidths())
watch(storageName, () => (widths.value = loadWidths()))
function saveWidths() {
  try {
    if (storageName.value) localStorage.setItem(storageName.value, JSON.stringify(widths.value))
  } catch {
    // Storage blocked: the widths last for this page only.
  }
}
const widthOf = (id: string) => clamp(widths.value[id] ?? COL_W, COL_MIN, COL_MAX)
function setWidth(id: string, width: number | undefined) {
  const next = { ...widths.value }
  if (width === undefined) delete next[id]
  else next[id] = Math.round(clamp(width, COL_MIN, COL_MAX))
  widths.value = next
}

// --- Geometry: screen, or one day per printed page (M4-14-31) ----------------------

/**
 * E3-03 (ANI-74): the narrowest a lane may get on screen. Items side by side in one column share
 * its width; below this a title like "Registration" would break mid-word (browsers do not
 * hyphenate capitalised words), so the column grows instead.
 */
const LANE_MIN = 96
/** The most lanes an item of each column shares, over all days. */
const lanesOf = computed(() => {
  const most: number[] = props.columns.map(() => 1)
  for (const items of Object.values(layouts.value))
    for (const item of items)
      if (item.span === 1 && item.col < most.length)
        most[item.col] = Math.max(most[item.col]!, item.lanes)
  return most
})

const geometry = computed(() => {
  const screen = props.columns.map((c, i) =>
    Math.max(widthOf(c.id), (lanesOf.value[i] ?? 1) * LANE_MIN),
  )
  const page = props.print
  if (!page) return { ppm: props.scale, cols: screen, gap: 2 }
  // Columns keep their proportions and fill the page width; the day fills the page height.
  const total = screen.reduce((a, b) => a + b, 0) || 1
  const factor = (page.width - PRINT_AXIS_W - PRINT_SLACK) / total
  const minutes = Math.max(60, axis.value.end - axis.value.start)
  const titleH = props.printTitle ? PRINT_TITLE_H : 0
  return {
    ppm: Math.max(0.2, (page.height - titleH - HEADER_H - PRINT_SLACK) / minutes),
    cols: screen.map((w) => w * factor),
    gap: 1,
  }
})
const colLefts = computed(() => {
  const lefts = [0]
  for (const w of geometry.value.cols) lefts.push(lefts[lefts.length - 1]! + w)
  return lefts
})
const gridWidth = computed(() => Math.max(COL_W, colLefts.value[colLefts.value.length - 1]!))
const px = (value: number) => `${value}px`

const y = (minutes: number) => px((minutes - axis.value.start) * geometry.value.ppm)
const h = (minutes: number) => px(minutes * geometry.value.ppm)

function itemStyle(item: { col: number; span: number; lane: number; lanes: number }) {
  const lefts = colLefts.value
  const start = lefts[Math.min(item.col, lefts.length - 1)] ?? 0
  const end = lefts[Math.min(item.col + item.span, lefts.length - 1)] ?? start + COL_W
  const lane = (end - start) / item.lanes
  const gap = geometry.value.gap
  return {
    left: px(start + lane * item.lane + gap),
    width: px(Math.max(2, lane - 2 * gap)),
  }
}

// --- Fitting text into small cells -----------------------------------------------------

const scroller = ref<HTMLElement>()
function fit() {
  const el = scroller.value
  if (el) fitText(el.querySelectorAll<HTMLElement>('[data-fit]'))
}
watch([layouts, geometry, () => props.columns], fit, { flush: 'post' })
/**
 * Blocks glide to their new place, whoever moved them: a drop, Undo, "move later items too" or
 * someone else. Measured against the scrolled grid, so the page around it may shift.
 */
let dropped = ''
let places = new Map<string, { x: number; y: number }>()
function measureItems() {
  const grid = scroller.value
  const found = new Map<string, { x: number; y: number; el: HTMLElement }>()
  if (!grid) return found
  const origin = grid.getBoundingClientRect()
  for (const el of grid.querySelectorAll<HTMLElement>('[data-item]')) {
    const box = el.getBoundingClientRect()
    found.set(el.dataset.item!, { x: box.x - origin.x, y: box.y - origin.y, el })
  }
  // A block that was just dropped comes from where it was let go.
  const shown = grid.querySelector('[data-testid=planner-preview]')?.getBoundingClientRect()
  for (const [key, place] of found)
    if (shown && dropped && key.startsWith(dropped)) {
      place.x = shown.x - origin.x
      place.y = shown.y - origin.y
    }
  dropped = ''
  return found
}
watch(layouts, () => (places = measureItems()), { flush: 'pre' })
watch(
  layouts,
  () => {
    const before = places
    for (const el of scroller.value?.querySelectorAll<HTMLElement>('[data-item]') ?? [])
      for (const running of el.getAnimations?.() ?? []) running.cancel()
    for (const [key, now] of measureItems()) {
      const was = before.get(key)
      if (was) glide(now.el, was.x - now.x, was.y - now.y)
    }
  },
  { flush: 'post' },
)
onMounted(() => {
  fit()
  void document.fonts?.ready.then(fit)
})

// --- Resizing columns ------------------------------------------------------------------

let resizing: { id: string; startX: number; width: number } | null = null
function onColDown(event: PointerEvent, column: GridColumn) {
  if (event.button !== 0) return
  resizing = { id: column.id, startX: event.clientX, width: widthOf(column.id) }
  window.addEventListener('pointermove', onColMove)
  window.addEventListener('pointerup', onColUp)
  window.addEventListener('pointercancel', onColUp)
  beginDrag()
}
function onColMove(event: PointerEvent) {
  if (resizing) setWidth(resizing.id, resizing.width + event.clientX - resizing.startX)
}
function onColUp() {
  if (resizing) {
    saveWidths()
    endDrag()
  }
  resizing = null
  window.removeEventListener('pointermove', onColMove)
  window.removeEventListener('pointerup', onColUp)
  window.removeEventListener('pointercancel', onColUp)
}
onBeforeUnmount(onColUp)
function onColKey(event: KeyboardEvent, column: GridColumn) {
  const step = event.shiftKey ? 48 : 16
  if (event.key === 'ArrowLeft') setWidth(column.id, widthOf(column.id) - step)
  else if (event.key === 'ArrowRight') setWidth(column.id, widthOf(column.id) + step)
  else if (event.key === 'Home' || event.key === 'Delete') setWidth(column.id, undefined)
  else return
  event.preventDefault()
  saveWidths()
}
function resetCol(column: GridColumn) {
  setWidth(column.id, undefined)
  saveWidths()
}

// --- Item details -------------------------------------------------------------

interface ItemView {
  title: string
  subtitle: string
  time: string
  classes: string
  round?: string
  internal?: boolean
}

function view(ref: ItemRef): ItemView | null {
  if (ref.kind === 'phase') {
    const phase = phases.value.get(ref.id)
    const round = phase && rounds.value.get(phase.round)
    if (!phase || !round) return null
    return {
      title: `${round.key} · ${PHASE_SHORT[phase.phase]}`,
      subtitle: round.name,
      time: timeRange(phase.starts_at, phase.duration_minutes),
      classes: PHASE_CLASSES[phase.phase],
      round: round.id,
    }
  }
  const block = blocks.value.get(ref.id)
  if (!block) return null
  return {
    title: block.title,
    subtitle: [block.place, block.responsibility].filter(Boolean).join(' · '),
    time: timeRange(block.starts_at, block.duration_minutes),
    classes: blockClasses(block.color),
    internal: !block.public,
  }
}

function describe(ref: ItemRef): string {
  const v = view(ref)
  if (!v) return ''
  const lines = [v.title, v.subtitle, v.time]
  if (ref.kind === 'phase') {
    const phase = phases.value.get(ref.id)
    if (phase) lines[0] = `${v.title} (${PHASE_LABELS[phase.phase]})`
  }
  if (v.internal && props.data.internal) lines.push(t('planner.internal'))
  for (const issue of issues.value[refKey(ref)] ?? []) lines.push(`⚠ ${issueText(issue)}`)
  return lines.filter(Boolean).join('\n')
}

const hoveredRound = ref<string>()

// --- Now indicator (M4-14-10) -----------------------------------------------

const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 30_000)))
onBeforeUnmount(() => clock && clearInterval(clock))
const nowMinutes = computed(() => now.value.getHours() * 60 + now.value.getMinutes())
const isToday = (day: PlannerDay) => day.date === localDate(now.value)

// --- Geometry ----------------------------------------------------------------

const bodies = new Map<string, HTMLElement>()
function setBody(dayId: string, el: unknown) {
  if (el instanceof HTMLElement) bodies.set(dayId, el)
  else bodies.delete(dayId)
}

interface Hit {
  day: string
  col: number
  minute: number
}

/** Day, column and minute under the pointer; the nearest day if between days. */
function hit(clientX: number, clientY: number): Hit | null {
  let best: { day: string; rect: DOMRect; distance: number } | null = null
  for (const day of props.days) {
    const el = bodies.get(day.id)
    if (!el) continue
    const rect = el.getBoundingClientRect()
    const distance =
      clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0
    if (!best || distance < best.distance) best = { day: day.id, rect, distance }
  }
  if (!best || best.distance > COL_W / 2) return null
  const x = clientX - best.rect.left
  let col = 0
  while (col < props.columns.length - 1 && x >= colLefts.value[col + 1]!) col++
  return {
    day: best.day,
    col,
    minute: axis.value.start + (clientY - best.rect.top) / geometry.value.ppm,
  }
}

// --- Dragging (M4-14-11, M4-14-12, M4-14-15) ----------------------------------

type DragMode = 'move' | 'resize' | 'create' | 'place'

interface Drag {
  mode: DragMode
  ref?: ItemRef
  startX: number
  startY: number
  active: boolean
  /** Pointer minute minus item start when grabbed. */
  grab: number
  duration: number
  start: number
  day: string
  col: number
  span: number
  /** A custom block in exactly one column may change column. */
  freeColumn: boolean
  /** Fixed column (category id) of phases. */
  category?: string
  /** Auto-scroll starts once the pointer was well inside the grid (not when entering it). */
  armed?: boolean
}

interface Preview {
  day: string
  col: number
  span: number
  start: number
  end: number
  label: string
}

const drag = ref<Drag | null>(null)
const preview = ref<Preview | null>(null)
const draggingKey = computed(() =>
  drag.value?.active && drag.value.ref ? refKey(drag.value.ref) : '',
)

function itemGeometry(ref: ItemRef, item?: LayoutItem) {
  const record: PlannerPhase | PlannerBlock | undefined =
    ref.kind === 'phase' ? phases.value.get(ref.id) : blocks.value.get(ref.id)
  if (!record) return null
  const block = ref.kind === 'block' ? (record as PlannerBlock) : null
  const phase = ref.kind === 'phase' ? (record as PlannerPhase) : null
  const category = phase ? rounds.value.get(phase.round)?.category : undefined
  return {
    record,
    start: toMinutes(record.starts_at) ?? axis.value.start,
    duration: record.duration_minutes,
    day: record.day,
    col: item?.col ?? (category ? columnIds.value.indexOf(category) : 0),
    span: item?.span ?? 1,
    freeColumn: !!block && coverageCount(block) === 1,
    category,
  }
}

function begin(event: PointerEvent, state: Omit<Drag, 'startX' | 'startY' | 'active'>) {
  if (event.button !== 0) return
  drag.value = { ...state, startX: event.clientX, startY: event.clientY, active: false }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', cancel)
}

function onItemDown(event: PointerEvent, item: LayoutItem) {
  if (!props.editable) return
  const g = itemGeometry(item.ref, item)
  if (!g) return
  const target = hit(event.clientX, event.clientY)
  begin(event, {
    mode: 'move',
    ref: item.ref,
    grab: target ? target.minute - g.start : 0,
    duration: g.duration,
    start: g.start,
    day: g.day,
    col: g.col,
    span: g.span,
    freeColumn: g.freeColumn,
    category: g.category,
  })
}

function onResizeDown(event: PointerEvent, item: LayoutItem) {
  if (!props.editable) return
  const g = itemGeometry(item.ref, item)
  if (!g) return
  begin(event, {
    mode: 'resize',
    ref: item.ref,
    grab: 0,
    duration: g.duration,
    start: g.start,
    day: g.day,
    col: item.col,
    span: item.span,
    freeColumn: false,
  })
}

function onBodyDown(event: PointerEvent, day: PlannerDay) {
  if (!props.editable || (event.target as HTMLElement).closest('[data-item]')) return
  const target = hit(event.clientX, event.clientY)
  if (!target) return
  const start = clampStart(Math.floor(target.minute / SNAP_MINUTES) * SNAP_MINUTES, 15)
  begin(event, {
    mode: 'create',
    grab: 0,
    duration: 0,
    start,
    day: day.id,
    col: target.col,
    span: 1,
    freeColumn: false,
  })
}

function onTrayDown(event: PointerEvent, phase: PlannerPhase) {
  const category = rounds.value.get(phase.round)?.category
  begin(event, {
    mode: 'place',
    ref: { kind: 'phase', id: phase.id },
    grab: 0,
    duration: phase.duration_minutes,
    start: 0,
    day: '',
    col: category ? columnIds.value.indexOf(category) : -1,
    span: 1,
    freeColumn: false,
    category,
  })
}

function autoScroll(event: PointerEvent) {
  const el = scroller.value
  if (!el || !props.contained) return
  // Only the part of the grid inside the window counts as its edge.
  const rect = el.getBoundingClientRect()
  const left = Math.max(rect.left, 0)
  const right = Math.min(rect.right, window.innerWidth)
  const top = Math.max(rect.top, 0)
  const bottom = Math.min(rect.bottom, window.innerHeight)
  const edge = 32
  const inside =
    event.clientX > left + edge &&
    event.clientX < right - edge &&
    event.clientY > top + edge &&
    event.clientY < bottom - edge
  const d = drag.value
  if (!d) return
  if (inside) d.armed = true
  if (!d.armed || inside) return
  if (event.clientX < left + edge) el.scrollLeft -= 12
  else if (event.clientX > right - edge) el.scrollLeft += 12
  if (event.clientY < top + edge) el.scrollTop -= 12
  else if (event.clientY > bottom - edge) el.scrollTop += 12
}

function onMove(event: PointerEvent) {
  const d = drag.value
  if (!d) return
  if (!d.active) {
    if (Math.hypot(event.clientX - d.startX, event.clientY - d.startY) < 4) return
    d.active = true
    beginDrag()
  }
  autoScroll(event)
  const target = hit(event.clientX, event.clientY)
  if (d.mode === 'resize') {
    if (!target) return
    const end = clamp(snap(target.minute), d.start + MIN_DRAG_MINUTES, DAY_MINUTES)
    preview.value = {
      day: d.day,
      col: d.col,
      span: d.span,
      start: d.start,
      end,
      label: `${formatTime(d.start)}–${formatTime(end)} · ${end - d.start} min`,
    }
    return
  }
  if (d.mode === 'create') {
    if (!target) return
    const current = clamp(snap(target.minute), 0, DAY_MINUTES)
    const start = Math.min(d.start, current)
    const end = Math.max(d.start + SNAP_MINUTES, current)
    // Across columns: one block covering every column from the first to the last (M10-22).
    const col = target.day === d.day ? Math.min(d.col, target.col) : d.col
    const span = target.day === d.day ? Math.abs(target.col - d.col) + 1 : 1
    preview.value = {
      day: d.day,
      col,
      span,
      start,
      end,
      label: `${formatTime(start)}–${formatTime(end)}${span > 1 ? ` · ${t('planner.board.columnsCount', { count: span })}` : ''}`,
    }
    return
  }
  // move / place
  if (!target || (d.mode === 'place' && d.col < 0)) {
    preview.value = null
    return
  }
  const start = clampStart(snap(target.minute - d.grab), d.duration)
  const col = d.freeColumn ? target.col : d.col
  if (col < 0) return
  preview.value = {
    day: target.day,
    col,
    span: d.span,
    start,
    end: start + d.duration,
    label: `${formatTime(start)}–${formatTime(start + d.duration)}`,
  }
}

function finish() {
  if (drag.value?.active) endDrag()
  drag.value = null
  preview.value = null
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', cancel)
}

function cancel() {
  finish()
}

function onUp(event: PointerEvent) {
  const d = drag.value
  const p = preview.value
  if (d?.active && d.mode === 'move' && d.ref) dropped = refKey(d.ref)
  finish()
  if (!d) return
  if (!d.active) {
    if (d.ref && (d.mode === 'move' || d.mode === 'place')) emit('open', d.ref)
    // A single click on empty space does nothing; a double click opens the dialog (M10-23).
    return
  }
  if (!p) return
  if (d.mode === 'create') {
    emit('create', {
      day: p.day,
      coverage: coverageOfRange(p.col, p.span),
      starts_at: formatTime(p.start),
      duration_minutes: Math.max(MIN_DRAG_MINUTES, p.end - p.start),
    })
  } else if (d.mode === 'resize' && d.ref) {
    if (p.end - p.start !== d.duration) emit('resize', d.ref, p.end - p.start)
  } else if (d.ref) {
    const changedColumn = d.freeColumn && p.col !== d.col
    if (d.mode === 'move' && p.day === d.day && p.start === d.start && !changedColumn) return
    focusAfterUpdate(refKey(d.ref))
    emit('move', {
      ref: d.ref,
      placement: { day: p.day, starts_at: formatTime(p.start) },
      coverage: changedColumn ? coverageOf(props.columns[p.col]!) : undefined,
      later: d.mode === 'move' && (event.shiftKey || props.moveLater),
    })
  }
}

onBeforeUnmount(finish)

function coverageOf(column: GridColumn) {
  return column.custom
    ? { categories: [], columns: [column.id] }
    : { categories: [column.id], columns: [] }
}

/** Coverage of the shown columns `col` … `col + span - 1`. */
function coverageOfRange(col: number, span: number): Coverage {
  const range = props.columns.slice(col, col + span)
  return {
    categories: range.filter((c) => !c.custom).map((c) => c.id),
    columns: range.filter((c) => c.custom).map((c) => c.id),
  }
}

/** Double click on empty space: a new block of 30 minutes in that column (M10-23). */
function onBodyDoubleClick(event: MouseEvent, day: PlannerDay) {
  if (!props.editable || (event.target as HTMLElement).closest('[data-item]')) return
  const target = hit(event.clientX, event.clientY)
  if (!target) return
  const start = clampStart(Math.floor(target.minute / SNAP_MINUTES) * SNAP_MINUTES, 30)
  emit('create', {
    day: day.id,
    coverage: coverageOfRange(target.col, 1),
    starts_at: formatTime(start),
    duration_minutes: 30,
  })
}

// --- Keyboard (M4-14-17) ---------------------------------------------------------

function onItemKey(event: KeyboardEvent, item: LayoutItem) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    emit('open', item.ref)
    return
  }
  if (!props.editable) return
  const g = itemGeometry(item.ref, item)
  if (!g) return
  const step = event.shiftKey ? 15 : SNAP_MINUTES
  const key = refKey(item.ref)
  if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    event.preventDefault()
    const duration = clamp(
      g.duration + (event.key === 'ArrowDown' ? step : -step),
      MIN_DRAG_MINUTES,
      DAY_MINUTES - g.start,
    )
    focusAfterUpdate(key)
    if (duration !== g.duration) emit('resize', item.ref, duration)
    return
  }
  let dayIndex = props.days.findIndex((d) => d.id === g.day)
  let start = g.start
  if (event.key === 'ArrowUp') start -= step
  else if (event.key === 'ArrowDown') start += step
  else if (event.key === 'ArrowLeft') dayIndex -= 1
  else if (event.key === 'ArrowRight') dayIndex += 1
  else return
  event.preventDefault()
  const day = props.days[dayIndex]
  start = clampStart(start, g.duration)
  if (!day || (day.id === g.day && start === g.start)) return
  focusAfterUpdate(key)
  emit('move', {
    ref: item.ref,
    placement: { day: day.id, starts_at: formatTime(start) },
    later: props.moveLater,
  })
}

// Items re-render (possibly in another day) after a change; keep the keyboard focus on them.
let pendingFocus = ''
function focusAfterUpdate(key: string) {
  if (document.activeElement?.closest('[data-item]')) pendingFocus = key
}
watch(
  () => props.data,
  async () => {
    if (!pendingFocus) return
    const key = pendingFocus
    pendingFocus = ''
    await nextTick()
    scroller.value?.querySelector<HTMLElement>(`[data-item^="${key}"]`)?.focus()
  },
)

// --- Scrolling ---------------------------------------------------------------------

function scrollToItem(ref: ItemRef) {
  const el = scroller.value?.querySelector<HTMLElement>(`[data-item^="${refKey(ref)}"]`)
  el?.scrollIntoView({ block: 'center', inline: 'center', behavior: scrollBehavior() })
}

function scrollToDay(dayId: string) {
  const el = bodies.get(dayId)
  const box = scroller.value
  if (!el || !box) return
  box.scrollLeft += el.getBoundingClientRect().left - box.getBoundingClientRect().left - AXIS_W
  const first = layouts.value[dayId]?.reduce((m, i) => Math.min(m, i.start), DAY_MINUTES)
  if (first !== undefined && first < DAY_MINUTES) {
    box.scrollTop = Math.max(0, (first - axis.value.start) * geometry.value.ppm - 40)
  }
}

defineExpose({ scrollToItem, scrollToDay, fit })

function dayShade(day: PlannerDay) {
  const start = toMinutes(day.starts_at) ?? axis.value.start
  const end = toMinutes(day.ends_at) ?? axis.value.end
  return [
    { key: 'before', top: axis.value.start, height: Math.max(0, start - axis.value.start) },
    { key: 'after', top: end, height: Math.max(0, axis.value.end - end) },
  ].filter((s) => s.height > 0)
}
</script>

<template>
  <div class="flex flex-col gap-3 lg:flex-row" :class="{ 'select-none': drag?.active }">
    <!-- Unplanned tray (M4-14-09) -->
    <aside
      v-if="editable && tray.length"
      class="flex shrink-0 flex-col gap-2 rounded-md border p-2 lg:w-56 print:hidden"
      :aria-label="t('planner.board.unplaced')"
      data-testid="planner-tray"
    >
      <p class="px-1 text-sm font-medium">{{ t('planner.board.unplaced') }}</p>
      <p class="px-1 text-xs text-muted-foreground">
        {{ t('planner.board.trayHint') }}
      </p>
      <div class="flex max-h-48 flex-col gap-2 overflow-auto lg:max-h-[60vh]">
        <section
          v-for="group in trayGroups"
          :key="group.category?.id ?? 'none'"
          :aria-label="group.category?.name"
          data-testid="tray-group"
        >
          <h3
            class="sticky top-0 z-10 bg-background px-1 py-0.5 text-xs font-semibold text-muted-foreground"
            :title="group.category?.name"
          >
            {{ group.category?.code ?? '–' }}
          </h3>
          <ul class="flex flex-col gap-1">
            <li v-for="phase in group.phases" :key="phase.id">
              <div
                role="button"
                tabindex="0"
                class="flex touch-none cursor-grab items-center gap-1 rounded border px-2 py-1 pointer-coarse:min-h-11 text-xs"
                :class="PHASE_CLASSES[phase.phase]"
                :data-tray="phase.id"
                :title="`${rounds.get(phase.round)?.name} · ${PHASE_LABELS[phase.phase]} · ${t('planner.minutesShort', { count: phase.duration_minutes })}`"
                @pointerdown="onTrayDown($event, phase)"
                @keydown.enter.prevent="emit('open', { kind: 'phase', id: phase.id })"
              >
                <GripVerticalIcon class="size-3 shrink-0 opacity-60" />
                <span class="truncate font-medium">{{ rounds.get(phase.round)?.key }}</span>
                <span class="truncate">{{ PHASE_SHORT[phase.phase] }}</span>
                <span class="ml-auto shrink-0 opacity-80">{{ phase.duration_minutes }}′</span>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </aside>

    <div
      ref="scroller"
      class="planner-scroll relative min-w-0 flex-1 overflow-auto rounded-md border bg-background print:max-h-none print:overflow-visible print:border-0"
      :class="{ 'max-h-[calc(100vh-13rem)] min-h-80': contained }"
      :style="{ '--ppm': px(geometry.ppm) }"
      data-testid="planner-grid"
    >
      <p v-if="!days.length" class="p-6 text-sm text-muted-foreground">
        {{ t('planner.board.noDays') }}
      </p>
      <div v-else class="flex w-max print:block">
        <!-- Time axis -->
        <div
          class="sticky left-0 z-30 shrink-0 border-r bg-background print:hidden"
          :style="{ width: `${AXIS_W}px` }"
        >
          <div
            class="sticky top-0 z-10 border-b bg-background"
            :style="{ height: `${HEADER_H}px` }"
          />
          <div class="relative" :style="{ height: h(axis.end - axis.start) }" aria-hidden="true">
            <span
              v-for="m in hours"
              :key="m"
              class="absolute right-1 -translate-y-1/2 text-xs tabular-nums text-muted-foreground first:translate-y-0"
              :style="{ top: y(m) }"
              >{{ formatTime(m) }}</span
            >
          </div>
        </div>

        <section
          v-for="day in days"
          :key="day.id"
          class="shrink-0 border-r print:border-r-0 print:break-inside-avoid print:[&:not(:first-of-type)]:break-before-page"
          :aria-label="dayName(day)"
          :data-day="day.id"
        >
          <!-- Heading repeated on every printed page -->
          <div
            v-if="printTitle"
            class="hidden items-baseline gap-2 overflow-hidden whitespace-nowrap print:flex"
            :style="{ height: px(PRINT_TITLE_H) }"
            data-testid="planner-print-title"
          >
            <span class="text-lg font-semibold tracking-tight">{{ printTitle }}</span>
            <span v-if="printSubtitle" class="truncate text-sm text-muted-foreground">{{
              printSubtitle
            }}</span>
          </div>
          <div class="print:flex">
            <!-- Axis repeated per day when printed -->
            <div
              class="relative hidden shrink-0 print:block"
              :style="{
                width: px(PRINT_AXIS_W),
                marginTop: px(HEADER_H),
                height: h(axis.end - axis.start),
              }"
            >
              <span
                v-for="m in hours"
                :key="m"
                class="absolute right-1 -mt-[0.5em] text-[11px] leading-none tabular-nums first:mt-0 last:-mt-[1em]"
                :style="{ top: y(m) }"
                >{{ formatTime(m) }}</span
              >
            </div>
            <div>
              <header
                class="sticky top-0 z-20 border-b bg-background"
                :style="{ height: px(HEADER_H), width: px(gridWidth) }"
              >
                <div class="flex h-8 min-w-0 items-center gap-2 px-2 text-sm">
                  <span class="shrink-0 font-semibold">{{ day.label || formatDay(day.date) }}</span>
                  <span v-if="day.label" class="min-w-0 truncate text-xs text-muted-foreground">{{
                    formatDay(day.date)
                  }}</span>
                  <button
                    v-if="editable"
                    type="button"
                    class="ml-auto flex shrink-0 items-center gap-1 rounded px-1 pointer-coarse:min-h-11 pointer-coarse:px-2 text-xs tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    :title="t('planner.dayTimes.edit', { day: dayName(day) })"
                    :aria-label="t('planner.dayTimes.edit', { day: dayName(day) })"
                    data-testid="planner-day-times"
                    @click="emit('editDay', day)"
                  >
                    {{ day.starts_at }}–{{ day.ends_at }}
                    <PencilIcon class="size-3 print:hidden" aria-hidden="true" />
                  </button>
                  <span v-else class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground"
                    >{{ day.starts_at }}–{{ day.ends_at }}</span
                  >
                </div>
                <div class="flex">
                  <div
                    v-for="(column, i) in columns"
                    :key="column.id"
                    class="relative shrink-0 overflow-hidden border-t border-l px-1.5 py-0.5 text-xs leading-tight font-medium first:border-l-0"
                    :class="{ 'bg-muted/60 text-muted-foreground italic': column.custom }"
                    :style="{ width: px(geometry.cols[i] ?? COL_W), height: px(HEADER_H - 32) }"
                    :title="
                      column.custom
                        ? `${column.name} (${t('planner.board.customColumn')})`
                        : column.name
                    "
                    :data-column="column.id"
                    data-fit
                  >
                    {{ column.name }}
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      tabindex="0"
                      class="absolute inset-y-0 right-0 w-1.5 cursor-col-resize touch-none outline-none hover:bg-ring/40 focus-visible:bg-ring/70 print:hidden"
                      :aria-label="t('planner.board.resizeColumn', { column: column.name })"
                      :title="t('planner.board.resizeHint')"
                      :aria-valuenow="widthOf(column.id)"
                      :aria-valuemin="COL_MIN"
                      :aria-valuemax="COL_MAX"
                      :data-resize-column="column.id"
                      @pointerdown.stop.prevent="onColDown($event, column)"
                      @dblclick="resetCol(column)"
                      @keydown="onColKey($event, column)"
                    />
                  </div>
                </div>
              </header>

              <div
                :ref="(el) => setBody(day.id, el)"
                class="planner-body relative select-none"
                :class="{ 'cursor-crosshair': editable }"
                :style="{
                  width: px(gridWidth),
                  height: h(axis.end - axis.start),
                }"
                @pointerdown="onBodyDown($event, day)"
                @dblclick="onBodyDoubleClick($event, day)"
              >
                <!-- Outside the day's hours -->
                <div
                  v-for="shade in dayShade(day)"
                  :key="shade.key"
                  class="planner-shade pointer-events-none absolute inset-x-0"
                  :style="{ top: y(shade.top), height: h(shade.height) }"
                />
                <!-- Column separators; custom columns are tinted -->
                <div
                  v-for="(column, i) in columns"
                  :key="column.id"
                  class="pointer-events-none absolute inset-y-0 border-l first:border-l-0"
                  :class="{ 'bg-muted/30': column.custom }"
                  :style="{ left: px(colLefts[i] ?? 0), width: px(geometry.cols[i] ?? COL_W) }"
                />

                <div
                  v-for="item in layouts[day.id]"
                  :key="item.key"
                  :data-item="item.key"
                  role="button"
                  tabindex="0"
                  data-fit
                  class="planner-item absolute flex flex-col overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-xs leading-tight shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/70 print:rounded-sm print:px-1 print:shadow-none"
                  :class="[
                    view(item.ref)?.classes,
                    editable ? 'touch-none cursor-grab' : 'cursor-pointer',
                    draggingKey === refKey(item.ref) ? 'opacity-40' : '',
                    selected === refKey(item.ref) ? 'ring-2 ring-ring' : '',
                    hoveredRound && view(item.ref)?.round === hoveredRound
                      ? 'ring-2 ring-ring/70'
                      : '',
                    issues[refKey(item.ref)]
                      ? 'outline-2 outline-offset-0 outline-destructive'
                      : '',
                  ]"
                  :style="{
                    ...itemStyle(item),
                    top: y(item.start),
                    height: h(item.end - item.start),
                  }"
                  :title="describe(item.ref)"
                  :aria-label="describe(item.ref)"
                  @pointerdown="onItemDown($event, item)"
                  @click="!editable && emit('open', item.ref)"
                  @keydown="onItemKey($event, item)"
                  @mouseenter="hoveredRound = view(item.ref)?.round"
                  @mouseleave="hoveredRound = undefined"
                >
                  <!-- The text in its own box, so a line clamp stops at a whole line (D1-02). -->
                  <span class="planner-text flex min-h-0 flex-col">
                    <span class="font-semibold"
                      >{{ view(item.ref)?.title
                      }}<EyeOffIcon
                        v-if="view(item.ref)?.internal && data.internal"
                        class="ml-1 inline size-[1em] align-[-0.125em] opacity-70"
                        aria-hidden="true" /><AlertTriangleIcon
                        v-if="issues[refKey(item.ref)]"
                        class="ml-1 inline size-[1.1em] align-[-0.15em] text-destructive"
                        aria-hidden="true"
                    /></span>
                    <span class="opacity-80 tabular-nums">{{ view(item.ref)?.time }}</span>
                    <span v-if="view(item.ref)?.subtitle" class="opacity-80">{{
                      view(item.ref)?.subtitle
                    }}</span>
                  </span>
                  <span
                    v-if="editable"
                    class="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                    data-resize
                    aria-hidden="true"
                    @pointerdown.stop="onResizeDown($event, item)"
                  />
                </div>

                <!-- Drag preview -->
                <div
                  v-if="preview && preview.day === day.id"
                  class="pointer-events-none absolute z-10 flex items-start rounded-md border-2 border-dashed border-ring bg-ring/15 px-1.5 py-0.5 text-xs font-medium shadow-lg transition-[top,left,width,height] duration-(--motion-fast) ease-standard motion-reduce:transition-none"
                  :style="{
                    ...itemStyle({ col: preview.col, span: preview.span, lane: 0, lanes: 1 }),
                    top: y(preview.start),
                    height: h(preview.end - preview.start),
                  }"
                  data-testid="planner-preview"
                >
                  {{ preview.label }}
                </div>

                <!-- Now -->
                <!-- E3-03 (ANI-74): Scoreboard Yellow means "now", and only here. -->
                <div
                  v-if="isToday(day) && nowMinutes >= axis.start && nowMinutes <= axis.end"
                  class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-highlight shadow-[0_0_0_1px] shadow-highlight-foreground/25 print:hidden"
                  :style="{ top: y(nowMinutes) }"
                  data-testid="planner-now"
                >
                  <span
                    style="transform: translateY(calc(-50% + 1px))"
                    class="numeral sticky left-[60px] block w-fit rounded-full bg-highlight px-1.5 text-[0.7rem] leading-4 font-semibold text-highlight-foreground shadow-sm"
                    >{{ formatTime(nowMinutes) }}</span
                  >
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.planner-body {
  background-image:
    repeating-linear-gradient(
      to bottom,
      color-mix(in oklab, var(--border) 100%, transparent) 0 1px,
      transparent 1px calc(60 * var(--ppm))
    ),
    repeating-linear-gradient(
      to bottom,
      color-mix(in oklab, var(--border) 45%, transparent) 0 1px,
      transparent 1px calc(15 * var(--ppm))
    );
}

.planner-shade {
  background: repeating-linear-gradient(
    135deg,
    color-mix(in oklab, var(--muted) 90%, transparent) 0 6px,
    color-mix(in oklab, var(--muted) 50%, transparent) 6px 12px
  );
}

@media print {
  [data-fit][data-overflow] {
    overflow-wrap: break-word;
  }
  .planner-item[data-overflow] {
    height: auto !important;
    z-index: 5;
  }
}
/*
 * E3-03 (ANI-74): a word too long for its cell is hyphenated at a syllable (by the page's
 * language), never cut at any letter ("Registr / ation").
 */
.planner-text,
[data-fit] {
  overflow-wrap: break-word;
  hyphens: auto;
}
/* Cells too small for stacked lines: title, time and place flow as one paragraph. */
.planner-item[data-compact] {
  display: block;
  padding-block: 0;
  line-height: 1.1;
}
.planner-item[data-compact] > .planner-text {
  display: block;
}
.planner-item[data-compact] > .planner-text > span {
  display: inline;
}
.planner-item[data-compact] > .planner-text > span + span::before {
  content: ' · ';
}
/*
 * Text that does not fit even at the smallest font (11 px, see fitText): as many lines as the
 * cell holds, the last ending in an ellipsis; title, tooltip and inspector hold the full text
 * (D1-02). In print nothing is hidden (above).
 */
@media screen {
  [data-fit][data-overflow]:not(.planner-item),
  .planner-item[data-overflow] > .planner-text {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--fit-lines, 1);
    line-clamp: var(--fit-lines, 1);
    overflow: hidden;
  }
}
</style>
