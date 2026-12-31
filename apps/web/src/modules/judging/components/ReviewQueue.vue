<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import LiveRefresh from '@/shared/components/LiveRefresh.vue'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import { useLoader } from '@/shared/composables/useSubmit'
import { useQueryRefs } from '@/shared/composables/useQueryRefs'
import { useSessionStore } from '@/shared/auth/session'
import { zoom } from '@/shared/zoom'
import { listEventScores } from '../api'
import { decision, lastList, rememberList, reviewKey } from '../lastList'
import {
  filterAssignments,
  SCORE_STATE_LABELS,
  scoreState,
  tableOptions,
  type ScoreState,
} from '../lib'
import type { Assignment } from '../types'
import AssignmentList from './AssignmentList.vue'
import FilterChips from '@/shared/components/FilterChips.vue'

/**
 * Score board of an event for head judges and event managers (M5-11): sheets waiting for
 * review first; every game of the event with its score status on request.
 */
const props = defineProps<{
  events: { id: string; name: string }[]
  /** E3-02: the event to open on when the URL names none. */
  initial?: string
  /** Sheets waiting per event, shown on the event chips. */
  waiting?: Record<string, number>
}>()

const route = useRoute()
// Filters live in the URL, so returning from a score sheet shows the same queue.
const {
  event: eventId,
  state,
  table,
} = useQueryRefs({
  event: props.initial || props.events[0]?.id || '',
  state: 'submitted',
  table: '',
})
if (!props.events.some((e) => e.id === eventId.value))
  eventId.value = props.initial || props.events[0]?.id || ''
const { data, loading, error, load } = useLoader(() => listEventScores(eventId.value))

// Back from a sheet: the queue is there from the first frame, then loads as usual.
const user = useSessionStore().user?.id ?? ''
if (zoom.value === 'out' || decision.value)
  data.value = lastList(user, reviewKey(eventId.value))?.rows
watch(data, (loaded) => {
  if (loaded) rememberList({ user, key: reviewKey(eventId.value), rows: loaded })
})

const STATES: ScoreState[] = ['submitted', 'returned', 'draft', 'open', 'final']
const stateLabel = (state: ScoreState) =>
  state === 'submitted' ? t('judging.review.waiting') : SCORE_STATE_LABELS[state]

const rows = computed(() => data.value ?? [])
const tables = computed(() => tableOptions(rows.value))
const counts = computed(() => {
  const map: Record<string, number> = {}
  for (const row of rows.value) map[scoreState(row)] = (map[scoreState(row)] ?? 0) + 1
  return map
})
const stateOptions = computed(() =>
  STATES.map((s) => ({ value: s, label: `${stateLabel(s)} (${counts.value[s] ?? 0})` })),
)
/** Games still being scored: their sheets come here next (E3-02). */
const inProgress = computed(
  () => (counts.value.open ?? 0) + (counts.value.draft ?? 0) + (counts.value.returned ?? 0),
)
const eventOptions = computed(() =>
  props.events.map((e) => {
    const n = props.waiting?.[e.id] ?? 0
    return { value: e.id, label: n ? `${e.name} (${n})` : e.name }
  }),
)
const matches = (row: Assignment) => !state.value || scoreState(row) === state.value
// A sheet just decided stays until its row has shown the decision.
const filtered = computed(() =>
  filterAssignments(rows.value, { day: '', table: table.value }).filter(
    (row) => matches(row) || row.id === decision.value?.id,
  ),
)

onMounted(load)
// D3-02: submitted sheets arrive without a reload.
const live = useLiveUpdates(() => eventId.value || undefined, load)
watch(eventId, () => {
  table.value = ''
  void load()
})
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="review-queue">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <FilterChips
        v-if="events.length > 1"
        v-model="eventId"
        :label="t('events.event')"
        :options="eventOptions"
        required
      />
      <span v-else class="font-medium">{{ events[0]?.name }}</span>
      <LiveRefresh
        :status="live.status.value"
        :updated-at="live.lastChecked.value"
        :loading="loading"
        @refresh="load"
      />
    </div>
    <ErrorAlert :error="error" />
    <FilterChips v-model="state" :label="t('common.status')" :options="stateOptions" />
    <FilterChips
      v-if="tables.length > 1"
      v-model="table"
      :label="t('teams.mine.table')"
      :options="tables"
    />
    <Skeleton v-if="loading && !data" class="h-24 w-full" />
    <AssignmentList
      :rows="filtered"
      :leaves="(row) => !matches(row)"
      show-table
      :from="route.fullPath"
    />
    <!-- E3-02 (ANI-77): an empty queue says what comes next. -->
    <div
      v-if="data && !filtered.length"
      class="flex flex-col items-center gap-3 rounded-xl bg-muted/50 p-6 text-center"
      data-testid="review-empty"
    >
      <template v-if="state === 'submitted'">
        <p class="font-medium">{{ t('judging.review.nothingWaiting') }}</p>
        <p class="text-sm text-muted-foreground">
          {{
            inProgress
              ? t('judging.review.comingNext', inProgress)
              : rows.length
                ? t('judging.review.allFinal')
                : t('judging.review.noGames')
          }}
        </p>
        <Button
          v-if="inProgress"
          variant="outline"
          size="touch"
          data-testid="review-show-progress"
          @click="
            state = (counts.draft ?? 0) ? 'draft' : (counts.returned ?? 0) ? 'returned' : 'open'
          "
          >{{ t('judging.review.showProgress') }}</Button
        >
      </template>
      <p v-else class="text-muted-foreground">{{ t('judging.noMatch') }}</p>
    </div>
  </div>
</template>
