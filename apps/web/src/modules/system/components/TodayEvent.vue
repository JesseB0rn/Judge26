<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  CheckIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  LockIcon,
  PackageCheckIcon,
} from '@lucide/vue'
import { getEventChecks, listEventScores } from '@/modules/judging/api'
import type { Assignment, EventCheckProgress } from '@/modules/judging/types'
import type { EventRecord } from '@/shared/types/records'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import LiveIndicator from '@/modules/live/components/LiveIndicator.vue'
import { floorTables, nextGate, roundDrift, todayRounds } from '../today'

/**
 * Today at an event (E3-01, ANI-78): the day's rounds in playing order with their progress,
 * the round on now, the sheets waiting and the next gate (a parts check, a release). For the
 * people who run the floor: event managers and head judges.
 */
const props = defineProps<{ event: EventRecord; date: string }>()

const games = ref<Assignment[]>([])
const checks = ref<EventCheckProgress>()
const loaded = ref(false)

async function load() {
  const [g, c] = await Promise.all([
    listEventScores(props.event.id).catch(() => undefined),
    getEventChecks(props.event.id).catch(() => undefined),
  ])
  // A failed reload keeps what is on screen.
  if (g) games.value = g
  if (c) checks.value = c
  loaded.value = true
}
onMounted(load)
// The floor changes by the minute: a started sheet, a submitted one, a released round.
const live = useLiveUpdates(() => props.event.id, load)

const rounds = computed(() => todayRounds(games.value, props.date))
const dayId = computed(
  () => games.value.find((g) => g.day?.date.slice(0, 10) === props.date)?.day?.id ?? '',
)
const gate = computed(() =>
  checks.value && dayId.value
    ? nextGate(
        checks.value,
        dayId.value,
        rounds.value.map((r) => r.id),
      )
    : undefined,
)
const waiting = computed(() => rounds.value.reduce((n, r) => n + r.waiting, 0))
const allDone = computed(
  () => rounds.value.length > 0 && rounds.value.every((r) => r.state === 'done'),
)
// E4-04: drift against the plan and the floor map, against a clock that ticks each minute.
const clock = ref(new Date())
const tick = setInterval(() => (clock.value = new Date()), 60_000)
onBeforeUnmount(() => clearInterval(tick))
const nowMinutes = computed(() => clock.value.getHours() * 60 + clock.value.getMinutes())
const drift = (round: (typeof rounds.value)[number]) =>
  round.state === 'now' ? roundDrift(round, nowMinutes.value) : undefined
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const tables = computed(() => floorTables(games.value, props.date))
const STATE_DOT = {
  scoring: 'bg-primary animate-pulse',
  returned: 'bg-warning',
  ready: 'bg-muted-foreground/50',
  done: 'bg-success',
} as const
const pct = (done: number, total: number) => `${total ? Math.round((done / total) * 100) : 0}%`
</script>

