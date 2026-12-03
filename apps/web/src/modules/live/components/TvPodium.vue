<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { decimalsOfResolution } from '@judge26/ranking-engine'
import { formatValue } from '@/modules/rankings/lib'
import { podiumOf, type PodiumStep } from '../lib'
import type { PublicTeam, PublishedRanking } from '../types'

/**
 * The podium (E2-04, ANI-82 in docs/design-review/POLISH-ROADMAP.md): the official top three
 * of a category, revealed third, second, first, the way an award ceremony reads them out.
 * Second stands left, first in the middle in Scoreboard Yellow, third right.
 */
const props = defineProps<{
  ranking: PublishedRanking
  teams: Record<string, PublicTeam>
  secondsOnly?: boolean
}>()

const steps = computed(() => podiumOf(props.ranking.result.entries))
/** Left to right: 2, 1, 3. */
const shown = computed(() =>
  [2, 1, 3]
    .map((rank) => steps.value.find((s) => s.rank === rank))
    .filter((s): s is PodiumStep => !!s),
)
const key = computed(() => props.ranking.result.keys[0])
const decimals = computed(() => decimalsOfResolution(props.ranking.config.timeResolutionMs))

/** Reveal order: third, then second, then first (seconds after the podium appears). */
const DELAY = { 3: 0.6, 2: 2.6, 1: 4.8 } as const
const HEIGHT = { 1: '62%', 2: '44%', 3: '32%' } as const
const where = (team: string) =>
  [props.teams[team]?.organization, props.teams[team]?.country].filter(Boolean).join(' · ')
</script>

<template>
  <div class="flex h-full flex-col" data-testid="tv-podium">
    <div class="flex min-h-0 flex-1 items-end justify-center gap-[2vw]">
      <div
        v-for="step in shown"
        :key="step.rank"
        class="j-podium-step flex h-full w-[28vw] max-w-[34rem] min-w-0 flex-col justify-end"
        :style="{ '--delay': `${DELAY[step.rank]}s` }"
        :data-rank="step.rank"
        data-testid="tv-podium-step"
      >
        <div class="mb-[2vh] flex min-w-0 flex-col items-center gap-[1vh] text-center">
          <template v-for="entry in step.entries" :key="entry.team">
            <p
              class="max-w-full font-bold break-words"
              :class="
                step.rank === 1
                  ? 'text-[clamp(2rem,5.5vh,5rem)]'
                  : 'text-[clamp(1.5rem,4vh,3.5rem)]'
              "
              data-testid="tv-podium-team"
            >
              {{ entry.name }}
            </p>
            <p
              v-if="where(entry.team)"
              class="max-w-full truncate text-[clamp(1rem,2.4vh,2rem)] text-slate-400"
            >
              {{ where(entry.team) }}
            </p>
          </template>
          <p
            v-if="key"
            class="display-number mt-[0.5vh] text-[clamp(1.25rem,3.2vh,2.75rem)] font-semibold text-slate-300"
          >
            {{ formatValue(step.entries[0]!.values[0] ?? null, key.field, decimals, secondsOnly) }}
            <span class="text-[0.6em] font-medium tracking-wider text-slate-500 uppercase">{{
              key.label
            }}</span>
          </p>
        </div>
        <div
          class="flex items-start justify-center rounded-t-2xl pt-[2vh]"
          :class="
            step.rank === 1
              ? 'bg-highlight text-highlight-foreground'
              : 'bg-slate-800 text-slate-100'
          "
          :style="{ height: HEIGHT[step.rank] }"
        >
          <span class="display-number text-[clamp(4rem,14vh,12rem)] font-bold">{{
            step.rank
          }}</span>
          <span class="sr-only">{{ t('live.tv.place', { rank: step.rank }) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
