<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, PlusIcon, Trash2Icon, XIcon } from '@lucide/vue'
import {
  DEFAULT_ZERO_POINTS_TIME_MS,
  type Condition,
  type ScoringNode,
  type SelectOption,
} from '@judge26/scoring-engine'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import BlockIcon from '@/shared/diagram/BlockIcon.vue'
import InspectorField from '@/shared/diagram/InspectorField.vue'
import {
  appearance,
  defaultClause,
  entries,
  flattenCondition,
  moveNode,
  nodeAt,
  removeNode,
  unflattenCondition,
  updateNode,
  type Clause,
  type Draft,
} from '../builder'

/** Properties of the selected block. Every wiring action of the canvas is available here too. */
const props = defineProps<{ def: Draft; nodeKey: string; readonly?: boolean; errors?: string[] }>()
const emit = defineEmits<{ apply: [def: Draft, key?: string | null]; duplicate: [] }>()

const node = computed(() => nodeAt(props.def, props.nodeKey))
const isRoot = computed(() => props.nodeKey === '')
const all = computed(() => entries(props.def))
const parent = computed(() => all.value.find((e) => e.key === props.nodeKey)?.parent ?? null)
const index = computed(() => Number(props.nodeKey.split('.').pop()))
const siblings = computed(() => {
  const p = parent.value === null ? undefined : nodeAt(props.def, parent.value)
  return p?.type === 'group' ? p.children.length : 0
})

/** Groups this block can be moved into (not itself or its own blocks). */
const groups = computed(() =>
  all.value.filter(
    (e) =>
      e.node.type === 'group' &&
      e.key !== props.nodeKey &&
      !(props.nodeKey !== '' && e.key.startsWith(`${props.nodeKey}.`)),
  ),
)

function set(patch: Record<string, unknown>) {
  emit('apply', updateNode(props.def, props.nodeKey, patch))
}
function setDistribution(field: 'objects' | 'remainder', value: unknown) {
  if (node.value?.type !== 'group') return
  const current: Record<string, unknown> = { ...node.value.distribute }
  if (value === undefined || value === '') delete current[field]
  else current[field] = value
  // Without objects there is no distribution: drop the remainder label too.
  set({ distribute: current.objects === undefined ? undefined : current })
}
function setNested(key: 'selection' | 'clamp', field: 'min' | 'max', value: unknown) {
  const current = {
    ...((node.value as unknown as Record<string, unknown>)[key] as object | undefined),
  } as Record<string, unknown>
  if (value === undefined) delete current[field]
  else current[field] = value
  set({ [key]: Object.keys(current).length ? current : undefined })
}

/** How many parts of a group may be answered: the common cases by name, else a range. */
type Choice = 'any' | 'one' | 'atMostOne' | 'atLeastOne' | 'range'
const customRange = ref(false)
const choice = computed<Choice>(() => {
  const s = node.value?.type === 'group' ? node.value.selection : undefined
  if (customRange.value) return 'range'
  if (!s || (s.min === undefined && s.max === undefined)) return 'any'
  if (s.max === 1) return s.min === 1 ? 'one' : s.min === undefined ? 'atMostOne' : 'range'
  return s.min === 1 && s.max === undefined ? 'atLeastOne' : 'range'
})
const CHOICES: Record<Exclude<Choice, 'range'>, object | undefined> = {
  any: undefined,
  one: { min: 1, max: 1 },
  atMostOne: { max: 1 },
  atLeastOne: { min: 1 },
}
function setChoice(value: Choice) {
  customRange.value = value === 'range'
  if (value !== 'range') set({ selection: CHOICES[value] })
}
function move(parentKey: string, at: number) {
  const result = moveNode(props.def, props.nodeKey, parentKey, at)
  if (result) emit('apply', result.def, result.key)
}
function remove() {
  emit('apply', removeNode(props.def, props.nodeKey), null)
}

