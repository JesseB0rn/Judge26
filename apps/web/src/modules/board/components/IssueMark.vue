<script setup lang="ts">
import { t } from '@/i18n'
import { TriangleAlertIcon } from '@lucide/vue'

/** E3-04 (ANI-79): a schedule conflict on the card it concerns; the reasons on hover. */
defineProps<{ reasons: string[] }>()
</script>

<template>
  <span
    v-if="reasons.length"
    class="inline-flex shrink-0 text-warning"
    :title="reasons.join('\n')"
    data-testid="card-conflict"
  >
    <TriangleAlertIcon class="size-3.5" aria-hidden="true" />
    <span class="sr-only">{{ t('board.conflict', { reasons: reasons.join(' ') }) }}</span>
  </span>
</template>
