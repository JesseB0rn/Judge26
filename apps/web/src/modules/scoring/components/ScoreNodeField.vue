<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { MinusIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DEFAULT_GRADE_SCALE,
  type Explanation,
  type ScoreValue,
  type ScoreValues,
  type ScoringNode,
} from '@judge26/scoring-engine'

/** One node of a generated score sheet (recursive for groups). */
const props = defineProps<{
  node: ScoringNode
  values: ScoreValues
  explanations: Map<string, Explanation>
  issues: Map<string, string[]>
  disabled?: boolean
  /** Ids of criteria/groups still missing before submission (highlighted). */
  missing?: string[]
  /** Large touch targets (judge view). */
  touch?: boolean
  /** Objects still to distribute when this count is an outcome of a distribution (M2-16). */
  remaining?: number
}>()
const emit = defineEmits<{ set: [id: string, value: ScoreValue | undefined] }>()

const explanation = computed(() => props.explanations.get(props.node.id))
const inactive = computed(() => explanation.value?.active === false)
const locked = computed(() => props.disabled || inactive.value)
const value = computed(() => props.values[props.node.id])
const nodeIssues = computed(() => props.issues.get(props.node.id) ?? [])
const fieldId = computed(() => `criterion-${props.node.id}`)
const isMissing = computed(() => props.missing?.includes(props.node.id) ?? false)
const choiceSize = computed(() => (props.touch ? 'touch' : 'lg'))
const iconSize = computed(() => (props.touch ? 'icon-touch' : 'icon-lg'))

const selectionHint = computed(() => {
  if (props.node.type !== 'group' || !props.node.selection) return ''
  const { min, max } = props.node.selection
  if (min !== undefined && min === max) return t('scoring.field.chooseExactly', { n: min })
  if (max !== undefined && min) return t('scoring.field.chooseRange', { min, max })
  if (max !== undefined) return t('scoring.field.chooseAtMost', { n: max })
  return t('scoring.field.chooseAtLeast', { n: min ?? '' })
})

/** A distribution group (M2-16): objects not yet counted in any outcome. */
const distribution = computed(() => {
  const node = props.node
  if (node.type !== 'group' || !node.distribute) return null
  const counted = node.children.reduce((sum, child) => {
    const v = props.values[child.id]
    const active = props.explanations.get(child.id)?.active !== false
    return active && typeof v === 'number' ? sum + v : sum
  }, 0)
  const { objects, remainder } = node.distribute
  return { objects, remainder, remaining: objects - counted }
})
const canIncrease = computed(() => props.remaining === undefined || props.remaining > 0)

function setNumber(raw: string | number) {
  if (raw === '' || raw === null) return emit('set', props.node.id, undefined)
  const n = typeof raw === 'number' ? raw : Number(raw)
  emit('set', props.node.id, Number.isNaN(n) ? undefined : n)
}

function step(delta: number) {
  if (props.node.type !== 'number') return
  const current = typeof value.value === 'number' ? value.value : 0
  let next = current + delta
  if (delta > 0 && props.remaining !== undefined)
    next = Math.min(next, current + Math.max(0, props.remaining))
  if (props.node.min !== undefined) next = Math.max(props.node.min, next)
  if (props.node.max !== undefined) next = Math.min(props.node.max, next)
  emit('set', props.node.id, next)
}

/** M13-01: the grades a judge can give, 0 – scale. */
const gradeSteps = computed(() =>
  props.node.type === 'grade'
    ? Array.from({ length: (props.node.scale ?? DEFAULT_GRADE_SCALE) + 1 }, (_, i) => i)
    : [],
)

const pointsLabel = (p: number) => (p > 0 ? `+${p}` : String(p))
</script>