// Options of a select criterion
function setOption(i: number, patch: Partial<SelectOption>) {
  if (node.value?.type !== 'select') return
  const options = node.value.options.map((o, j) => (j === i ? { ...o, ...patch } : o))
  set({ options })
}
function addOption() {
  if (node.value?.type !== 'select') return
  const ids = new Set(node.value.options.map((o) => o.id))
  let n = node.value.options.length + 1
  while (ids.has(`option${n}`)) n++
  set({
    options: [
      ...node.value.options,
      { id: `option${n}`, label: t('scoring.inspector.optionN', { n }), points: 0 },
    ],
  })
}
function removeOption(i: number) {
  if (node.value?.type !== 'select') return
  set({ options: node.value.options.filter((_, j) => j !== i) })
}

// Condition
const refs = computed(() =>
  all.value.filter((e) => e.key !== props.nodeKey && e.key !== '' && e.node.id),
)
const refNode = (id: string) => refs.value.find((e) => e.node.id === id)?.node
const flat = computed(() => flattenCondition(node.value?.condition))
const rawCondition = ref('')
const rawError = ref('')
watch(
  () => node.value?.condition,
  (c) => {
    rawCondition.value = c ? JSON.stringify(c, null, 2) : ''
    rawError.value = ''
  },
  { immediate: true },
)

function setClauses(clauses: Clause[], join = flat.value?.join ?? 'all') {
  set({ condition: unflattenCondition({ join, clauses }) })
}
function setClause(i: number, patch: Partial<Clause>) {
  const clauses = flat.value!.clauses.map((c, j) => (j === i ? { ...c, ...patch } : c))
  setClauses(clauses)
}
function changeRef(i: number, id: string) {
  const target = refNode(id)
  if (!target) return
  const fresh = defaultClause(target) as Clause & Condition
  setClause(i, { ref: id, op: fresh.op, value: 'value' in fresh ? fresh.value : undefined })
}
function changeOp(i: number, op: string) {
  const clause = flat.value!.clauses[i]!
  const target = refNode(clause.ref)
  let value: unknown = clause.value
  if (op === 'set' || op === 'unset') value = undefined
  else if (op === 'in') value = Array.isArray(value) ? value : value !== undefined ? [value] : []
  else if (Array.isArray(value)) value = value[0]
  if (value === undefined && op !== 'set' && op !== 'unset' && target) {
    const fresh = defaultClause(target) as Record<string, unknown>
    value = fresh.value
  }
  setClause(i, { op, value })
}
function addClause() {
  const first = refs.value[0]?.node
  if (!first) return
  const fresh = defaultClause(first) as Record<string, unknown>
  setClauses([
    ...(flat.value?.clauses ?? []),
    { negated: false, ref: first.id, op: fresh.op as string, value: fresh.value },
  ])
}
function applyRaw() {
  if (!rawCondition.value.trim()) return set({ condition: undefined })
  try {
    set({ condition: JSON.parse(rawCondition.value) })
  } catch (e) {
    rawError.value = (e as Error).message
  }
}

function opsFor(target: ScoringNode | undefined) {
  const presence = [
    { value: 'set', label: t('scoring.inspector.ops.set') },
    { value: 'unset', label: t('scoring.inspector.ops.unset') },
  ]
  if (!target) return presence
  if (target.type === 'boolean') {
    return [
      { value: 'eq', label: t('scoring.inspector.ops.eq') },
      { value: 'neq', label: t('scoring.inspector.ops.neq') },
      ...presence,
    ]
  }
  if (target.type === 'select') {
    return [
      { value: 'eq', label: t('scoring.inspector.ops.eq') },
      { value: 'neq', label: t('scoring.inspector.ops.neq') },
      { value: 'in', label: t('scoring.inspector.ops.in') },
      ...presence,
    ]
  }
  return [
    { value: 'gt', label: '>' },
    { value: 'gte', label: '≥' },
    { value: 'lt', label: '<' },
    { value: 'lte', label: '≤' },
    { value: 'eq', label: '=' },
    { value: 'neq', label: '≠' },
    ...presence,
  ]
}
function toggleIn(i: number, option: string, on: boolean) {
  const current = (flat.value!.clauses[i]!.value as string[] | undefined) ?? []
  setClause(i, { value: on ? [...current, option] : current.filter((v) => v !== option) })
}

