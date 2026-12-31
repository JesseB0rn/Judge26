<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  ArrowLeftRightIcon,
  CalendarClockIcon,
  ClipboardListIcon,
  CloudOffIcon,
  ListChecksIcon,
  LockIcon,
  MapPinIcon,
  PlayIcon,
  UnlockIcon,
  ScanSearchIcon,
} from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import LiveRefresh from '@/shared/components/LiveRefresh.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import { toAppError, type AppError } from '@/shared/api/errors'
import { useSessionStore } from '@/shared/auth/session'
import { useQueryRefs } from '@/shared/composables/useQueryRefs'
import { confirmPartsCheck, listAssignments, listPartsChecks } from '../api'
import {
  cacheAssignments,
  cachedAssignments,
  finishedChecks,
  installAutoSync,
  pendingChecks,
  pendingDraftIds,
  syncPendingChecks,
  syncPendingDrafts,
} from '../drafts'
import { lastList, rememberList } from '../lastList'
import { zoom } from '@/shared/zoom'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import {
  buildTimeline,
  checkRoute,
  checkWhen,
  dayOptions,
  filterAssignments,
  filterChecks,
  gateLabel,
  gateOf,
  isCheckDone,
  isToDo,
  myTables,
  nextUp,
  releasedRounds,
  robotChecks,
  scoreState,
  tableOptions,
  type ReleasedRound,
  type RobotCheckBlock,
} from '../lib'
import type { Assignment, TablePartsCheck } from '../types'
import AssignmentList from '../components/AssignmentList.vue'
import PartsCheckRow from '../components/PartsCheckRow.vue'
import FilterChips from '@/shared/components/FilterChips.vue'
import SignatureMoment from '@/shared/components/SignatureMoment.vue'
import ScoreStateBadge from '../components/ScoreStateBadge.vue'

/**
 * Judge dashboard (M5-01, M5-02): one timeline of the games on my table in playing order, with
 * each round's robot check right before its games (M5-15). "Up next" is the first open item.
 * The table the judge is at is named at the top (M10-01). With `?seat=<table>` a head judge sees
 * the dashboard of that table, as its judges do, without changing the board (M10-07).
 */
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const rows = ref<Assignment[]>([])
const loading = ref(true)
const error = ref<AppError | null>(null)
const offline = ref(false)
const pending = ref(0)
const finished = ref<string[]>([])
/** Parts checks at my tables (M10-16). */
const partsChecks = ref<TablePartsCheck[]>([])
const partsBusy = ref('')
const partsError = ref<AppError | null>(null)

// Filters live in the URL, so "back" from a game returns to the same view.
const { day, table, show } = useQueryRefs({ day: '', table: '', show: '' })
const seat = computed(() => (typeof route.query.seat === 'string' ? route.query.seat : ''))
/** The device copy of the games: the judge's own, or of the table a head judge is at. */
const cacheKey = () => `${session.user?.id ?? ''}${seat.value ? `@${seat.value}` : ''}`

// A game closes back into its entry: the list is there from the first frame, then loads as usual.
const kept = zoom.value === 'out' ? lastList(session.user?.id ?? '', cacheKey()) : undefined
if (kept) {
  rows.value = kept.rows
  partsChecks.value = kept.parts ?? []
}
watch([rows, partsChecks], () =>
  rememberList({
    user: session.user?.id ?? '',
    key: cacheKey(),
    rows: rows.value,
    parts: partsChecks.value,
  }),
)

