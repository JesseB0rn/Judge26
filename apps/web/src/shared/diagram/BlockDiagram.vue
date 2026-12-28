<script setup lang="ts">
import { t } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { beginDrag, endDrag } from '@/shared/dragSelection'
import { MaximizeIcon, MinusIcon, PlusIcon } from '@lucide/vue'
import {
  clip,
  FOOTER_HEIGHT,
  HEADER_HEIGHT,
  inputPoint,
  nodeHeight,
  NODE_WIDTH,
  OUTPUT_Y,
  outputPoint,
  PORT_HEIGHT,
  wirePath,
  type DiagramNode,
  type DiagramWire,
} from './types'
import './tones.css'

/**
 * Block diagram canvas. Values flow left to right: drag from the dot on the right of a block onto
 * another block, one of its inputs, or its condition input (top) to connect them. Drag a block
 * to move it and the background to pan. Scrolling pans until the edge and then scrolls the page,
 * like any scroll view; pinching or Ctrl/Cmd with scrolling zooms. Everything a wire does can
 * also be done in the builder's inspector, so the canvas is never the only way (touch, keyboard,
 * screen readers).
 */
const props = defineProps<{
  nodes: DiagramNode[]
  wires: DiagramWire[]
  readonly?: boolean
  /** Selected block id, or "wire:<id>". */
  selected?: string | null
  /** Whether a wire may end here; other inputs step back while one is drawn. */
  canConnect?: (from: string, to: string, port: string) => boolean
}>()
const emit = defineEmits<{
  select: [id: string | null]
  move: [id: string, x: number, y: number]
  connect: [from: string, to: string, port: string]
  delete: [id: string]
}>()

/** The smallest scale the diagram opens with: 12.5 px text stays at 10 px. */
const READABLE = 0.8
const MARGIN = 24

const svg = ref<SVGSVGElement>()
const view = reactive({ x: MARGIN, y: MARGIN, k: 1 })
const byId = computed(() => new Map(props.nodes.map((n) => [n.id, n])))

type Drag =
  | { mode: 'node'; id: string; dx: number; dy: number; sx: number; sy: number; moved: boolean }
  | { mode: 'pan'; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { mode: 'wire'; from: string; x: number; y: number }
  | { mode: 'pinch'; distance: number; k: number; x: number; y: number }
const drag = ref<Drag | null>(null)
const hoverPort = ref<string | null>(null)
/** Fingers on the canvas, for pinching. */
const touches = new Map<number, { x: number; y: number }>()

function toWorld(clientX: number, clientY: number) {
  const rect = svg.value?.getBoundingClientRect()
  const left = rect?.left ?? 0
  const top = rect?.top ?? 0
  return { x: (clientX - left - view.x) / view.k, y: (clientY - top - view.y) / view.k }
}

// --- Where a wire may end ---

const wiringFrom = computed(() => (drag.value?.mode === 'wire' ? drag.value.from : null))
const portKey = (node: string, port: string) => `${node}/${port}`
/** Inputs that accept the wire being drawn. */
const accepting = computed(() => {
  const from = wiringFrom.value
  const set = new Set<string>()
  if (from === null) return set
  for (const n of props.nodes) {
    if (n.id === from) continue
    for (const port of [...n.inputs.map((p) => p.id), ...(n.enable ? ['enable'] : [])])
      if (props.canConnect?.(from, n.id, port) ?? true) set.add(portKey(n.id, port))
  }
  return set
})

/** The input under the pointer; anywhere else on a block means its next free input. */
function portAt(clientX: number, clientY: number) {
  const el = document.elementFromPoint?.(clientX, clientY)
  const port = el?.closest?.('[data-port]') as SVGElement | null
  if (port) return { node: port.dataset.node!, port: port.dataset.port! }
  const block = el?.closest?.('[data-block]') as SVGElement | null
  const node = block ? byId.value.get(block.dataset.block!) : undefined
  const spare = node?.inputs.find((p) => p.spare)
  return node && spare ? { node: node.id, port: spare.id } : null
}

function capture(e: PointerEvent) {
  try {
    svg.value?.setPointerCapture(e.pointerId)
  } catch {
    // Not supported (tests) or pointer already released.
  }
}

// --- Pointer ---

/** A second finger turns whatever the first one did into a pinch. */
function onPointerDownCapture(e: PointerEvent) {
  if (e.pointerType !== 'touch') return
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (touches.size !== 2) return
  e.stopPropagation()
  capture(e)
  const [a, b] = [...touches.values()] as [{ x: number; y: number }, { x: number; y: number }]
  if (!drag.value) beginDrag()
  hoverPort.value = null
  const middle = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2)
  drag.value = { mode: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, ...middle }
}

