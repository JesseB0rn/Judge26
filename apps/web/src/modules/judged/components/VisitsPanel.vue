<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ShuffleIcon, TriangleAlertIcon } from '@lucide/vue'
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
import type { RoundRecord } from '@/shared/types/records'
import type { DeliberationPayload, DeliberationVisit } from '../api'
import { formatPoints } from '../lib'
import GenerateVisitsDialog from './GenerateVisitsDialog.vue'

/**
 * The visits of a judged category by round and session (M13-07, M13-08): judging group, team,
 * state and points, conflicts of interest marked; managers generate the visits. The deliberation
 * round has no visits and is not listed.
 */
const props = defineProps<{
  eventId: string
  rounds: RoundRecord[]
  data: DeliberationPayload | undefined
  editable: boolean
}>()
const emit = defineEmits<{ changed: [] }>()

type Row = DeliberationVisit & { team: { id: string; name: string } }
const visits = computed<Row[]>(() =>
  (props.data?.teams ?? []).flatMap((team) =>
    team.visits.map((v) => ({ ...v, team: { id: team.id, name: team.name } })),
  ),
)
/** Rounds with visits or generated as visits, and rounds without any generated games. */
const byRound = computed(() =>
  props.rounds
    .filter(
      (round) => round.pairing?.kind === 'visits' || visits.value.some((v) => v.round === round.id),
    )
    .map((round) => ({
      round,
      visits: visits.value
        .filter((v) => v.round === round.id)
        .sort((a, b) => a.session - b.session || a.group.name.localeCompare(b.group.name)),
    })),
)
/** The first round without visits gets the generator too, unless it takes corrections. */
const ungenerated = computed(() =>
  props.rounds.filter((r) => !byRound.value.some((x) => x.round.id === r.id)),
)
const conflicts = computed(() => visits.value.filter((v) => v.conflict.length).length)

const state = (v: Row) => {
  if (v.status === 'scheduled') {
    if (v.sheet?.status === 'submitted') return t('headToHead.games.state.review')
    return v.sheet ? t('headToHead.games.state.scoring') : t('headToHead.games.state.open')
  }
  return v.status === 'completed'
    ? t('headToHead.games.state.final')
    : t(`judged.visits.status.${v.status}`)
}

const dialogRound = ref<RoundRecord>()
const dialogOpen = ref(false)
function openGenerator(round: RoundRecord) {
  dialogRound.value = round
  dialogOpen.value = true
}
</script>

<template>
  <div class="flex flex-col gap-6" data-testid="visits">
    <Alert v-if="!rounds.length">
      <AlertDescription>{{ t('rankings.view.addRoundsFirst') }}</AlertDescription>
    </Alert>
    <Alert v-if="conflicts" variant="destructive" data-testid="visit-conflicts">
      <TriangleAlertIcon />
      <AlertDescription>{{ t('judged.visits.conflicts', conflicts) }}</AlertDescription>
    </Alert>

    <section
      v-for="{ round, visits: roundVisits } in byRound"
      :key="round.id"
      class="flex flex-col gap-2"
      data-testid="round-visits"
    >
      <header class="flex flex-wrap items-center gap-2">
        <h2 class="text-lg font-semibold">{{ round.name }}</h2>
        <span v-if="round.pairing?.kind === 'visits'" class="text-sm text-muted-foreground">{{
          t('judged.visits.pairing', {
            seed: round.pairing.seed,
            visits: round.pairing.visits_per_team ?? 2,
            sessions: round.pairing.slots,
          })
        }}</span>
        <Button
          v-if="editable"
          class="ml-auto"
          variant="outline"
          size="sm"
          data-testid="open-visits-generator"
          @click="openGenerator(round)"
        >
          <ShuffleIcon />
          {{ roundVisits.length ? t('judged.visits.regenerate') : t('judged.visits.generate') }}
        </Button>
      </header>
      <p v-if="!roundVisits.length" class="text-sm text-muted-foreground">
        {{ t('judged.visits.none') }}
      </p>
      <Table v-else>
        <TableHeader>
          <TableRow>
            <TableHead class="w-28">{{ t('judged.words.sessionLabel') }}</TableHead>
            <TableHead>{{ t('judged.words.group') }}</TableHead>
            <TableHead>{{ t('judged.deliberation.team') }}</TableHead>
            <TableHead>{{ t('headToHead.games.stateLabel') }}</TableHead>
            <TableHead class="text-right">{{ t('scheduling.export.points') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="v in roundVisits" :key="v.game" data-testid="visit">
            <TableCell class="tabular-nums">{{ v.session }}</TableCell>
            <TableCell>
              {{ v.group.name }}
              <span
                v-if="v.conflict.length"
                class="ml-1 inline-flex items-center gap-1 text-xs text-destructive"
                data-testid="visit-conflict"
                ><TriangleAlertIcon class="size-3.5" />{{
                  t('judged.visits.conflict', { judges: v.conflict.join(', ') })
                }}</span
              >
            </TableCell>
            <TableCell>
              <RouterLink
                :to="{
                  name: 'judging-game',
                  params: { id: v.game },
                  query: { from: $route.fullPath },
                }"
                class="font-medium underline-offset-2 hover:underline"
                >{{ v.team.name }}</RouterLink
              >
              <span class="ml-1 text-xs text-muted-foreground">{{
                t('judged.words.visit', { n: v.attempt })
              }}</span>
            </TableCell>
            <TableCell class="text-sm">{{ state(v) }}</TableCell>
            <TableCell class="text-right font-semibold tabular-nums">{{
              v.status === 'completed' ? formatPoints(v.points) : ''
            }}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </section>

    <section v-if="editable && ungenerated.length" class="flex flex-wrap items-center gap-2">
      <span class="text-sm text-muted-foreground">{{ t('judged.visits.otherRounds') }}</span>
      <Button
        v-for="round in ungenerated"
        :key="round.id"
        variant="outline"
        size="sm"
        @click="openGenerator(round)"
      >
        <ShuffleIcon />{{ t('judged.visits.generateFor', { round: round.name }) }}
      </Button>
    </section>

    <GenerateVisitsDialog
      v-if="dialogRound"
      :event-id="eventId"
      v-model:open="dialogOpen"
      :round="dialogRound"
      :has-games="visits.some((v) => v.round === dialogRound!.id)"
      @generated="emit('changed')"
    />
  </div>
</template>
