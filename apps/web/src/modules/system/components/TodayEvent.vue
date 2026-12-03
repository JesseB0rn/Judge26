<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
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
import { nextGate, todayRounds } from '../today'

/**
 * Today at an event (E3-01, ANI-78): the day's rounds in playing order with their progress,
 * the round on now, the sheets waiting and the next gate (a parts check, a release). For the
 * people who run the floor: event managers and head judges.
 */
const props = defineProps<{ event: EventRecord; date: string }>()

const games = ref<Assignment[]>([])
const checks = ref<EventCheckProgress>()
const loaded = ref(false)

onMounted(async () => {
  const [g, c] = await Promise.all([
    listEventScores(props.event.id).catch(() => [] as Assignment[]),
    getEventChecks(props.event.id).catch(() => undefined),
  ])
  games.value = g
  checks.value = c
  loaded.value = true
})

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
      </li>
    </ol>
    <p v-else-if="loaded" class="px-4 pb-4 text-sm text-muted-foreground">
      {{ t('system.dashboard.noRounds') }}
    </p>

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