function onNodeDown(e: PointerEvent, node: DiagramNode) {
  if (e.button !== 0) return
  e.stopPropagation()
  const p = toWorld(e.clientX, e.clientY)
  drag.value = {
    mode: 'node',
    id: node.id,
    dx: p.x - node.x,
    dy: p.y - node.y,
    sx: e.clientX,
    sy: e.clientY,
    moved: false,
  }
  beginDrag()
  capture(e)
}

function onOutputDown(e: PointerEvent, node: DiagramNode) {
  if (e.button !== 0 || props.readonly) return
  e.stopPropagation()
  const p = toWorld(e.clientX, e.clientY)
  // The selection stays: opening the inspector would move the canvas under the pointer.
  drag.value = { mode: 'wire', from: node.id, x: p.x, y: p.y }
  beginDrag()
  capture(e)
}

function onBackgroundDown(e: PointerEvent) {
  if (e.button !== 0) return
  drag.value = { mode: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, moved: false }
  beginDrag()
  capture(e)
}

function onMove(e: PointerEvent) {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
  const d = drag.value
  if (!d) return
  if (d.mode === 'pinch') {
    const [a, b] = [...touches.values()]
    if (!a || !b || !d.distance) return
    view.k = clampZoom((d.k * Math.hypot(a.x - b.x, a.y - b.y)) / d.distance)
    const rect = svg.value!.getBoundingClientRect()
    view.x = (a.x + b.x) / 2 - rect.left - d.x * view.k
    view.y = (a.y + b.y) / 2 - rect.top - d.y * view.k
  } else if (d.mode === 'pan') {
    d.moved ||= Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3
    view.x = d.ox + e.clientX - d.sx
    view.y = d.oy + e.clientY - d.sy
  } else if (d.mode === 'node') {
    d.moved ||= Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3
    if (!d.moved) return
    const p = toWorld(e.clientX, e.clientY)
    emit('move', d.id, Math.round(p.x - d.dx), Math.round(p.y - d.dy))
  } else {
    const p = toWorld(e.clientX, e.clientY)
    d.x = p.x
    d.y = p.y
    const target = portAt(e.clientX, e.clientY)
    const key = target && portKey(target.node, target.port)
    hoverPort.value = key && accepting.value.has(key) ? key : null
  }
}

function onUp(e: PointerEvent) {
  touches.delete(e.pointerId)
  const d = drag.value
  // The finger that stays after a pinch does nothing until it is lifted too.
  if (d?.mode === 'pinch' && touches.size) return
  drag.value = null
  hoverPort.value = null
  if (!d) return
  endDrag()
  if (e.type === 'pointercancel') return
  if (d.mode === 'pan' && !d.moved) emit('select', null)
  if (d.mode === 'node' && !d.moved) emit('select', d.id)
  if (d.mode === 'wire') {
    const target = portAt(e.clientX, e.clientY)
    if (target && target.node !== d.from) emit('connect', d.from, target.node, target.port)
  }
}

// M10-29: never leave the page's text selection switched off.
onBeforeUnmount(() => {
  if (drag.value) endDrag()
})

// --- View ---

const clampZoom = (k: number) => Math.min(2, Math.max(0.3, k))

const bounds = computed(() => ({
  minX: Math.min(...props.nodes.map((n) => n.x)),
  minY: Math.min(...props.nodes.map((n) => n.y)) - 10,
  maxX: Math.max(...props.nodes.map((n) => n.x + NODE_WIDTH)) + 10,
  maxY: Math.max(...props.nodes.map((n) => n.y + nodeHeight(n))),
}))

/** Pans one axis by `delta` as far as there is something to see; the rest stays with the page. */
function scrolled(offset: number, delta: number, size: number, min: number, max: number) {
  const start = MARGIN - min * view.k
  const end = size - MARGIN - max * view.k
  if (end >= start) return offset
  return Math.min(Math.max(offset - delta, Math.min(end, offset)), Math.max(start, offset))
}

