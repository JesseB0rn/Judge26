<script setup lang="ts">
import { t } from '@/i18n'
import type { Outcome } from '../types'
import SegmentThumb from '@/shared/components/SegmentThumb.vue'

/** Did the run happen? Most games are "Scored"; the other two skip the score sheet. */
const props = defineProps<{
  modelValue: Outcome
  disabled?: boolean
  /** M15-22: a visit to a team's booth; no robot runs there. */
  judged?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Outcome] }>()

const OUTCOMES: Outcome[] = ['completed', 'disqualified', 'absent']
const label = (value: Outcome) =>
  props.judged && value === 'completed'
    ? t('judging.outcome.judged.completed')
    : t(`judging.outcome.${value}`)
const hint = (value: Outcome) =>
  props.judged && value !== 'disqualified'
    ? t(`judging.outcome.judged.${value}Hint`)
    : t(`judging.outcome.${value}Hint`)
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="t('judging.outcome.label')"
    class="relative isolate grid grid-cols-3 gap-1 rounded-xl border bg-muted/50 p-1"
    data-testid="outcome"
  >
    <SegmentThumb
      :current="modelValue"
      class="inset-y-1 rounded-lg ring-1 transition-colors"
      :class="
        modelValue === 'completed'
          ? 'bg-background shadow-sm ring-border'
          : 'bg-destructive/10 ring-destructive/40'
      "
    />
    <button
      v-for="value in OUTCOMES"
      :key="value"
      type="button"
      role="radio"
      :aria-checked="modelValue === value"
      :data-current="modelValue === value ? '' : undefined"
      :disabled="disabled"
      class="flex min-h-12 flex-col items-center justify-center rounded-lg px-2 py-1.5 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60"
      :class="
        modelValue === value
          ? value === 'completed'
            ? 'font-semibold'
            : 'font-semibold text-destructive'
          : 'text-muted-foreground hover:bg-background/60'
      "
      @click="emit('update:modelValue', value)"
    >
      <span class="text-base leading-tight">{{ label(value) }}</span>
      <span class="text-xs font-normal opacity-80">{{ hint(value) }}</span>
    </button>
  </div>
</template>
