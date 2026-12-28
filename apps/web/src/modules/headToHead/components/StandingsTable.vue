<script setup lang="ts">
import FoldCell from '@/shared/components/FoldCell.vue'
import { t } from '@/i18n'
import { ref } from 'vue'
import { ChevronRightIcon } from '@lucide/vue'
import type { Standings, StandingsKey } from '@judge26/match-engine'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatScore } from '@/modules/judging/headToHead'

/**
 * RoboSports standings (M12-14): points, then fewer violations, then the ball score the team's
 * opponents were left with (rules 7.9.1, 7.9.2). Each row opens the team's games.
 */
const props = defineProps<{
  standings: Standings
  /** E4-02: the team a reader came for; its row is marked. */
  mine?: string
}>()

const expanded = ref(new Set<string>())
function toggle(team: string) {
  const next = new Set(expanded.value)
  if (next.has(team)) next.delete(team)
  else next.add(team)
  expanded.value = next
}

const names = () => new Map(props.standings.entries.map((e) => [e.team, e.name]))
const decided = (key: StandingsKey | 'additionalMatches' | null, rank: number) =>
  key === null
    ? rank === 1
      ? t('rankings.table.leader')
      : ''
    : t('rankings.table.by', { key: t(`headToHead.standings.keys.${key}`) })
</script>

<template>
  <Table data-testid="standings">
    <TableHeader>
      <TableRow>
        <TableHead class="w-12">{{ t('headToHead.standings.rank') }}</TableHead>
        <TableHead>{{ t('headToHead.standings.team') }}</TableHead>
        <TableHead class="text-right">{{ t('headToHead.standings.played') }}</TableHead>
        <TableHead class="text-right" :title="t('headToHead.standings.wtlLong')">{{
          t('headToHead.standings.wtl')
        }}</TableHead>
        <TableHead class="text-right">{{ t('headToHead.standings.keys.points') }}</TableHead>
        <TableHead class="text-right">{{ t('headToHead.standings.keys.violations') }}</TableHead>
        <TableHead class="text-right" :title="t('headToHead.standings.opponentBallScoreLong')">{{
          t('headToHead.standings.keys.opponentBallScore')
        }}</TableHead>
        <TableHead class="hidden sm:table-cell">{{
          t('headToHead.standings.decidedBy')
        }}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableEmpty v-if="!standings.entries.length" :colspan="8">{{
        t('headToHead.standings.empty')
      }}</TableEmpty>
      <template v-for="entry in standings.entries" :key="entry.team">
        <TableRow
          :class="entry.team === mine ? 'bg-highlight/40' : ''"
          :data-team="entry.team"
          data-testid="standings-row"
        >
          <TableCell class="font-semibold tabular-nums"
            >{{ entry.shared ? '=' : '' }}{{ entry.rank }}</TableCell
          >
          <TableCell>
            <Button
              variant="ghost"
              size="sm"
              class="-ml-2 h-auto min-h-8 justify-start px-2 text-left font-medium whitespace-normal"
              :aria-expanded="expanded.has(entry.team)"
              @click="toggle(entry.team)"
            >
              <ChevronRightIcon
                class="j-chevron size-4 shrink-0"
                :class="expanded.has(entry.team) && 'rotate-90'"
              />
              {{ entry.name }}
            </Button>
            <span
              v-if="entry.provisional"
              class="ml-1 text-xs text-muted-foreground"
              :title="t('headToHead.standings.provisionalLong')"
              >{{ t('headToHead.standings.provisional') }}</span
            >
          </TableCell>
          <TableCell class="text-right tabular-nums">{{ entry.played }}</TableCell>
          <TableCell class="text-right tabular-nums"
            >{{ entry.won }} / {{ entry.tied }} / {{ entry.lost }}</TableCell
          >
          <TableCell class="text-right text-lg font-bold tabular-nums">{{
            entry.points
          }}</TableCell>
          <TableCell class="text-right tabular-nums">{{ entry.violations }}</TableCell>
          <TableCell class="text-right tabular-nums">{{
            formatScore(entry.opponentBallScore)
          }}</TableCell>
          <TableCell class="hidden text-sm text-muted-foreground sm:table-cell">{{
            decided(entry.decidedBy, entry.rank)
          }}</TableCell>
        </TableRow>
        <Transition name="j-row">
          <TableRow
            v-if="expanded.has(entry.team)"
            class="j-fold-row"
            data-testid="standings-games"
          >
            <TableCell />
            <FoldCell colspan="7">
              <p v-if="!entry.games.length" class="text-sm text-muted-foreground">
                {{ t('headToHead.standings.noGames') }}
              </p>
              <ul v-else class="flex flex-col gap-1 text-sm">
                <li v-for="g in entry.games" :key="g.game" class="flex flex-wrap gap-x-3">
                  <span class="min-w-40 font-medium">{{
                    t('headToHead.standings.against', { team: names().get(g.opponent) ?? '' })
                  }}</span>
                  <span>{{ t('headToHead.standings.gamePoints', { points: g.points }) }}</span>
                  <span class="text-muted-foreground">{{
                    t('headToHead.standings.ballScores', {
                      own: formatScore(g.ballScore),
                      opponent: formatScore(g.opponentBallScore),
                    })
                  }}</span>
                  <span v-if="g.violations" class="text-destructive">{{
                    t('headToHead.standings.violations', g.violations)
                  }}</span>
                </li>
              </ul>
            </FoldCell>
          </TableRow>
        </Transition>
      </template>
    </TableBody>
  </Table>
</template>
