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
</script>

<template>
  <span
    :class="
      cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium',
        large && 'px-4 py-1.5 text-[clamp(1.125rem,2.2vh,1.5rem)]',
        offline
          ? 'border-warning-edge bg-warning-surface text-warning-ink'
          : 'border-success-edge bg-success-surface text-success-ink',
      )
    "
    role="status"
    data-testid="live-indicator"
    :data-status="offline ? 'offline' : status"
  >
    <span
      :class="cn('size-2 rounded-full', offline ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse')"
      aria-hidden="true"
    />
    {{ label }}
  </span>
</template>
