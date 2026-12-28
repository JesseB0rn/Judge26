<script setup lang="ts">
import FoldCell from '@/shared/components/FoldCell.vue'
import { scrollBehavior } from '@/shared/motion'
import { t } from '@/i18n'
import { computed, ref } from 'vue'
import { ChevronRightIcon, StarIcon } from '@lucide/vue'
import { decimalsOfResolution, type Ranking, type RankingConfig } from '@judge26/ranking-engine'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatValue } from '../lib'
import ResultTree from './ResultTree.vue'
import RankMove from './RankMove.vue'
import { useRankChanges } from '../changes'

/** Ranking with key values, tie-break information and per-team explanations. */
const props = defineProps<{
  ranking: Ranking
  config: RankingConfig
  /** Run times as seconds only instead of minutes:seconds. */
  secondsOnly?: boolean
  /**
   * E2-03: for a ranking that updates live, a stable key (the category) under which its changes
   * are tracked: rows glide to their new place, a move shows ▲/▼, a new score glows. Leave it
   * out for fixed rankings such as snapshots.
   */
  changesKey?: string
  /**
   * E4-02 (ANI-80): the team a reader came for (the QR code on its parking label): its row is
   * marked and scrolled into view once.
   */
  mine?: string
  /** E4-04: followed team ids; given, each row gets a star to follow or unfollow. */
  followed?: readonly string[]
}>()
const emit = defineEmits<{ follow: [team: string] }>()
let revealed = false
/** Scrolls the reader's team into view the first time its row renders. */
function reveal(el: unknown) {
  const row = (el as { $el?: Element } | null)?.$el ?? (el as Element | null)
  if (revealed || !(row instanceof Element)) return
  revealed = true
  requestAnimationFrame(() => row.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() }))
}
const { change } = useRankChanges(
  () => props.changesKey,
  () => props.ranking.entries,
)
// Times as precise as the ranking used them (the event's precision, M10-19/M10-20).
const decimals = computed(() => decimalsOfResolution(props.config.timeResolutionMs))
const expanded = ref(new Set<string>())

function toggle(team: string) {
  const next = new Set(expanded.value)
  if (next.has(team)) next.delete(team)
  else next.add(team)
  expanded.value = next
}

const sources = () => [
  ...new Set(
    props.config.ranking.keys.map((k) => ('calc' in k.source ? k.source.calc : k.source.round)),
  ),
]
const decided = (d: number | 'name' | null, rank: number | null) =>
  d === null
    ? rank === 1
      ? t('rankings.table.leader')
      : ''
    : d === 'name'
      ? t('rankings.table.byName')
      : t('rankings.table.by', { key: props.ranking.keys[d]?.label ?? '' })
</script>

<template>
  <Table data-testid="ranking">
    <TableHeader>
      <TableRow>
        <TableHead class="w-16">{{ t('live.tv.rank') }}</TableHead>
        <TableHead>{{ t('teams.team') }}</TableHead>
        <!-- D4-07: on phones only the first key (what teams are ranked by) keeps a column. -->
        <TableHead
          v-for="(key, i) in ranking.keys"
          :key="key.label"
          class="text-right"
          :class="i > 0 && 'hidden sm:table-cell'"
          >{{ key.label }}</TableHead
        >
        <TableHead class="hidden md:table-cell">{{ t('rankings.table.decided') }}</TableHead>
        <TableHead class="w-0"
          ><span class="sr-only">{{ t('events.detail.details') }}</span></TableHead
        >
      </TableRow>
    </TableHeader>
    <!-- E2-03: a TransitionGroup body, so rows that change place glide there (FLIP). -->
    <TransitionGroup
      tag="tbody"
      name="j-list"
      data-slot="table-body"
      class="[&_tr:last-child]:border-0"
    >
      <template v-for="entry in ranking.entries" :key="entry.team">
        <TableRow
          :ref="(el) => entry.team === mine && reveal(el)"
          :data-team="entry.name"
          :data-mine="entry.team === mine || undefined"
          :data-rising="(change(entry.team)?.moved ?? 0) > 0 || undefined"
          :aria-current="entry.team === mine ? 'true' : undefined"
          :class="[
            change(entry.team)?.scored && 'j-flash',
            entry.team === mine && 'bg-primary/8 shadow-[inset_3px_0_0_var(--primary)]',
          ]"
        >
          <TableCell class="font-semibold tabular-nums" data-testid="rank">
            {{ entry.rank ?? '–'
            }}<span v-if="entry.shared" :title="t('rankings.table.shared')">=</span
            ><RankMove :change="change(entry.team)" />
          </TableCell>
          <TableCell>
            <button
              v-if="followed"
              type="button"
              class="-my-2 mr-1 -ml-2 inline-flex size-8 items-center justify-center rounded-full align-middle text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:size-10"
              :aria-pressed="followed.includes(entry.team)"
              :aria-label="t('live.follow.toggle', { team: entry.name })"
              data-testid="follow"
              @click="emit('follow', entry.team)"
            >
              <StarIcon
                class="size-4"
                :class="
                  followed.includes(entry.team) && 'j-land fill-highlight text-highlight-foreground'
                "
                aria-hidden="true"
              />
            </button>
            {{ entry.name }}
            <span
              v-if="entry.provisional"
              class="text-xs text-muted-foreground"
              :title="t('rankings.table.missingResults')"
            >
              ({{ t('live.provisional') }})</span
            >
            <!-- D4-07 (ANI-36): the other keys under the name on phones, not cut off. -->
            <span
              v-if="ranking.keys.length > 1"
              class="block text-xs text-muted-foreground tabular-nums sm:hidden"
              data-testid="secondary-keys"
              >{{
                entry.values
                  .slice(1)
                  .map(
                    (value, i) =>
                      `${ranking.keys[i + 1]!.label} ${formatValue(value, ranking.keys[i + 1]!.field, decimals, secondsOnly)}`,
                  )
                  .join(' · ')
              }}</span
            >
          </TableCell>
          <TableCell
            v-for="(value, i) in entry.values"
            :key="i"
            class="text-right tabular-nums"
            :class="i > 0 && 'hidden sm:table-cell'"
          >
            {{ formatValue(value, ranking.keys[i]!.field, decimals, secondsOnly) }}
          </TableCell>
          <TableCell class="hidden text-muted-foreground md:table-cell">{{
            decided(entry.decidedBy, entry.rank)
          }}</TableCell>
          <TableCell>
            <Button
              variant="ghost"
              size="icon-sm"
              :aria-label="t('rankings.table.explain', { team: entry.name })"
              :aria-expanded="expanded.has(entry.team)"
              @click="toggle(entry.team)"
            >
              <ChevronRightIcon
                class="j-chevron"
                :class="expanded.has(entry.team) && 'rotate-90'"
              />
            </Button>
          </TableCell>
        </TableRow>
        <TableRow v-if="expanded.has(entry.team)" class="j-fold-row">
          <FoldCell :colspan="ranking.keys.length + 4" class="bg-muted/30 whitespace-normal">
            <ul class="flex flex-col gap-2 text-sm" :data-testid="`explain-${entry.name}`">
              <ResultTree
                v-for="id in sources()"
                :key="id"
                :result="entry.results[id]!"
                :decimals="decimals"
                :seconds-only="secondsOnly"
              />
            </ul>
          </FoldCell>
        </TableRow>
      </template>
      <TableEmpty v-if="!ranking.entries.length" key="empty" :colspan="ranking.keys.length + 4">{{
        t('live.tv.noTeams')
      }}</TableEmpty>
    </TransitionGroup>
  </Table>
</template>
