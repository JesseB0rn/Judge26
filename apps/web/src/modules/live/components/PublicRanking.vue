<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import RankingTable from '@/modules/rankings/components/RankingTable.vue'
import FilterChips from '@/shared/components/FilterChips.vue'
import { formatDateTime } from '@/shared/format'
import { isProvisional, pickRanking, progressFromCounts } from '../lib'
import type { PublicRanking, RankingSource } from '../types'
import ProgressBar from './ProgressBar.vue'

/** Official and/or live ranking of one category, as published (M6-02, M6-03). */
const props = defineProps<{
  ranking: PublicRanking
  /** Run times as seconds only instead of minutes:seconds. */
  secondsOnly?: boolean
  /** E4-02: the team the reader came for. */
  mine?: string
}>()
const source = defineModel<RankingSource | ''>('source', { default: '' })

const shown = computed(() => pickRanking(props.ranking, source.value || undefined))
const both = computed(() => !!props.ranking.official && !!props.ranking.live)
const provisional = computed(
  () => !!shown.value && isProvisional(props.ranking, shown.value.source),
)
const progress = computed(() => progressFromCounts(props.ranking.progress))
const sourceModel = computed({
  get: () => shown.value?.source ?? '',
  set: (value: string) => (source.value = value as RankingSource),
})
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="public-ranking">
    <Alert v-if="!shown" data-testid="not-published">
      <AlertDescription>{{ t('live.ranking.notPublished') }}</AlertDescription>
    </Alert>
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          v-if="both"
          v-model="sourceModel"
          :label="t('categories.ranking')"
          required
          :options="[
            { value: 'official', label: t('live.ranking.official') },
            { value: 'live', label: t('live.ranking.live') },
          ]"
        />
        <p
          v-if="shown.source === 'official' && ranking.official"
          class="text-sm text-muted-foreground"
          data-testid="official-title"
        >
          <span class="font-medium text-foreground">{{ ranking.official.title }}</span>
          ·
          {{
            t('live.ranking.officialPublished', {
              date: formatDateTime(ranking.official.published_at),
            })
          }}
        </p>
        <p v-else class="text-sm text-muted-foreground" data-testid="live-title">
          <span class="font-medium text-foreground">{{ t('live.ranking.liveTitle') }}</span> ·
          {{ t('live.ranking.liveHint') }}
        </p>
      </div>
      <p class="text-sm text-muted-foreground" data-testid="ranked-by">
        {{
          t('live.rankedBy', {
            keys: shown.ranking.result.keys.map((k) => k.label).join(' › '),
          })
        }}
      </p>
      <!-- D5-01: on phones the ranking comes first; why it is provisional, below it. -->
      <Alert v-if="provisional" class="max-sm:order-last" data-testid="provisional">
        <AlertDescription>
          {{
            t('live.ranking.provisional', {
              open: progress.total - progress.done,
              total: progress.total,
            })
          }}
        </AlertDescription>
      </Alert>
      <ProgressBar v-if="shown.source === 'live'" class="max-sm:order-last" :progress="progress" />
      <RankingTable
        :ranking="shown.ranking.result"
        :config="shown.ranking.config"
        :seconds-only="secondsOnly"
        :changes-key="`${ranking.category.id}:${shown.source}`"
        :mine="mine"
      />
    </template>
  </div>
</template>