function onWheel(e: WheelEvent) {
  const el = svg.value
  if (!el || !props.nodes.length) return
  const unit = e.deltaMode === 1 ? 16 : 1
  // Browsers report a trackpad pinch as a wheel with the Control key.
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault()
    const delta = Math.max(-50, Math.min(50, e.deltaY * unit))
    return zoomAt(Math.exp(-delta * 0.01), e.clientX, e.clientY)
  }
  const b = bounds.value
  const x = scrolled(view.x, e.deltaX * unit, el.clientWidth, b.minX, b.maxX)
  const y = scrolled(view.y, e.deltaY * unit, el.clientHeight, b.minY, b.maxY)
  if (x === view.x && y === view.y) return
  e.preventDefault()
  view.x = x
  view.y = y
}

function zoomAt(factor: number, clientX?: number, clientY?: number) {
  const rect = svg.value?.getBoundingClientRect()
  const left = rect?.left ?? 0
  const top = rect?.top ?? 0
  const cx = clientX ?? left + (rect?.width ?? 0) / 2
  const cy = clientY ?? top + (rect?.height ?? 0) / 2
  const before = toWorld(cx, cy)
  view.k = clampZoom(view.k * factor)
  view.x = cx - left - before.x * view.k
  view.y = cy - top - before.y * view.k
}

/**
 * Shows every block. `smallest` stops shrinking earlier: what does not fit then starts at the
 * top left, where reading starts.
 */
function fit(smallest = 0.3) {
  const el = svg.value
  if (!el || !props.nodes.length) return
  const width = el.clientWidth
  const height = el.clientHeight
  if (!width || !height) return
  const b = bounds.value
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const free = 2 * MARGIN
  view.k = Math.min(1, Math.max(smallest, Math.min((width - free) / w, (height - free) / h)))
  view.x = Math.max(MARGIN, (width - w * view.k) / 2) - b.minX * view.k
  view.y = Math.max(MARGIN, (height - h * view.k) / 2) - b.minY * view.k
}
const open = () => fit(READABLE)
defineExpose({ fit, open })

/** Pans just enough to show a block, e.g. one that was added outside the visible part. */
function reveal(id: string) {
  const el = svg.value
  const node = byId.value.get(id)
  if (!el?.clientWidth || !node || drag.value) return
  const shift = (offset: number, start: number, length: number, size: number) => {
    const from = start * view.k + offset
    const to = from + length * view.k
    if (from < MARGIN || length * view.k > size - 2 * MARGIN) return offset + MARGIN - from
    return to > size - MARGIN ? offset + size - MARGIN - to : offset
  }
  view.x = shift(view.x, node.x, NODE_WIDTH, el.clientWidth)
  view.y = shift(view.y, node.y, nodeHeight(node), el.clientHeight)
}

onMounted(() => nextTick(open))
// Fit once when the first blocks arrive (e.g. after loading).
watch(
  () => props.nodes.length > 0,
  (has, had) => {
    if (has && !had) void nextTick(open)
  },
)
watch(
  () => props.selected,
  (id) => {
    if (id !== null && id !== undefined && !id.startsWith('wire:')) void nextTick(() => reveal(id))
  },
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.selected !== null && props.selected !== undefined) {
    e.stopPropagation()
    return emit('select', null)
  }
  if (props.readonly || !props.selected) return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    emit('delete', props.selected)
  }
}

// --- Drawing ---

const drawnWires = computed(() => {
  const drawn = props.wires.flatMap((w) => {
    const from = byId.value.get(w.from)
    const to = byId.value.get(w.to)
    if (!from || !to) return []
    return [
      { w, start: outputPoint(from), end: inputPoint(to, w.port), enable: w.port === 'enable' },
    ]
  })
  // One vertical lane per wire entering the same column, ordered top to bottom.
  const lanes = new Map<number, typeof drawn>()
  for (const d of drawn) if (!d.enable) lanes.set(d.end.x, [...(lanes.get(d.end.x) ?? []), d])
  const lane = new Map<string, { lane: number; spacing: number }>()
  for (const list of lanes.values()) {
    list.sort((a, b) => a.end.y - b.end.y || a.start.y - b.start.y)
    const spacing = Math.min(7, 46 / Math.max(list.length, 1))
    list.forEach((d, i) => lane.set(d.w.id, { lane: list.length - 1 - i, spacing }))
  }
  // The wires of the selected block stand out, so it can be traced in a dense diagram.
  const focus = props.selected
  const traced = focus !== null && focus !== undefined && !focus.startsWith('wire:')
  return drawn.map((d) => {
    const l = lane.get(d.w.id)
    return {
      ...d.w,
      d: wirePath(d.start, d.end, d.enable, l?.lane, l?.spacing),
      faded: traced && d.w.from !== focus && d.w.to !== focus,
    }
  })
})