<template>
  <section class="mb-6 rounded-xl border bg-card" :data-event="event.id" data-testid="today-event">
    <RouterLink
      :to="{ name: 'event', params: { id: event.id } }"
      class="flex items-baseline gap-3 rounded-t-xl px-4 pt-4 pb-3 hover:bg-muted/50"
    >
      <span class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{{
        t('system.dashboard.todayLabel')
      }}</span>
      <h2 class="min-w-0 flex-1 truncate text-lg font-semibold">{{ event.name }}</h2>
      <LiveIndicator class="self-center" :status="live.status.value" />
      <ChevronRightIcon
        class="size-4 shrink-0 self-center text-muted-foreground"
        aria-hidden="true"
      />
    </RouterLink>

    <!-- The day as a strip of rounds, in playing order. -->
    <ol
      v-if="rounds.length"
      class="flex gap-2 overflow-x-auto px-4 pb-4"
      :aria-label="t('system.dashboard.rounds')"
      data-testid="today-rounds"
    >
      <li
        v-for="round in rounds"
        :key="round.id"
        class="flex w-40 shrink-0 flex-col gap-1 rounded-lg border p-3"
        :class="{
          'border-highlight bg-highlight/15 ring-1 ring-highlight': round.state === 'now',
          'text-muted-foreground': round.state === 'done',
        }"
        :data-state="round.state"
        data-testid="today-round"
      >
        <span class="flex items-center justify-between gap-2 text-xs">
          <span class="numeral font-medium">{{ round.startsAt || '–' }}</span>
          <span
            v-if="round.state === 'now'"
            class="rounded-full bg-highlight px-2 text-[0.7rem] font-semibold text-highlight-foreground uppercase"
            >{{ t('system.dashboard.nowRound') }}</span
          >
          <CheckIcon
            v-else-if="round.state === 'done'"
            class="size-4"
            :aria-label="t('system.dashboard.roundDone')"
          />
        </span>
        <span class="truncate font-semibold" :class="round.state !== 'done' && 'text-foreground'">{{
          round.name
        }}</span>
        <span class="text-xs text-muted-foreground">{{ round.category }}</span>
        <span class="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <span
            class="block h-full rounded-full"
            :class="round.state === 'done' ? 'bg-muted-foreground/40' : 'bg-primary'"
            :style="{ width: pct(round.done, round.total) }"
          />
        </span>
        <span class="numeral text-xs">{{
          t('system.dashboard.roundProgress', { done: round.done, total: round.total })
        }}</span>
        <!-- E4-04: at this pace, against the plan. -->
        <span
          v-if="drift(round)"
          class="text-xs"
          :class="drift(round)!.kind === 'behind' ? 'text-warning-ink' : 'text-muted-foreground'"
          :data-drift="drift(round)!.kind"
          data-testid="round-drift"
        >
          <template v-if="drift(round)!.kind === 'on-time'">{{
            t('system.dashboard.onTime')
          }}</template>
          <template v-else>
            <span class="block font-semibold">{{
              t(`system.dashboard.${drift(round)!.kind as 'behind' | 'ahead'}`, {
                minutes: (drift(round) as { minutes: number }).minutes,
              })
            }}</span>
            <span class="numeral block">{{
              t('system.dashboard.endsAt', { end: hhmm((drift(round) as { end: number }).end) })
            }}</span>
          </template>
        </span>
      </li>
    </ol>
    <p v-else-if="loaded" class="px-4 pb-4 text-sm text-muted-foreground">
      {{ t('system.dashboard.noRounds') }}
    </p>

    <!-- E4-04 (live floor map): every table at a glance, the ones falling behind marked. -->
    <section v-if="tables.length && !allDone" class="border-t px-4 py-3" data-testid="floor">
      <h3 class="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {{ t('system.dashboard.floor') }}
      </h3>
      <ul class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <li
          v-for="table in tables"
          :key="table.id"
          class="flex flex-col gap-0.5 rounded-lg border px-3 py-2 text-sm"
          :class="table.behind && 'border-warning-edge bg-warning-surface'"
          :data-table="table.name"
          :data-state="table.state"
          :data-behind="table.behind || undefined"
        >
          <span class="flex items-center gap-2">
            <span
              class="size-2 shrink-0 rounded-full"
              :class="STATE_DOT[table.state]"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate font-semibold">{{ table.name }}</span>
            <span class="numeral text-xs text-muted-foreground"
              >{{ table.played }}/{{ table.total }}</span
            >
          </span>
          <span class="truncate text-xs text-muted-foreground">
            {{ t(`system.dashboard.table.${table.state}`)
            }}<template v-if="table.team"> · {{ table.team }}</template>
          </span>
          <span v-if="table.behind" class="text-xs font-medium text-warning-ink">{{
            t('system.dashboard.tableBehind')
          }}</span>
        </li>
      </ul>
    </section>

    <ul v-if="waiting || gate || allDone" class="divide-y border-t text-sm">
      <li v-if="gate">
        <RouterLink
          :to="{ name: 'judging-checks', query: { event: event.id } }"
          class="flex min-h-12 items-center gap-3 px-4 py-2 font-medium hover:bg-muted"
          data-testid="today-gate"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted"
            aria-hidden="true"
          >
            <PackageCheckIcon v-if="gate.kind === 'parts'" class="size-4" />
            <LockIcon v-else class="size-4" />
          </span>
          <span class="flex-1">{{
            gate.kind === 'parts'
              ? t('system.dashboard.gateParts', {
                  title: gate.check.title,
                  confirmed: gate.confirmed,
                  tables: gate.tables,
                })
              : t('system.dashboard.gateRelease', {
                  round: gate.round.name,
                  category: gate.round.category.code,
                  ready: gate.ready,
                  tables: gate.tables,
                })
          }}</span>
          <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
      </li>
      <li v-if="waiting">
        <RouterLink
          :to="{ name: 'review', query: { event: event.id } }"
          class="flex min-h-12 items-center gap-3 px-4 py-2 font-medium hover:bg-muted"
          data-testid="today-waiting"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-full bg-highlight text-highlight-foreground"
            aria-hidden="true"
            ><ClipboardListIcon class="size-4"
          /></span>
          <span class="flex-1">{{ t('events.overview.waiting', waiting) }}</span>
          <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
      </li>
      <li
        v-if="allDone && !waiting && !gate"
        class="flex min-h-12 items-center gap-3 px-4 py-2 text-muted-foreground"
      >
        <CheckIcon class="size-4" aria-hidden="true" /> {{ t('system.dashboard.dayDone') }}
      </li>
    </ul>
  </section>
</template>