const days = computed(() => dayOptions(rows.value))
const tables = computed(() => tableOptions(rows.value))
const filtered = computed(() => {
  const base = filterAssignments(rows.value, { day: day.value, table: table.value })
  return show.value === 'todo' ? base.filter(isToDo) : base
})
const scoped = computed(() => filterAssignments(rows.value, { day: day.value, table: table.value }))
// M10-01: where the judge is, on the shown day.
const atTables = computed(() =>
  myTables(filterAssignments(rows.value, { day: day.value, table: '' })),
)
const done = computed(() => scoped.value.filter((r) => !isToDo(r)).length)
// Robot checks of my rounds, on the check's own day (M5-15).
const scopedChecks = computed(() =>
  filterChecks(robotChecks(rows.value), { day: day.value, table: table.value }),
)
const checkDone = (block: RobotCheckBlock) => isCheckDone(block, rows.value, finished.value)
const checks = computed(() =>
  show.value === 'todo' ? scopedChecks.value.filter((b) => !checkDone(b)) : scopedChecks.value,
)
// Parts checks of the shown day and table, before that day's rounds.
const shownParts = computed(() =>
  partsChecks.value.filter(
    (p) =>
      (!day.value || (p.day?.id ?? 'none') === day.value) &&
      (!table.value || p.table.id === table.value) &&
      (show.value !== 'todo' || (!p.confirmed_at && !p.completed_at)),
  ),
)
/** A parts check still to confirm comes first (M10-16). */
const nextParts = computed(() => shownParts.value.find((p) => !p.confirmed_at && !p.completed_at))
const next = computed(() => nextUp(buildTimeline(scoped.value, scopedChecks.value), checkDone))
const nextGame = computed(() => (next.value?.kind === 'game' ? next.value.row : undefined))
const nextCheck = computed(() => (next.value?.kind === 'check' ? next.value.block : undefined))
const highlight = computed(() =>
  nextCheck.value ? `check:${nextCheck.value.key}` : nextGame.value?.id,
)

async function confirmParts(entry: TablePartsCheck, confirmed: boolean) {
  partsBusy.value = `${entry.id}:${entry.table.id}`
  partsError.value = null
  try {
    const updated = await confirmPartsCheck(entry.id, entry.table.id, confirmed)
    partsChecks.value = partsChecks.value.map((p) =>
      p.id === updated.id && p.table.id === updated.table.id ? updated : p,
    )
  } catch (e) {
    partsError.value = toAppError(e)
  } finally {
    partsBusy.value = ''
  }
}

/**
 * E2-04: a round released while the dashboard is open is announced at every table at once, with
 * the team up next; a tap opens that team's sheet. Compared with the last load of the same
 * device copy, so neither the first load nor a switch of tables announces anything.
 */
const released = ref<{ round: ReleasedRound; game?: Assignment }>()
let loadedKey = ''

function announce(before: Assignment[], after: Assignment[]) {
  const round = releasedRounds(before, after).at(-1)
  if (!round) return
  const game =
    (nextGame.value?.round.id === round.id ? nextGame.value : undefined) ??
    after.find((r) => r.round.id === round.id && isToDo(r))
  released.value = { round, game }
}

async function releasedDone(acted: boolean) {
  const game = released.value?.game
  released.value = undefined
  if (acted && game)
    await router.push({
      name: 'judging-game',
      params: { id: game.id },
      query: { from: route.fullPath },
    })
}

async function load() {
  loading.value = true
  error.value = null
  const userId = session.user?.id ?? ''
  finished.value = finishedChecks(userId)
  try {
    await Promise.all([syncPendingDrafts(), syncPendingChecks()])
    const [loaded, parts] = await Promise.all([
      listAssignments(seat.value || undefined),
      listPartsChecks(seat.value || undefined).catch(() => [] as TablePartsCheck[]),
    ])
    const before = loadedKey === cacheKey() ? rows.value : []
    rows.value = loaded
    loadedKey = cacheKey()
    announce(before, loaded)
    partsChecks.value = parts
    cacheAssignments(cacheKey(), rows.value)
    offline.value = false
  } catch (e) {
    const err = toAppError(e)
    const cached = err.kind === 'network' ? cachedAssignments(cacheKey()) : null
    if (cached) {
      rows.value = cached
      offline.value = true
    } else error.value = err
  } finally {
    pending.value = pendingDraftIds().length + pendingChecks().length
    loading.value = false
  }
}