const pending = computed(() => {
  const d = drag.value
  if (d?.mode !== 'wire') return null
  const from = byId.value.get(d.from)
  if (!from) return null
  return { d: wirePath(outputPoint(from), { x: d.x, y: d.y }), tone: from.tone }
})

/** Condition inputs show where they matter: in use, on the selected block, while connecting. */
const conditional = computed(
  () => new Set(props.wires.filter((w) => w.port === 'enable').map((w) => w.to)),
)
const showsEnable = (n: DiagramNode) =>
  conditional.value.has(n.id) ||
  (!props.readonly && props.selected === n.id) ||
  accepting.value.has(portKey(n.id, 'enable'))

const portClass = (node: string, port: string) => {
  const key = portKey(node, port)
  return {
    'bd-port-hover': hoverPort.value === key,
    'bd-port-closed': wiringFrom.value !== null && !accepting.value.has(key),
  }
}

function nodeLabel(n: DiagramNode) {
  return [n.title, n.subtitle, ...(n.badges ?? []), n.probe, ...(n.errors ?? [])]
    .filter(Boolean)
    .join('. ')
}
const probeWidth = (text: string) => text.length * 7 + 14
</script>

<template>
  <div
    class="bd-root relative overflow-hidden rounded-xl border in-data-[full]:h-full"
    data-testid="block-diagram"
  >
    <svg
      ref="svg"
      class="block h-[clamp(26rem,66vh,48rem)] w-full touch-none rounded-xl select-none focus:outline-none focus-visible:ring-3 focus-visible:ring-ring/70 focus-visible:ring-inset in-data-[full]:h-full"
      tabindex="0"
      role="application"
      :aria-label="t('diagram.label')"
      :aria-roledescription="t('diagram.label')"
      @pointerdown.capture="onPointerDownCapture"
      @pointerdown="onBackgroundDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @wheel="onWheel"
      @keydown="onKey"
    >
      <defs>
        <pattern
          id="bd-grid"
          width="20"
          height="20"
          patternUnits="userSpaceOnUse"
          :patternTransform="`translate(${view.x},${view.y}) scale(${view.k})`"
        >
          <circle cx="1" cy="1" r="1" class="bd-dot" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#bd-grid)" />
      <g :transform="`translate(${view.x},${view.y}) scale(${view.k})`">
        <!-- Wires below blocks. A wide transparent path makes them easy to hit. -->
        <g v-for="w in drawnWires" :key="w.id" :data-wire="w.id">
          <path
            :d="w.d"
            fill="none"
            stroke="transparent"
            stroke-width="16"
            class="cursor-pointer"
            @pointerdown.stop="emit('select', `wire:${w.id}`)"
          />
          <path
            :d="w.d"
            fill="none"
            :class="[
              `bd-wire bd-tone-${w.tone}`,
              {
                'bd-wire-selected': selected === `wire:${w.id}`,
                'bd-wire-error': w.error,
                'opacity-30': w.faded,
              },
            ]"
            :stroke-width="selected === `wire:${w.id}` ? 4 : 2"
            :stroke-dasharray="w.dashed ? '5 5' : undefined"
            stroke-linecap="round"
            pointer-events="none"
          />
        </g>

        <g
          v-for="n in nodes"
          :key="n.id"
          :transform="`translate(${n.x},${n.y})`"
          :data-block="n.id"
          :class="['bd-block', `bd-tone-${n.tone}`, { 'opacity-50': n.inactive }]"
          role="button"
          tabindex="0"
          :aria-label="nodeLabel(n)"
          :aria-pressed="selected === n.id"
          @pointerdown="onNodeDown($event, n)"
          @keydown.enter.prevent="emit('select', n.id)"
          @keydown.space.prevent="emit('select', n.id)"
          @focus="reveal(n.id)"
        >
          <title>{{ nodeLabel(n) }}</title>
          <!-- Selection and focus halo -->
          <rect
            x="-4"
            y="-4"
            :width="NODE_WIDTH + 8"
            :height="nodeHeight(n) + 8"
            rx="16"
            class="bd-halo"
            :class="{ 'bd-halo-on': selected === n.id }"
          />
          <rect
            :width="NODE_WIDTH"
            :height="nodeHeight(n)"
            rx="12"
            class="bd-body"
            :class="{
              'bd-body-result': n.shape === 'indicator',
              'bd-body-error': n.errors?.length,
            }"
          />
          <rect x="12" y="12" width="28" height="28" rx="8" class="bd-icon" />
          <component
            :is="n.icon"
            x="17"
            y="17"
            width="18"
            height="18"
            class="bd-icon-mark"
            aria-hidden="true"
          />
          <text x="50" :y="n.subtitle ? 23 : 31" class="bd-title">
            {{ clip(n.title, NODE_WIDTH - 66, true) }}
          </text>
          <text v-if="n.subtitle" x="50" y="40" class="bd-text">
            {{ clip(n.subtitle, NODE_WIDTH - 62) }}
          </text>
          <text
            v-if="n.badges?.length"
            x="14"
            :y="nodeHeight(n) - FOOTER_HEIGHT + 13"
            class="bd-badge"
          >
            {{ clip(n.badges.join(' · '), NODE_WIDTH - 24) }}
          </text>
          <!-- Error marker -->
          <g v-if="n.errors?.length" :transform="`translate(${NODE_WIDTH - 8},2)`">
            <circle r="10" class="bd-error-mark" />
            <text y="4.5" text-anchor="middle" class="bd-error-text">!</text>
          </g>

          <!-- Inputs: the whole left half of the row accepts a wire. -->
          <g
            v-for="(port, i) in n.inputs"
            :key="port.id"
            :transform="`translate(0,${HEADER_HEIGHT + PORT_HEIGHT * (i + 0.5)})`"
            :class="portClass(n.id, port.id)"
          >
            <circle r="5" class="bd-port" :class="{ 'bd-port-spare': port.spare }" />
            <text x="14" y="4.5" class="bd-text">
              {{ clip(port.label ?? '', NODE_WIDTH - 22) }}
            </text>
            <rect
              x="-14"
              :y="-PORT_HEIGHT / 2"
              width="28"
              :height="PORT_HEIGHT"
              fill="transparent"
              :data-node="n.id"
              :data-port="port.id"
            />
          </g>
          <!-- Condition input -->
          <g
            v-if="n.enable"
            :transform="`translate(${NODE_WIDTH / 2},0)`"
            class="bd-tone-condition"
            :class="[portClass(n.id, 'enable'), showsEnable(n) ? '' : 'opacity-0']"
          >
            <path d="M0,-6 L6,0 L0,6 L-6,0 Z" class="bd-port" />
            <rect
              x="-14"
              y="-12"
              width="28"
              height="22"
              fill="transparent"
              :data-node="n.id"
              data-port="enable"
            >
              <title>{{ t('diagram.enable') }}</title>
            </rect>
          </g>
          <!-- Output -->
          <g v-if="n.output" :transform="`translate(${NODE_WIDTH},${OUTPUT_Y})`">
            <circle r="6" class="bd-port bd-port-out" />
            <rect
              x="-13"
              y="-14"
              width="28"
              height="28"
              fill="transparent"
              :class="{ 'cursor-crosshair': !readonly }"
              :data-output="n.id"
              @pointerdown="onOutputDown($event, n)"
            >
              <title>{{ t('diagram.output') }}</title>
            </rect>
          </g>
          <!-- Live value -->
          <g
            v-if="n.probe"
            :transform="`translate(${NODE_WIDTH - probeWidth(n.probe) - 10},-11)`"
            :data-probe="n.id"
            pointer-events="none"
          >
            <rect :width="probeWidth(n.probe)" height="20" rx="10" class="bd-probe" />
            <text :x="probeWidth(n.probe) / 2" y="14.5" text-anchor="middle" class="bd-probe-text">
              {{ n.probe }}
            </text>
          </g>
        </g>

        <path
          v-if="pending"
          :d="pending.d"
          fill="none"
          :class="`bd-wire bd-tone-${pending.tone}`"
          stroke-width="2.5"
          stroke-linecap="round"
          pointer-events="none"
        />
      </g>
    </svg>

    <div
      class="absolute right-3 bottom-3 flex items-center rounded-lg border bg-background p-0.5 shadow-sm"
      role="group"
      :aria-label="t('diagram.zoom')"
    >
      <button
        type="button"
        class="bd-tool"
        :aria-label="t('diagram.zoomOut')"
        :title="t('diagram.zoomOut')"
        @click="zoomAt(1 / 1.2)"
      >
        <MinusIcon class="size-4" />
      </button>
      <button
        type="button"
        class="bd-tool min-w-12 text-xs font-medium tabular-nums"
        :aria-label="t('diagram.actualSize')"
        :title="t('diagram.actualSize')"
        @click="zoomAt(1 / view.k)"
      >
        {{ Math.round(view.k * 100) }}%
      </button>
      <button
        type="button"
        class="bd-tool"
        :aria-label="t('diagram.zoomIn')"
        :title="t('diagram.zoomIn')"
        @click="zoomAt(1.2)"
      >
        <PlusIcon class="size-4" />
      </button>
      <button
        type="button"
        class="bd-tool"
        :aria-label="t('diagram.fit')"
        :title="t('diagram.fit')"
        @click="fit()"
      >
        <MaximizeIcon class="size-4" />
      </button>
    </div>
  </div>
