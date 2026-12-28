<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { decimalsOfResolution } from '@judge26/ranking-engine'
import { formatValue } from '@/modules/rankings/lib'
import { useRankChanges } from '@/modules/rankings/changes'
import RankMove from '@/modules/rankings/components/RankMove.vue'
import { pageOf } from '../lib'
import type { PublicTeam, PublishedRanking } from '../types'

/** A page of a ranking in large type for a TV (M6-05). */
const props = defineProps<{
  ranking: PublishedRanking
  teams: Record<string, PublicTeam>
  page: number
  perPage: number
  /** Run times as seconds only instead of minutes:seconds. */
  secondsOnly?: boolean
  /** E2-03: the category, under which changes of this ranking are tracked across slides. */
  changesKey?: string
}>()
const { change } = useRankChanges(
  () => props.changesKey,
  () => props.ranking.result.entries,
)

const rows = computed(() => pageOf(props.ranking.result.entries, props.page, props.perPage))
const keys = computed(() => props.ranking.result.keys)
// The event's run time precision, as the server ranked with (M10-19/M10-20).
const decimals = computed(() => decimalsOfResolution(props.ranking.config.timeResolutionMs))
</script>

<template>
  <!-- D5-02 (ANI-41): the rule, so 195 above 205 does not look like a mistake. -->
  <p
    v-if="keys.length"
    class="mb-2 text-slate-300"
    style="font-size: calc(var(--tv-base, 1.5rem) * 0.75)"
    data-testid="tv-ranked-by"
  >
    {{ t('live.rankedBy', { keys: keys.map((k) => k.label).join(' › ') }) }}
  </p>
  <table
    class="w-full border-separate border-spacing-y-1.5 text-(length:--tv-base,clamp(1.5rem,3.2vh,3rem))"
  >
    <thead>
      <tr class="text-left text-[0.75em] tracking-wider whitespace-nowrap text-slate-400 uppercase">
        <th class="w-[3.5em] px-4 font-medium">{{ t('live.tv.rank') }}</th>
        <th class="px-4 font-medium">{{ t('teams.team') }}</th>
        <th
          v-for="(key, k) in keys"
          :key="key.label"
          class="px-4 text-right font-medium"
          :class="k === 0 && 'text-slate-100'"
        >
          {{ key.label }}
        </th>
      </tr>
    </thead>
    <!-- E1-02 (ANI-71): when a score moves a team, its row glides to the new place. -->
    <TransitionGroup tag="tbody" name="j-list">
      <tr
        v-for="entry in rows"
        :key="entry.team"
        class="bg-slate-800/70 [--row-surface:var(--color-slate-800)]"
        :class="change(entry.team)?.scored && 'j-flash'"
        :data-team="entry.name"
        :data-rising="(change(entry.team)?.moved ?? 0) > 0 || undefined"
        data-testid="tv-ranking-row"
      >
        <td class="rounded-l-lg px-4 py-[0.35em] font-bold tabular-nums">
          {{ entry.rank ?? '–' }}<span v-if="entry.shared" class="text-slate-400">=</span
          ><RankMove tv :change="change(entry.team)" />
        </td>
        <!-- E2-02: one line per team; a long school name is cut, never wrapped (rows keep their height). -->
        <td class="w-full max-w-0 px-4 py-[0.35em]">
          <div class="flex min-w-0 items-baseline gap-3 whitespace-nowrap">
            <span class="max-w-full shrink-0 truncate font-semibold"
              >{{ entry.name
              }}<span
                v-if="entry.provisional"
                class="ml-1 align-super text-[0.75em] font-normal text-slate-400"
                :title="t('live.provisional')"
                data-testid="tv-provisional-mark"
                ><span aria-hidden="true">*</span
                ><span class="sr-only">{{ t('live.provisional') }}</span></span
              ></span
            >
            <span
              v-if="teams[entry.team]?.organization || teams[entry.team]?.country"
              class="min-w-0 truncate text-[0.75em] text-slate-400"
            >
              {{
                [teams[entry.team]?.organization, teams[entry.team]?.country]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </span>
          </div>
        </td>
        <td
          v-for="(value, i) in entry.values"
          :key="i"
          class="px-4 py-[0.35em] text-right whitespace-nowrap tabular-nums last:rounded-r-lg"
          :class="i === 0 ? 'font-bold' : 'text-slate-300'"
        >
          {{ formatValue(value, keys[i]!.field, decimals, secondsOnly) }}
        </td>
      </tr>
    </TransitionGroup>
  </table>
  <p v-if="!ranking.result.entries.length" class="text-2xl text-slate-400">
    {{ t('live.tv.noTeams') }}
  </p>
</template>
