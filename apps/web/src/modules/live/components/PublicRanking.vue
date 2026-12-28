<script setup lang="ts">
import FoldOut from '@/shared/components/FoldOut.vue'
import { scrollBehavior } from '@/shared/motion'
import { StarIcon } from '@lucide/vue'
import { useFollowed } from '../follow'
import { t } from '@/i18n'
import { computed } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import RankingTable from '@/modules/rankings/components/RankingTable.vue'
import FilterChips from '@/shared/components/FilterChips.vue'
import { formatDateTime } from '@/shared/format'
import { isProvisional, pickRanking, progressFromCounts } from '../lib'
import type { PublicRanking, RankingSource } from '../types'
import ProgressBar from './ProgressBar.vue'
import ResultsGrid from '@/modules/headToHead/components/ResultsGrid.vue'
import PlacingTable from '@/modules/headToHead/components/PlacingTable.vue'
import StandingsTable from '@/modules/headToHead/components/StandingsTable.vue'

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
// E4-04: followed teams of this category, pinned above the ranking.
const { followed, toggle } = useFollowed()
const pinned = computed(() =>
  (shown.value?.ranking.result.entries ?? []).filter((e) => followed.value.includes(e.team)),
)
function scrollTo(name: string) {
  document
    .querySelector(`[data-testid=ranking] [data-team="${CSS.escape(name)}"]`)
    ?.scrollIntoView({ block: 'center', behavior: scrollBehavior() })
}
const both = computed(() => !!props.ranking.official && !!props.ranking.live)
const provisional = computed(
  () => !!shown.value && isProvisional(props.ranking, shown.value.source),
)
const progress = computed(() => progressFromCounts(props.ranking.progress))
// M12-14: head to head, the standings with their own columns, and the results grid.
const standings = computed(() =>
  shown.value ? (props.ranking.standings?.[shown.value.source] ?? null) : null,
)
const gridTeams = computed(() =>
  (standings.value?.entries ?? [])
    .map((e) => ({ id: e.team, name: e.name }))
    .sort((a, b) => a.name.localeCompare(b.name)),
)
const sourceModel = computed({
  get: () => shown.value?.source ?? '',
  set: (value: string) => (source.value = value as RankingSource),
})
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="public-ranking">
    <Alert v-if="!shown" data-testid="not-published">
      <!-- M13-13: a judged category shows nothing but that it is being judged. -->
      <AlertDescription>{{
        ranking.category.format === 'judged'
          ? t('judged.publication.beingJudged')
          : t('live.ranking.notPublished')
      }}</AlertDescription>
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
      <p v-if="standings" class="text-sm text-muted-foreground" data-testid="ranked-by">
        {{
          standings.placing
            ? t('headToHead.placing.explanation')
            : t('headToHead.standings.explanation')
        }}
      </p>
      <p v-else class="text-sm text-muted-foreground" data-testid="ranked-by">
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
      <!-- E4-04: the teams this device follows, with their place, above the ranking. -->
      <!-- -mb-4: the gap after it unfolds with it. -->
      <FoldOut :open="!!pinned.length" class="-mb-4"
        ><section class="flex flex-col gap-2 pb-4" data-testid="following">
          <h3 class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {{ t('live.follow.title') }}
          </h3>
          <ul class="flex flex-wrap gap-2">
            <li v-for="entry in pinned" :key="entry.team">
              <button
                type="button"
                class="flex min-h-11 items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left hover:bg-muted"
                :data-team="entry.name"
                @click="scrollTo(entry.name)"
              >
                <StarIcon
                  class="size-4 fill-highlight text-highlight-foreground"
                  aria-hidden="true"
                />
                <span class="numeral text-lg font-bold">{{ entry.rank ?? '–' }}</span>
                <span class="font-medium">{{ entry.name }}</span>
              </button>
            </li>
          </ul>
        </section></FoldOut
      >
      <template v-if="standings">
        <template v-if="standings.placing">
          <PlacingTable :placing="standings.placing" :mine="mine" />
          <h3 class="text-lg font-semibold">{{ t('headToHead.placing.before') }}</h3>
        </template>
        <StandingsTable :standings="standings" :mine="mine" />
        <section v-if="ranking.games?.length" class="flex flex-col gap-2">
          <h3 class="text-lg font-semibold">{{ t('headToHead.grid.title') }}</h3>
          <ResultsGrid :teams="gridTeams" :games="ranking.games" />
        </section>
      </template>
      <RankingTable
        v-else
        :ranking="shown.ranking.result"
        :config="shown.ranking.config"
        :seconds-only="secondsOnly"
        :changes-key="`${ranking.category.id}:${shown.source}`"
        :mine="mine"
        :followed="followed"
        @follow="toggle"
      />
    </template>
  </div>
</template>
