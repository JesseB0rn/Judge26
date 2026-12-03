<script setup lang="ts">
import { RefreshCwIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'
import LiveIndicator from '@/modules/live/components/LiveIndicator.vue'
import type { LiveStatus } from '@/modules/live/useLiveUpdates'

/**
 * Says the page is live and when it last changed, with a small way to reload for recovery
 * (D3-02, ANI-21): status in the interface instead of a big Refresh button people tap
 * "just in case" (HIG feedback.md: "Consider integrating status feedback into your interface").
 * E2-01 (ANI-73): the reload is offered only when the live connection is lost; while live, a
 * Refresh button contradicts "updates by itself".
 */
defineProps<{ status: LiveStatus; updatedAt?: Date; loading?: boolean }>()
const emit = defineEmits<{ refresh: [] }>()
</script>

<template>
  <span class="inline-flex items-center gap-1" data-testid="live-refresh">
    <LiveIndicator :status="status" :updated-at="updatedAt" />
    <Button
      v-if="status === 'offline'"
      variant="ghost"
      size="icon"
      :aria-label="t('common.refresh')"
      :title="t('common.refresh')"
      :disabled="loading"
      data-testid="refresh"
      @click="emit('refresh')"
    >
      <RefreshCwIcon :class="{ 'animate-spin': loading }" />
    </Button>
  </span>
</template>