onMounted(() => {
  installAutoSync()
  void load()
  window.addEventListener('online', load)
})
onBeforeUnmount(() => window.removeEventListener('online', load))
// Switching tables (head judges) loads that table.
watch(seat, () => void load())
/** Events the user judges at, from their roles: known before any game is placed (D3-01). */
const judgeEvents = computed(() => {
  const seen = new Map<string, string>()
  for (const r of session.roles)
    if (
      (r.role === 'judge' || r.role === 'head_judge') &&
      r.event &&
      // M15-22: nobody is placed at a table of an event that is over.
      r.expand?.event?.status !== 'archived' &&
      !seen.has(r.event)
    )
      seen.set(r.event, r.expand?.event?.name ?? '')
  return [...seen].map(([id, name]) => ({ id, name }))
})

/** M15-22: what an empty list means: placed by the head judge, being the head judge, or over. */
const emptyNext = computed(() => {
  if (judgeEvents.value.length) {
    return session.canReview
      ? t('judging.dashboard.emptyHeadJudge')
      : t('judging.dashboard.emptyNext')
  }
  return session.roles.some((r) => r.expand?.event?.status === 'archived')
    ? t('judging.dashboard.emptyOver')
    : ''
})

// A release, a completed parts check or another device's check shows without a reload (M10-T15).
// Without games yet, the judge's first event is watched, so the first table assignment shows
// up by itself too (D3-01).
const live = useLiveUpdates(
  () => rows.value[0]?.event.id ?? judgeEvents.value[0]?.id,
  () => (offline.value ? undefined : load()),
)

const context = (row: Assignment) =>
  [
    row.category.code,
    row.round.name,
    row.round.starts_at ? t('teams.mine.from', { time: row.round.starts_at }) : '',
    row.category.format === 'judged'
      ? t('judged.words.session', { n: row.sequence })
      : `#${row.sequence}`,
  ]
    .filter(Boolean)
    .join(' · ')
</script>

