<script setup lang="ts">
import { formatTime } from '@/shared/format'
import { t } from '@/i18n'
import { computed } from 'vue'
import { cn } from '@/lib/utils'
import type { LiveStatus } from '../useLiveUpdates'

/** Tells viewers whether what they see is current (M6-01, M6-T09). */
const props = defineProps<{
  status: LiveStatus
  stale?: boolean
  updatedAt?: Date
  /** TV size: read from across a hall (D1-06). */
  large?: boolean
}>()

const time = computed(() => (props.updatedAt ? formatTime(props.updatedAt, true) : undefined))
const offline = computed(() => props.stale || props.status === 'offline')
const label = computed(() => {
  if (offline.value) {
    return time.value
      ? t('live.indicator.offlineAt', { time: time.value })
      : t('live.indicator.offline')
  }
  if (props.status === 'connecting') return t('live.indicator.connecting')
  return time.value ? t('live.indicator.liveAt', { time: time.value }) : t('live.indicator.live')
})
/**
 * E2-01 (ANI-73 in docs/design-review/POLISH-ROADMAP.md): while the data is live, a quiet dot
 * and one word; the last check time (it ticks with every poll, not with every change) is in the
 * tooltip and for screen readers. Only a problem gets the loud pill.
 */
const short = computed(() => {
  if (offline.value) return label.value
  if (props.status === 'connecting') return t('live.indicator.connecting')
  return t('live.indicator.live')
})
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-2 text-xs font-medium',
        large && 'text-[clamp(1.125rem,2.2vh,1.5rem)]',
        offline
          ? cn(
              'rounded-full border border-warning-edge bg-warning-surface px-3 py-1 text-warning-ink',
              large && 'px-4 py-1.5',
            )
          : large
            ? 'text-slate-300'
            : 'text-muted-foreground',
      )
    "
    role="status"
    :title="offline ? undefined : label"
    data-testid="live-indicator"
    :data-status="offline ? 'offline' : status"
  >
    <span class="relative flex size-2" aria-hidden="true">
      <span
        v-if="!offline && status !== 'connecting'"
        class="absolute inset-0 rounded-full bg-emerald-500 opacity-60 motion-safe:animate-ping [animation-duration:2.4s]"
      />
      <span
        :class="
          cn(
            'relative size-2 rounded-full',
            offline
              ? 'bg-amber-500'
              : status === 'connecting'
                ? 'bg-muted-foreground'
                : 'bg-emerald-500',
          )
        "
      />
    </span>
    <span aria-hidden="true">{{ short }}</span>
    <span class="sr-only">{{ label }}</span>
  </span>
</template>
