<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ShuffleIcon } from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { RoundRecord, TableRecord, TeamRecord } from '@/shared/types/records'
import type { HeadToHeadGameRow } from '../api'
import GenerateGamesDialog from './GenerateGamesDialog.vue'
import RemoveGamesButton from './RemoveGamesButton.vue'

/**
 * The games of a head-to-head category by round (M12-07, M12-08): time slot, table, both teams,
 * state and game points, with the round robin generator for managers.
 */
const props = defineProps<{
  eventId: string
  rounds: RoundRecord[]
  teams: TeamRecord[]
  games: HeadToHeadGameRow[]
  tables: TableRecord[]
  editable: boolean
}>()
const emit = defineEmits<{ changed: [] }>()

const teamName = computed(() => new Map(props.teams.map((x) => [x.id, x.name])))
const tableName = computed(() => new Map(props.tables.map((x) => [x.id, x.name])))
const byRound = computed(() =>
  props.rounds.map((round) => ({
    round,
    games: props.games
      .filter((g) => g.round.id === round.id)
      .sort((a, b) => a.sequence - b.sequence || a.table.localeCompare(b.table)),
  })),
)

const state = (g: HeadToHeadGameRow) => {
  if (g.status === 'completed') return t('headToHead.games.state.final')
  if (g.sheet === 'submitted') return t('headToHead.games.state.review')
  if (g.sheet) return t('headToHead.games.state.scoring')
  return t('headToHead.games.state.open')
}
const points = (g: HeadToHeadGameRow) => {
  const p = g.result?.points
  return p && p.a !== null ? `${p.a} : ${p.b}` : ''
}

/** M15-02: a knock-out game has a winner even when the game points are equal. */
const winner = (g: HeadToHeadGameRow) => {
  const side = g.result?.knockout?.winner
  return side ? (teamName.value.get(side === 'a' ? g.team : g.opponent) ?? '?') : ''
}
const removable = (list: HeadToHeadGameRow[]) =>
  list.length > 0 && list.every((g) => g.status === 'scheduled' && !g.sheet)

const dialogRound = ref<RoundRecord>()
const dialogOpen = ref(false)
function openGenerator(round: RoundRecord) {
  dialogRound.value = round
  dialogOpen.value = true
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <Alert v-if="!rounds.length">
      <AlertDescription>{{ t('rankings.view.addRoundsFirst') }}</AlertDescription>
    </Alert>
    <section
      v-for="{ round, games: roundGames } in byRound"
      :key="round.id"
      class="flex flex-col gap-2"
      data-testid="round-games"
    >
      <header class="flex flex-wrap items-center gap-2">
        <h2 class="text-lg font-semibold">{{ round.name }}</h2>
        <span
          v-if="
            round.pairing?.kind === 'knockout' ||
            round.pairing?.kind === 'tiebreak' ||
            round.pairing?.kind === 'swiss'
          "
          class="rounded-full border px-2 py-0.5 text-xs font-medium"
          >{{ t(`headToHead.generate.${round.pairing.kind}`) }}</span
        >
        <span
          v-if="round.pairing?.kind === 'round_robin' || (round.pairing && !round.pairing.kind)"
          class="text-sm text-muted-foreground"
          >{{
            t('headToHead.games.pairing', {
              seed: round.pairing.seed,
              games: round.pairing.games_per_team,
            })
          }}</span
        >
        <RemoveGamesButton
          v-if="editable && removable(roundGames)"
          class="ml-auto"
          :round="round"
          @removed="emit('changed')"
        />
        <Button
          v-if="editable"
          :class="{ 'ml-auto': !removable(roundGames) }"
          variant="outline"
          size="sm"
          data-testid="open-generator"
          @click="openGenerator(round)"
        >
          <ShuffleIcon />
          {{
            roundGames.length ? t('headToHead.games.regenerate') : t('headToHead.games.generate')
          }}
        </Button>
      </header>
      <p v-if="!roundGames.length" class="text-sm text-muted-foreground">
        {{ t('headToHead.games.none') }}
      </p>
      <Table v-else>
        <TableHeader>
          <TableRow>
            <TableHead class="w-16">{{ t('headToHead.games.slot') }}</TableHead>
            <TableHead>{{ t('headToHead.games.table') }}</TableHead>
            <TableHead>{{ t('headToHead.games.game') }}</TableHead>
            <TableHead>{{ t('headToHead.games.stateLabel') }}</TableHead>
            <TableHead class="text-right">{{ t('headToHead.standings.keys.points') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="g in roundGames" :key="g.id" data-testid="h2h-game">
            <TableCell class="tabular-nums">#{{ g.sequence }}</TableCell>
            <TableCell>{{ tableName.get(g.table) ?? '–' }}</TableCell>
            <TableCell>
              <RouterLink
                :to="{
                  name: 'judging-game',
                  params: { id: g.id },
                  query: { from: $route.fullPath },
                }"
                class="font-medium underline-offset-2 hover:underline"
                >{{
                  t('headToHead.vs', {
                    a: teamName.get(g.team) ?? '?',
                    b: teamName.get(g.opponent) ?? '?',
                  })
                }}</RouterLink
              >
            </TableCell>
            <TableCell class="text-sm">{{ state(g) }}</TableCell>
            <TableCell class="text-right font-semibold tabular-nums"
              >{{ points(g)
              }}<span
                v-if="winner(g)"
                class="block text-xs font-normal text-muted-foreground"
                data-testid="game-winner"
                >{{ t('headToHead.games.winner', { team: winner(g) }) }}</span
              ></TableCell
            >
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <GenerateGamesDialog
      v-if="dialogRound"
      :event-id="eventId"
      v-model:open="dialogOpen"
      :round="dialogRound"
      :team-count="teams.length"
      :rounds="rounds"
      :has-games="games.some((g) => g.round.id === dialogRound!.id)"
      @generated="emit('changed')"
    />
  </div>
</template>