<template>
  <PageHeader :title="t('shell.nav.judging')" :description="t('judging.dashboard.description')">
    <template #actions>
      <!-- D3-06: the table comes first; switching it is on its card. -->
      <Button v-if="session.canReview" as-child variant="outline" size="touch">
        <RouterLink :to="{ name: 'judging-checks' }" data-testid="checks-link">
          <ListChecksIcon /> {{ t('checks.title') }}
        </RouterLink>
      </Button>
      <LiveRefresh
        :status="live.status.value"
        :updated-at="live.lastChecked.value"
        :loading="loading"
        @refresh="load"
      />
    </template>
  </PageHeader>

  <div class="flex flex-col gap-4">
    <ErrorAlert :error="error" />
    <Alert v-if="offline" class="border-warning-edge bg-warning-surface text-warning-ink">
      <CloudOffIcon />
      <AlertDescription>{{ t('judging.dashboard.offline') }}</AlertDescription>
    </Alert>
    <Alert
      v-if="pending"
      class="border-warning-edge bg-warning-surface text-warning-ink"
      data-testid="pending-sync"
    >
      <CloudOffIcon />
      <AlertDescription>{{ t('judging.dashboard.pending', pending) }}</AlertDescription>
    </Alert>

    <Skeleton v-if="loading && !rows.length" class="h-32 w-full" />

    <!-- M10-01: the table the judge is at, so nobody gets lost. -->
    <section
      v-if="atTables.length"
      class="flex flex-wrap items-center gap-3 rounded-2xl bg-highlight px-4 py-3 text-highlight-foreground"
      data-testid="my-table"
    >
      <MapPinIcon class="size-6 shrink-0" aria-hidden="true" />
      <span class="text-sm font-medium">{{
        seat ? t('judging.dashboard.steppingIn') : t('judging.dashboard.yourTable')
      }}</span>
      <span
        v-for="entry in atTables"
        :key="entry.id"
        class="flex flex-wrap items-baseline gap-x-2"
        data-testid="my-table-name"
      >
        <span class="text-2xl font-bold">{{ entry.name }}</span>
        <span class="text-sm">{{ entry.categories.join(', ') }}</span>
      </span>
      <RouterLink
        v-if="session.canStepIn"
        :to="{ name: 'judging-tables' }"
        class="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium underline-offset-4 hover:underline"
        data-testid="step-in"
      >
        <ArrowLeftRightIcon class="size-4" aria-hidden="true" />
        {{ t('judging.tables.switch') }}
      </RouterLink>
    </section>
    <!-- Head judges without a seat choose one here. -->
    <Button
      v-else-if="session.canStepIn && !loading"
      as-child
      variant="outline"
      size="touch"
      class="self-start"
    >
      <RouterLink :to="{ name: 'judging-tables' }" data-testid="step-in">
        <ArrowLeftRightIcon /> {{ t('judging.tables.open') }}
      </RouterLink>
    </Button>

    <!-- The one thing a judge needs right now. -->
    <div
      v-if="nextParts"
      class="flex flex-col gap-2 rounded-2xl border-2 border-foreground/80 p-4"
      data-testid="up-next"
    >
      <span class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{{
        t('judging.dashboard.upNext')
      }}</span>
      <PartsCheckRow
        :entry="nextParts"
        :busy="partsBusy === `${nextParts.id}:${nextParts.table.id}`"
        :read-only="offline"
        @confirm="confirmParts(nextParts, $event)"
      />
    </div>
    <RouterLink
      v-else-if="nextCheck"
      :to="checkRoute(nextCheck, route.fullPath, seat)"
      class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border-2 border-foreground/80 p-4 hover:bg-muted/50"
      data-testid="up-next"
      data-zoom="next"
    >
      <span class="min-w-0 flex-1 basis-52">
        <span class="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">{{
          t('judging.dashboard.upNext')
        }}</span>
        <span class="block text-xl font-bold break-words sm:text-2xl"
          >{{ t('judging.check.title') }} · {{ nextCheck.round.name }}</span
        >
        <span class="block text-muted-foreground"
          >{{ nextCheck.category.code }} · {{ checkWhen(nextCheck) }} ·
          {{ t('judging.check.teams', nextCheck.teams.length) }}</span
        >
      </span>
      <span
        class="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground"
      >
        <ScanSearchIcon class="size-5" /> {{ t('judging.dashboard.check') }}
      </span>
    </RouterLink>
    <RouterLink
      v-else-if="nextGame"
      :to="{ name: 'judging-game', params: { id: nextGame.id }, query: { from: route.fullPath } }"
      class="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border-2 border-foreground/80 p-4 hover:bg-muted/50"
      data-testid="up-next"
      data-zoom="next"
    >
      <span class="min-w-0 flex-1 basis-52">
        <span class="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">{{
          t('judging.dashboard.upNext')
        }}</span>
        <span
          class="block w-fit max-w-full text-xl font-bold break-words hyphens-auto sm:text-2xl"
          data-testid="up-next-name"
          data-zoom-title
          >{{
            nextGame.opponent
              ? t('headToHead.vs', { a: nextGame.team.name, b: nextGame.opponent.name })
              : nextGame.team.name
          }}</span
        >
        <span class="block text-muted-foreground">{{ context(nextGame) }}</span>
        <span
          v-if="gateOf(nextGame) && scoreState(nextGame) === 'open'"
          class="mt-1 flex items-center gap-1 text-sm font-medium text-warning"
          data-testid="up-next-locked"
          ><LockIcon class="size-4" /> {{ gateLabel(gateOf(nextGame)) }}</span
        >
      </span>
      <ScoreStateBadge :state="scoreState(nextGame)" />
      <span
        class="inline-flex h-12 items-center gap-2 rounded-lg bg-primary px-4 font-medium text-primary-foreground"
      >
        <PlayIcon class="size-5" /> {{ t('judging.dashboard.score') }}
      </span>
    </RouterLink>
    <p
      v-else-if="!loading && scoped.length"
      class="rounded-xl border border-success-edge bg-success-surface p-4 text-success-ink"
      data-testid="all-done"
    >
      {{ t('judging.dashboard.allDone') }}
    </p>

    <div v-if="rows.length" class="flex flex-col gap-3" data-testid="filters">
      <FilterChips
        v-if="days.length > 1"
        v-model="day"
        :label="t('scheduling.export.day')"
        :options="days"
      />
      <FilterChips
        v-if="tables.length > 1"
        v-model="table"
        :label="t('teams.mine.table')"
        :options="tables"
      />
      <div class="flex flex-wrap items-center justify-between gap-3">
        <FilterChips
          v-model="show"
          :label="t('judging.dashboard.show')"
          :options="[{ value: 'todo', label: t('judging.dashboard.todo') }]"
        />
        <span class="text-sm text-muted-foreground" data-testid="progress">{{
          t('judging.dashboard.progress', { done, total: scoped.length })
        }}</span>
      </div>
    </div>

    <ErrorAlert :error="partsError" />
    <div v-if="shownParts.length" class="flex flex-col gap-2" data-testid="parts-checks">
      <PartsCheckRow
        v-for="entry in shownParts"
        :key="`${entry.id}:${entry.table.id}`"
        :entry="entry"
        :busy="partsBusy === `${entry.id}:${entry.table.id}`"
        :read-only="offline"
        :highlight="entry === nextParts"
        :show-table="tables.length > 1"
        @confirm="confirmParts(entry, $event)"
      />
    </div>

    <AssignmentList
      :rows="filtered"
      :checks="checks"
      :check-done="checkDone"
      :show-table="tables.length > 1"
      :highlight="highlight"
      :from="route.fullPath"
    />
    <p
      v-if="!loading && !error && !rows.length"
      class="rounded-xl border border-dashed p-8 text-center text-muted-foreground"
      data-testid="no-assignments"
    >
      <span class="block font-medium text-foreground">{{
        seat ? t('judging.dashboard.emptyTable') : t('judging.dashboard.empty')
      }}</span>
      <!-- D3-01: what happens next, instead of a dead end. -->
      <span v-if="!seat && emptyNext" class="mt-2 block">{{ emptyNext }}</span>
      <span
        v-if="!seat && judgeEvents.length"
        class="mt-3 flex flex-wrap justify-center gap-2"
        data-testid="judge-events"
      >
        <!-- A long event name wraps inside the button instead of running out of the card. -->
        <Button
          v-for="ev in judgeEvents"
          :key="ev.id"
          as-child
          variant="outline"
          size="touch"
          class="h-auto min-h-12 max-w-full py-2 text-center whitespace-normal"
        >
          <RouterLink :to="{ name: 'event-planner', params: { id: ev.id } }"
            ><CalendarClockIcon />
            {{
              t('judging.dashboard.schedule', { event: ev.name || t('shell.nav.events') })
            }}</RouterLink
          >
        </Button>
      </span>
      <RouterLink
        v-if="session.canReview"
        :to="{ name: 'review' }"
        class="mt-3 flex items-center justify-center gap-2 font-medium text-foreground underline"
      >
        <ClipboardListIcon class="size-4" /> {{ t('judging.dashboard.toReview') }}
      </RouterLink>
    </p>
    <p
      v-else-if="rows.length && !filtered.length"
      class="rounded-xl border border-dashed p-6 text-center text-muted-foreground"
    >
      {{ t('judging.noMatch') }}
    </p>
  </div>
  <SignatureMoment
    v-if="released"
    :key="released.round.id"
    :hold-ms="5000"
    testid="released-moment"
    @done="releasedDone"
  >
    <span
      class="flex size-16 items-center justify-center rounded-full bg-highlight-foreground text-highlight"
      aria-hidden="true"
    >
      <UnlockIcon class="size-8" :stroke-width="2.5" />
    </span>
    <p class="text-sm font-semibold tracking-wider uppercase">
      {{ t('judging.dashboard.released') }}
    </p>
    <p class="text-5xl font-bold break-words sm:text-7xl" data-testid="released-round">
      {{ released.round.name }}
    </p>
    <p class="text-lg font-medium">{{ released.round.category }}</p>
    <template v-if="released.game">
      <p class="mt-4 text-sm font-semibold tracking-wider uppercase">
        {{ t('judging.dashboard.upNext') }}
      </p>
      <p class="max-w-full text-3xl font-semibold break-words" data-testid="released-team">
        {{ released.game.team.name }}
      </p>
      <p class="text-lg">{{ t('judging.dashboard.releasedGo') }}</p>
    </template>
  </SignatureMoment>
</template>