<template>
  <fieldset
    v-if="node.type === 'group'"
    class="flex flex-col gap-3 rounded-lg border p-3"
    :class="{ 'opacity-50': inactive, 'border-warning-edge ring-2 ring-amber-200': isMissing }"
    :data-node="node.id"
    :data-missing="isMissing || undefined"
  >
    <legend class="flex w-full items-center gap-2 px-1 text-sm font-semibold">
      {{ node.label }}
      <span v-if="selectionHint" class="font-normal text-muted-foreground"
        >· {{ selectionHint }}</span
      >
      <span v-if="distribution" class="font-normal text-muted-foreground"
        >· {{ t('scoring.field.objects', { n: distribution.objects }) }}</span
      >
      <span v-if="node.deduction" class="font-normal text-destructive"
        >· {{ t('scoring.field.deduction') }}</span
      >
      <span class="ml-auto tabular-nums" data-testid="node-points">{{
        explanation?.points ?? 0
      }}</span>
    </legend>
    <p v-if="node.description" class="text-sm text-muted-foreground">{{ node.description }}</p>
    <p v-if="inactive" class="text-sm text-muted-foreground">{{ t('scoring.field.inactive') }}</p>
    <p v-for="msg in nodeIssues" :key="msg" class="text-sm text-destructive" role="alert">
      {{ msg }}
    </p>
    <ScoreNodeField
      v-for="child in node.children"
      :key="child.id"
      :node="child"
      :values="values"
      :explanations="explanations"
      :issues="issues"
      :disabled="disabled"
      :missing="missing"
      :touch="touch"
      :remaining="distribution?.remaining"
      @set="(id, v) => emit('set', id, v)"
    />
    <p
      v-if="distribution && distribution.remaining > 0"
      class="flex items-center justify-between rounded-md border border-dashed px-3 py-2 text-muted-foreground"
      :class="touch ? 'text-base' : 'text-sm'"
      data-testid="distribution-remainder"
    >
      <span>{{ distribution.remainder ?? t('scoring.field.notCounted') }}</span>
      <span class="tabular-nums">{{ distribution.remaining }}</span>
    </p>
  </fieldset>

  <div
    v-else
    class="flex flex-col gap-2 rounded-md bg-muted/40 p-3"
    :class="{ 'opacity-50': inactive, 'bg-warning-surface ring-2 ring-amber-300': isMissing }"
    :data-node="node.id"
    :data-missing="isMissing || undefined"
  >
    <!--
      D3-04 (ANI-23): the points are always in one trailing column, level with the label and
      with the group total above; the control goes below the label on phones, between label
      and points on wider screens.
    -->
    <div
      class="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(10rem,1fr)_auto_auto]"
    >
      <component
        :is="node.type === 'number' ? 'label' : 'span'"
        :id="`${fieldId}-label`"
        :for="node.type === 'number' ? fieldId : undefined"
        class="col-start-1 row-start-1 font-medium"
        :class="touch ? 'text-base' : 'text-sm'"
      >
        {{ node.label }}
        <span
          v-if="'required' in node && node.required"
          class="text-destructive"
          :aria-label="t('scoring.field.required')"
          >*</span
        >
      </component>

      <!-- Boolean: large yes/no buttons for touch screens. -->
      <div
        v-if="node.type === 'boolean'"
        role="group"
        :aria-labelledby="`${fieldId}-label`"
        class="col-span-2 row-start-2 flex gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1"
      >
        <Button
          type="button"
          :size="choiceSize"
          :variant="value === true ? 'default' : 'outline'"
          :aria-pressed="value === true"
          :disabled="locked"
          :class="{ 'min-w-28': touch }"
          @click="emit('set', node.id, value === true ? undefined : true)"
        >
          {{ t('scoring.field.yes') }} ({{ node.deduction ? '−' : '+' }}{{ node.points }})
        </Button>
        <Button
          type="button"
          :size="choiceSize"
          :variant="value === false ? 'secondary' : 'outline'"
          :aria-pressed="value === false"
          :disabled="locked"
          :class="{ 'min-w-20 aria-pressed:ring-2 aria-pressed:ring-foreground/30': touch }"
          @click="emit('set', node.id, value === false ? undefined : false)"
        >
          {{ t('scoring.field.no') }}
        </Button>
      </div>

      <div
        v-else-if="node.type === 'number'"
        class="col-span-2 row-start-2 flex items-center gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1"
      >
        <Button
          type="button"
          :size="iconSize"
          variant="outline"
          :disabled="locked"
          :aria-label="t('scoring.field.decrease')"
          @click="step(-1)"
        >
          <MinusIcon />
        </Button>
        <Input
          :id="fieldId"
          class="w-24 text-center tabular-nums"
          :class="{ 'h-12 text-lg font-semibold': touch }"
          type="number"
          inputmode="decimal"
          :min="node.min"
          :max="node.max"
          :step="node.integer ? 1 : 'any'"
          placeholder="0"
          :disabled="locked"
          :model-value="typeof value === 'number' ? value : ''"
          @update:model-value="setNumber"
        />
        <Button
          type="button"
          :size="iconSize"
          variant="outline"
          :disabled="locked || !canIncrease"
          :aria-label="t('scoring.field.increase')"
          @click="step(1)"
        >
          <PlusIcon />
        </Button>
        <span class="text-sm text-muted-foreground">
          {{ node.unit ?? '' }} × {{ node.pointsPerUnit }}
        </span>
      </div>

      <!-- M13-01: a grade 0 – scale, one button per grade; the points follow from the maximum. -->
      <div
        v-else-if="node.type === 'grade'"
        role="radiogroup"
        :aria-labelledby="`${fieldId}-label`"
        class="col-span-2 row-start-2 flex flex-wrap items-center gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1"
        data-testid="grade"
      >
        <Button
          v-for="grade in gradeSteps"
          :key="grade"
          type="button"
          :size="touch ? 'icon-touch' : 'icon-lg'"
          role="radio"
          :aria-checked="value === grade"
          :variant="value === grade ? 'default' : 'outline'"
          :disabled="locked"
          class="tabular-nums"
          @click="emit('set', node.id, value === grade ? undefined : grade)"
        >
          {{ grade }}
        </Button>
        <span class="text-sm text-muted-foreground">{{
          t('scoring.field.gradeOf', { points: node.points })
        }}</span>
      </div>

      <div
        v-else
        role="radiogroup"
        :aria-labelledby="`${fieldId}-label`"
        class="col-span-2 row-start-2 flex flex-wrap gap-1 sm:col-span-1 sm:col-start-2 sm:row-start-1"
      >
        <Button
          v-for="option in node.options"
          :key="option.id"
          type="button"
          :size="choiceSize"
          role="radio"
          :aria-checked="value === option.id"
          :variant="value === option.id ? 'default' : 'outline'"
          :disabled="locked"
          @click="emit('set', node.id, value === option.id ? undefined : option.id)"
        >
          {{ option.label }} ({{ pointsLabel(node.deduction ? -option.points : option.points) }})
        </Button>
      </div>

      <span
        class="col-start-2 row-start-1 w-12 text-right tabular-nums sm:col-start-3"
        :class="{ 'text-lg font-semibold': touch }"
        data-testid="node-points"
        >{{ explanation?.points ?? 0 }}</span
      >
    </div>
    <p v-if="node.description" class="text-sm text-muted-foreground">{{ node.description }}</p>
    <p v-if="inactive" class="text-sm text-muted-foreground">{{ t('scoring.field.inactive') }}</p>
    <p v-for="msg in nodeIssues" :key="msg" class="text-sm text-destructive" role="alert">
      {{ msg }}
    </p>
  </div>
</template>
