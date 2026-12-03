<script setup lang="ts">
import { t } from '@/i18n'
import type { RankChange } from '../changes'

/** ▲ 2 / ▼ 1 beside a rank that just moved (E2-03, ANI-72 / ANI-85). */
defineProps<{ change?: RankChange; tv?: boolean }>()
/** A symbol, not a word: the same in every language; the screen-reader text says it. */
const arrow = (moved: number) => `${moved > 0 ? '▲' : '▼'}${Math.abs(moved)}`
</script>

<template>
  <span
    v-if="change && change.moved !== 0"
    class="ml-1.5 inline-flex items-baseline text-[0.75em] font-semibold whitespace-nowrap tabular-nums"
    :class="
      change.moved > 0
        ? tv
          ? 'text-emerald-300'
          : 'text-success'
        : tv
          ? 'text-slate-400'
          : 'text-muted-foreground'
    "
    data-testid="rank-move"
    :data-moved="change.moved"
  >
    <span aria-hidden="true">{{ arrow(change.moved) }}</span>
    <span class="sr-only">{{
      change.moved > 0
        ? t('rankings.table.movedUp', { n: change.moved })
        : t('rankings.table.movedDown', { n: -change.moved })
    }}</span>
  </span>
</template>