</template>

<style scoped>
@reference '../../assets/main.css';

.bd-root {
  background: color-mix(in oklab, var(--muted) 60%, var(--background));
}
.bd-dot {
  fill: color-mix(in oklab, var(--foreground) 14%, transparent);
}
.bd-tool {
  @apply inline-flex h-7 min-w-7 items-center justify-center rounded-md outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/70 pointer-coarse:h-11 pointer-coarse:min-w-11;
}
.bd-wire {
  stroke: var(--tone);
}
.bd-wire-selected {
  stroke: var(--primary);
}
.bd-wire-error {
  stroke: var(--danger);
}
.bd-block {
  cursor: grab;
}
.bd-block:active {
  cursor: grabbing;
}
.bd-block:focus {
  outline: none;
}
.bd-halo {
  fill: none;
  stroke: transparent;
  stroke-width: 3;
}
.bd-block:focus-visible .bd-halo {
  stroke: var(--ring);
}
.bd-block .bd-halo-on {
  stroke: var(--primary);
}
.bd-body {
  fill: var(--card);
  stroke: color-mix(in oklab, var(--foreground) 22%, var(--card));
  stroke-width: 1;
}
.bd-block:hover .bd-body {
  stroke: color-mix(in oklab, var(--foreground) 45%, var(--card));
}
.bd-body-result {
  stroke: var(--tone);
  stroke-width: 2;
}
.bd-block .bd-body-error {
  stroke: var(--danger);
  stroke-width: 2;
}
.bd-error-mark {
  fill: var(--danger);
}
.bd-error-text {
  fill: var(--background);
  font-size: 13px;
  font-weight: 700;
}
.bd-icon {
  fill: var(--tone);
}
.bd-icon-mark {
  color: var(--bd-on-tone);
}
.bd-title {
  fill: var(--card-foreground);
  font-size: 13.5px;
  font-weight: 600;
}
.bd-text {
  fill: var(--muted-foreground);
  font-size: 12.5px;
}
.bd-badge {
  fill: var(--card-foreground);
  font-size: 12.5px;
  font-weight: 500;
}
.bd-port {
  fill: var(--card);
  stroke: var(--tone);
  stroke-width: 2;
}
.bd-port-spare {
  stroke-dasharray: 2.5 2.5;
}
.bd-port-out {
  fill: var(--tone);
}
.bd-port-closed {
  opacity: 0.3;
}
.bd-port-hover .bd-port {
  fill: var(--primary);
  stroke: var(--primary);
  stroke-width: 6;
  stroke-dasharray: none;
}
.bd-probe {
  fill: var(--highlight);
}
.bd-probe-text {
  fill: var(--highlight-foreground);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