const precision = computed(() => props.def.precision as number | undefined)
/** Time counted for zero-point runs, in ms, or undefined when off (M10-18). */
const zeroTime = computed(() => props.def.zeroPointsTimeMs as number | undefined)
function setZeroTime(ms: number | undefined) {
  const next = { ...props.def } as Draft & { zeroPointsTimeMs?: number }
  if (ms === undefined) delete next.zeroPointsTimeMs
  else next.zeroPointsTimeMs = ms
  emit('apply', next as Draft)
}
</script>

<template>
  <div v-if="node" class="flex flex-col gap-4" data-testid="inspector">
    <div class="flex items-center gap-2">
      <BlockIcon v-bind="appearance(node, isRoot)" />
      <div class="min-w-0 flex-1">
        <p class="text-xs text-muted-foreground">
          {{
            isRoot
              ? t('scoring.inspector.root')
              : node.type === 'group'
                ? t('scoring.inspector.group')
                : t('scoring.inspector.criterion')
          }}
        </p>
        <p class="font-semibold">{{ node.label || node.id }}</p>
      </div>
      <template v-if="!isRoot && !readonly">
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="t('diagram.duplicate')"
          :title="t('diagram.duplicate')"
          @click="emit('duplicate')"
          ><CopyIcon
        /></Button>
        <Button
          variant="ghost"
          size="icon-sm"
          :aria-label="t('rankings.inspector.deleteBlock')"
          :title="t('rankings.inspector.deleteBlock')"
          @click="remove"
          ><Trash2Icon
        /></Button>
      </template>
    </div>

    <ul v-if="errors?.length" class="text-sm text-destructive" role="alert">
      <li v-for="e in errors" :key="e">{{ e }}</li>
    </ul>

    <fieldset :disabled="readonly" class="flex flex-col gap-3">
      <InspectorField
        :label="t('common.label')"
        :model-value="node.label"
        @commit="set({ label: $event })"
      />
      <InspectorField
        :label="t('scoring.inspector.instructions')"
        :model-value="node.description"
        @commit="set({ description: $event || undefined })"
      />

      <!-- Type-specific -->
      <template v-if="node.type === 'boolean'">
        <InspectorField
          :label="t('scoring.inspector.pointsIfYes')"
          type="number"
          :model-value="node.points"
          @commit="set({ points: $event })"
        />
      </template>

      <!-- M13-01: grade 0 – scale; the highest grade gives the points. -->
      <template v-else-if="node.type === 'grade'">
        <div class="grid grid-cols-2 gap-2">
          <InspectorField
            :label="t('scoring.inspector.gradeScale')"
            type="number"
            :model-value="node.scale ?? 10"
            @commit="set({ scale: $event })"
          />
          <InspectorField
            :label="t('scoring.inspector.gradePoints')"
            type="number"
            :model-value="node.points"
            @commit="set({ points: $event })"
          />
        </div>
      </template>

      <template v-else-if="node.type === 'number'">
        <div class="grid grid-cols-2 gap-2">
          <InspectorField
            :label="t('scoring.inspector.pointsPerUnit')"
            type="number"
            :model-value="node.pointsPerUnit"
            @commit="set({ pointsPerUnit: $event })"
          />
          <InspectorField
            :label="t('scoring.inspector.unit')"
            :model-value="node.unit"
            :placeholder="t('scoring.inspector.unitPlaceholder')"
            @commit="set({ unit: $event || undefined })"
          />
          <InspectorField
            :label="t('scoring.inspector.min')"
            type="number"
            :model-value="node.min"
            @commit="set({ min: $event })"
          />
          <InspectorField
            :label="t('scoring.inspector.max')"
            type="number"
            :model-value="node.max"
            @commit="set({ max: $event })"
          />
        </div>
        <label class="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            class="size-4 accent-primary"
            :checked="node.integer === true"
            @change="set({ integer: ($event.target as HTMLInputElement).checked || undefined })"
          />
          {{ t('scoring.inspector.integer') }}
        </label>
      </template>

      <template v-else-if="node.type === 'select'">
        <div class="flex flex-col gap-2" data-testid="options">
          <p class="text-xs font-medium text-muted-foreground">
            {{ t('scoring.inspector.options') }}
          </p>
          <div
            v-for="(o, i) in node.options"
            :key="i"
            class="grid grid-cols-[1fr_1fr_4.5rem_auto] items-end gap-1"
          >
            <InspectorField
              :label="t('rankings.inspector.id')"
              :model-value="o.id"
              @commit="setOption(i, { id: String($event) })"
            />
            <InspectorField
              :label="t('common.label')"
              :model-value="o.label"
              @commit="setOption(i, { label: String($event) })"
            />
            <InspectorField
              :label="t('scheduling.export.points')"
              type="number"
              :model-value="o.points"
              @commit="setOption(i, { points: $event as number })"
            />
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="t('scoring.inspector.removeOption', { option: o.label })"
              @click="removeOption(i)"
              ><XIcon
            /></Button>
          </div>
          <Button variant="outline" size="sm" class="self-start" @click="addOption"
            ><PlusIcon /> {{ t('scoring.inspector.option') }}</Button
          >
        </div>
      </template>

      <template v-else-if="node.type === 'group'">
        <div class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground" :for="`agg-${nodeKey}`">{{
            t('scoring.inspector.aggregate')
          }}</label>
          <NativeSelect
            :id="`agg-${nodeKey}`"
            class="w-full"
            :model-value="node.aggregate"
            :aria-label="t('scoring.inspector.aggregate')"
            @update:model-value="set({ aggregate: $event })"
          >
            <NativeSelectOption value="sum">{{ t('scoring.inspector.sum') }}</NativeSelectOption>
            <NativeSelectOption value="max">{{
              t('scoring.inspector.highest')
            }}</NativeSelectOption>
            <NativeSelectOption value="min">{{ t('scoring.inspector.lowest') }}</NativeSelectOption>
          </NativeSelect>
        </div>
        <div class="flex flex-col gap-1">
          <label class="text-xs font-medium text-muted-foreground" :for="`choice-${nodeKey}`">{{
            t('scoring.inspector.choice')
          }}</label>
          <NativeSelect
            :id="`choice-${nodeKey}`"
            class="w-full"
            :model-value="choice"
            @update:model-value="setChoice(String($event) as Choice)"
          >
            <NativeSelectOption
              v-for="c in ['any', 'one', 'atMostOne', 'atLeastOne', 'range'] as const"
              :key="c"
              :value="c"
              >{{ t(`scoring.inspector.choices.${c}`) }}</NativeSelectOption
            >
          </NativeSelect>
        </div>
        <div v-if="choice === 'range'" class="grid grid-cols-2 gap-2">
          <InspectorField
            :label="t('scoring.inspector.selectionMin')"
            type="number"
            :model-value="node.selection?.min"
            @commit="setNested('selection', 'min', $event)"
          />
          <InspectorField
            :label="t('scoring.inspector.selectionMax')"
            type="number"
            :model-value="node.selection?.max"
            @commit="setNested('selection', 'max', $event)"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <InspectorField
            :label="t('scoring.inspector.clampMin')"
            type="number"
            :model-value="node.clamp?.min"
            @commit="setNested('clamp', 'min', $event)"
          />
          <InspectorField
            :label="t('scoring.inspector.clampMax')"
            type="number"
            :model-value="node.clamp?.max"
            @commit="setNested('clamp', 'max', $event)"
          />
        </div>
        <div class="grid grid-cols-2 gap-2">
          <InspectorField
            :label="t('scoring.inspector.objects')"
            type="number"
            :model-value="node.distribute?.objects"
            :hint="t('scoring.inspector.objectsHint')"
            @commit="setDistribution('objects', $event)"
          />
          <InspectorField
            v-if="node.distribute"
            :label="t('scoring.inspector.remainder')"
            :model-value="node.distribute.remainder"
            :placeholder="t('scoring.field.notCounted')"
            @commit="setDistribution('remainder', $event)"
          />
        </div>
      </template>

      <label
        v-if="node.type !== 'group'"
        class="flex items-center gap-2 text-sm pointer-coarse:min-h-11"
      >
        <input
          type="checkbox"
          class="size-4 accent-primary"
          :checked="node.required === true"
          @change="set({ required: ($event.target as HTMLInputElement).checked || undefined })"
        />
        {{ t('scoring.inspector.required') }}
      </label>
      <label v-if="!isRoot" class="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          class="size-4 accent-primary"
          :checked="node.deduction === true"
          @change="set({ deduction: ($event.target as HTMLInputElement).checked || undefined })"
        />
        {{ t('scoring.inspector.deduction') }}
      </label>

      <!-- Placement: the inspector equivalent of rewiring the output -->
      <div v-if="!isRoot" class="flex flex-col gap-1">
        <label class="text-xs font-medium text-muted-foreground" :for="`parent-${nodeKey}`">{{
          t('scoring.inspector.parent')
        }}</label>
        <div class="flex gap-1">
          <NativeSelect
            :id="`parent-${nodeKey}`"
            class="min-w-0 flex-1"
            :model-value="parent ?? ''"
            :aria-label="t('scoring.inspector.parent')"
            @update:model-value="move(String($event), Number.MAX_SAFE_INTEGER)"
          >
            <NativeSelectOption v-for="g in groups" :key="g.key" :value="g.key">
              {{ g.key === '' ? t('judging.sheet.total') : g.node.label || g.node.id }}
            </NativeSelectOption>
          </NativeSelect>
          <Button
            variant="outline"
            size="icon-sm"
            :aria-label="t('scoring.inspector.moveUp')"
            :disabled="index === 0"
            @click="move(parent!, index - 1)"
            ><ArrowUpIcon
          /></Button>
          <Button
            variant="outline"
            size="icon-sm"
            :aria-label="t('scoring.inspector.moveDown')"
            :disabled="index >= siblings - 1"
            @click="move(parent!, index + 2)"
            ><ArrowDownIcon
          /></Button>
        </div>
      </div>

      <template v-if="isRoot">
        <InspectorField
          :label="t('scoring.inspector.precision')"
          type="number"
          :model-value="precision"
          placeholder="2"
          @commit="emit('apply', { ...def, precision: $event } as Draft)"
        />
        <label class="flex items-center gap-2 text-sm" data-testid="zero-points-toggle">
          <input
            type="checkbox"
            class="size-4 accent-primary"
            :checked="zeroTime !== undefined"
            @change="
              setZeroTime(
                ($event.target as HTMLInputElement).checked
                  ? DEFAULT_ZERO_POINTS_TIME_MS
                  : undefined,
              )
            "
          />
          {{ t('scoring.inspector.zeroPointsTime') }}
        </label>
        <InspectorField
          v-if="zeroTime !== undefined"
          data-testid="zero-points-seconds"
          :label="t('scoring.inspector.zeroPointsSeconds')"
          type="number"
          :model-value="zeroTime / 1000"
          :hint="t('scoring.inspector.zeroPointsHint')"
          @commit="
            setZeroTime(
              typeof $event === 'number' && $event >= 0 ? Math.round($event * 1000) : zeroTime,
            )
          "
        />
      </template>

      <!-- Condition: the inspector equivalent of the enable terminal -->
      <div v-if="!isRoot" class="flex flex-col gap-2 rounded-md border p-2" data-testid="condition">
        <p class="text-xs font-medium text-muted-foreground">
          {{ t('scoring.inspector.onlyWhen') }}
        </p>
        <template v-if="flat">
          <p v-if="!flat.clauses.length" class="text-sm text-muted-foreground">
            {{ t('scoring.inspector.always') }}
          </p>
          <NativeSelect
            v-if="flat.clauses.length > 1"
            :model-value="flat.join"
            :aria-label="t('scoring.inspector.combineRules')"
            @update:model-value="setClauses(flat.clauses, $event === 'any' ? 'any' : 'all')"
          >
            <NativeSelectOption value="all">{{ t('scoring.inspector.all') }}</NativeSelectOption>
            <NativeSelectOption value="any">{{ t('scoring.inspector.any') }}</NativeSelectOption>
          </NativeSelect>
          <div
            v-for="(c, i) in flat.clauses"
            :key="i"
            class="flex flex-wrap items-center gap-1"
            :data-clause="i"
          >
            <label v-if="c.negated || c.op === 'in'" class="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                :checked="c.negated"
                @change="setClause(i, { negated: ($event.target as HTMLInputElement).checked })"
              />
              {{ t('scoring.inspector.not') }}
            </label>
            <NativeSelect
              :model-value="c.ref"
              :aria-label="t('scoring.inspector.criterion')"
              size="sm"
              @update:model-value="changeRef(i, String($event))"
            >
              <NativeSelectOption v-for="r in refs" :key="r.key" :value="r.node.id">{{
                r.node.label || r.node.id
              }}</NativeSelectOption>
            </NativeSelect>
            <NativeSelect
              :model-value="c.op"
              :aria-label="t('scoring.inspector.comparison')"
              size="sm"
              @update:model-value="changeOp(i, String($event))"
            >
              <NativeSelectOption
                v-for="o in opsFor(refNode(c.ref))"
                :key="o.value"
                :value="o.value"
                >{{ o.label }}</NativeSelectOption
              >
            </NativeSelect>
            <template v-if="c.op !== 'set' && c.op !== 'unset'">
              <NativeSelect
                v-if="refNode(c.ref)?.type === 'boolean'"
                :model-value="String(c.value)"
                :aria-label="t('scoring.inspector.value')"
                size="sm"
                @update:model-value="setClause(i, { value: $event === 'true' })"
              >
                <NativeSelectOption value="true">{{ t('common.yes') }}</NativeSelectOption>
                <NativeSelectOption value="false">{{ t('common.no') }}</NativeSelectOption>
              </NativeSelect>
              <template v-else-if="refNode(c.ref)?.type === 'select'">
                <span v-if="c.op === 'in'" class="flex flex-wrap gap-2">
                  <label
                    v-for="o in (refNode(c.ref) as { options: SelectOption[] }).options"
                    :key="o.id"
                    class="flex items-center gap-1 text-xs"
                  >
                    <input
                      type="checkbox"
                      :checked="Array.isArray(c.value) && c.value.includes(o.id)"
                      @change="toggleIn(i, o.id, ($event.target as HTMLInputElement).checked)"
                    />
                    {{ o.label }}
                  </label>
                </span>
                <NativeSelect
                  v-else
                  :model-value="String(c.value)"
                  :aria-label="t('scoring.inspector.value')"
                  size="sm"
                  @update:model-value="setClause(i, { value: String($event) })"
                >
                  <NativeSelectOption
                    v-for="o in (refNode(c.ref) as { options: SelectOption[] }).options"
                    :key="o.id"
                    :value="o.id"
                    >{{ o.label }}</NativeSelectOption
                  >
                </NativeSelect>
              </template>
              <InspectorField
                v-else
                class="w-20"
                :label="t('scoring.inspector.value')"
                type="number"
                :model-value="c.value"
                @commit="setClause(i, { value: $event ?? 0 })"
              />
            </template>
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="t('scoring.inspector.removeRule')"
              @click="setClauses(flat.clauses.filter((_, j) => j !== i))"
              ><XIcon
            /></Button>
          </div>
          <Button
            v-if="refs.length"
            variant="outline"
            size="sm"
            class="self-start"
            @click="addClause"
            ><PlusIcon /> {{ t('scoring.inspector.rule') }}</Button
          >
        </template>
        <template v-else>
          <p class="text-xs text-muted-foreground">
            {{ t('scoring.inspector.rawHint') }}
          </p>
          <Textarea
            v-model="rawCondition"
            class="min-h-28 font-mono text-xs"
            :aria-label="t('scoring.inspector.rawCondition')"
            spellcheck="false"
            @blur="applyRaw"
          />
          <p v-if="rawError" class="text-xs text-destructive">{{ rawError }}</p>
        </template>
      </div>

      <details class="group border-t pt-3">
        <summary class="cursor-pointer text-sm font-medium pointer-coarse:min-h-11">
          {{ t('diagram.advanced') }}
        </summary>
        <div class="mt-3 flex flex-col gap-3">
          <InspectorField
            :label="t('rankings.inspector.id')"
            :model-value="node.id"
            :hint="t('scoring.inspector.idHint')"
            @commit="set({ id: $event })"
          />
          <InspectorField
            v-if="node.type === 'group'"
            :label="t('scoring.inspector.empty')"
            type="number"
            :model-value="node.empty"
            placeholder="0"
            @commit="set({ empty: $event })"
          />
        </div>
      </details>
    </fieldset>
  </div>
</template>
