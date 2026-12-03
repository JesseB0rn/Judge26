<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import {
  CalendarCheckIcon,
  CalendarIcon,
  ChevronRightIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  CoffeeIcon,
  ListChecksIcon,
} from '@lucide/vue'
import { t } from '@/i18n'
import { listAllDayDates, listEvents } from '@/modules/events/api'
import { getReviewCount, listAssignments, type ReviewCount } from '@/modules/judging/api'
import { isToDo } from '@/modules/judging/lib'
import { getSetupStatus } from '@/modules/templates/api'
import { useSessionStore } from '@/shared/auth/session'
import { formatDay } from '@/shared/format'
import type { EventRecord } from '@/shared/types/records'
import TodayEvent from './TodayEvent.vue'

/**
 * The home page's state (D6-04, ANI-61; E3-01, ANI-78): first today's events the user runs,
 * each with its rounds, sheets waiting and next gate; then a judge's next game, other sheets
 * waiting, today's events the user only takes part in and drafts still being set up. When
 * nothing needs the user, it says so and names the next competition day.
 */
const session = useSessionStore()

interface Line {
  key: string
  icon: typeof ListChecksIcon
  text: string
  to: RouteLocationRaw
  /** Scoreboard Yellow: something waits now. */
  now?: boolean
}

const loaded = ref(false)
const review = ref<ReviewCount>()
const today = ref<EventRecord[]>([])
const next = ref<{ event: EventRecord; date: string }>()
const upNext = ref<{ team: string; table: string }>()
const drafts = ref<{ event: EventRecord; done: number; total: number }[]>([])

/** Today's date as stored for competition days (local calendar date). */
function localDate() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const date = localDate()

/** Event managers and head judges run the floor; they get the day panel. */
const runs = (eventId: string) =>
  session.canManageEvent(eventId) || session.rolesFor(eventId).includes('head_judge')

const isTableJudge = computed(() => session.roles.some((r) => r.role === 'judge'))

onMounted(async () => {
  const [count, events, days, games] = await Promise.all([
    session.canReview ? getReviewCount().catch(() => undefined) : undefined,
    listEvents().catch(() => [] as EventRecord[]),
    listAllDayDates().catch(() => []),
    isTableJudge.value ? listAssignments().catch(() => []) : [],
  ])
  review.value = count
  const live = events.filter((e) => e.status !== 'archived')
  const todayIds = new Set(days.filter((d) => d.date.slice(0, 10) === date).map((d) => d.event))
  today.value = live.filter((e) => todayIds.has(e.id))
  const later = days.find((d) => d.date.slice(0, 10) > date && live.some((e) => e.id === d.event))
  const laterEvent = later && live.find((e) => e.id === later.event)
  next.value = laterEvent ? { event: laterEvent, date: later.date } : undefined
  const game = games.find(isToDo)
  upNext.value = game ? { team: game.team.name, table: game.table?.name ?? '' } : undefined
  // At most three drafts: one status request each.
  const mine = events
    .filter((e) => e.status === 'draft' && session.canManageEvent(e.id))
    .slice(0, 3)
  drafts.value = (
    await Promise.all(
      mine.map(async (event) => {
        const status = await getSetupStatus(event.id).catch(() => undefined)
        return status
          ? { event, done: status.steps.filter((s) => s.done).length, total: status.steps.length }
          : undefined
      }),
    )
  ).filter((d): d is { event: EventRecord; done: number; total: number } => !!d)
  loaded.value = true
})

const floor = computed(() => today.value.filter((e) => runs(e.id)))
/** Sheets waiting outside the events whose day panel already counts them. */
const waitingElsewhere = computed(() => {
  const r = review.value
  if (!r) return 0
  const shown = new Set(floor.value.map((e) => e.id))
  return r.events.length
    ? r.events.filter((e) => !shown.has(e.id)).reduce((n, e) => n + e.waiting, 0)
    : r.waiting
})

const lines = computed<Line[]>(() => [
  ...(upNext.value
    ? [
        {
          key: 'judging',
          icon: ClipboardCheckIcon,
          text: upNext.value.table
            ? t('system.dashboard.upNextAt', upNext.value)
            : t('system.dashboard.upNext', upNext.value),
          to: { name: 'judging' },
          now: true,
        },
      ]
    : []),
  ...(waitingElsewhere.value
    ? [
        {
          key: 'review',
          icon: ClipboardListIcon,
          text: t('events.overview.waiting', waitingElsewhere.value),
          to: { name: 'review' },
          now: true,
        },
      ]
    : []),
  ...today.value
    .filter((e) => !runs(e.id))
    .map((event) => ({
      key: `today:${event.id}`,
      icon: CalendarCheckIcon,
      text: t('system.dashboard.today', { event: event.name }),
      to: { name: 'event', params: { id: event.id } },
      now: true,
    })),
  ...drafts.value.map(({ event, done, total }) => ({
    key: `setup:${event.id}`,
    icon: ListChecksIcon,
    text: t('system.dashboard.setup', { event: event.name, done, total }),
    to: { name: 'event', params: { id: event.id }, query: { tab: 'setup' } },
  })),
  ...(next.value && !floor.value.length
    ? [
        {
          key: 'next',
          icon: CalendarIcon,
          text: t('system.dashboard.nextDay', {
            event: next.value.event.name,
            date: formatDay(next.value.date),
          }),
          to: { name: 'event', params: { id: next.value.event.id } },
        },
      ]
    : []),
])
/** Nothing waits for the user now: only the next day, if any, is listed. */
const quiet = computed(() => !floor.value.length && lines.value.every((l) => !l.now))
</script>

<template>
  <TodayEvent v-for="event in floor" :key="event.id" :event="event" :date="date" />
  <section v-if="loaded" class="mb-6" data-testid="dashboard-status">
    <div
      v-if="quiet"
      class="mb-6 flex items-center gap-3 rounded-xl bg-muted/50 px-4 py-4"
      data-testid="dashboard-quiet"
    >
      <CoffeeIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <p>
        <span class="block font-medium">{{ t('system.dashboard.quiet') }}</span>
        <span v-if="isTableJudge" class="block text-sm text-muted-foreground">{{
          t('system.dashboard.quietJudge')
        }}</span>
      </p>
    </div>
    <h2 v-if="lines.length" class="mb-2 text-sm font-medium text-muted-foreground">
      {{
        floor.length
          ? t('system.dashboard.also')
          : quiet
            ? t('system.dashboard.comingUp')
            : t('system.dashboard.now')
      }}
    </h2>
    <ul v-if="lines.length" class="divide-y rounded-xl border">
      <li v-for="line in lines" :key="line.key">
        <RouterLink
          :to="line.to"
          class="flex min-h-12 items-center gap-3 px-4 py-2 text-sm font-medium hover:bg-muted"
          :data-line="line.key"
        >
          <span
            class="flex size-8 shrink-0 items-center justify-center rounded-full"
            :class="line.now ? 'bg-highlight text-highlight-foreground' : 'bg-muted'"
            aria-hidden="true"
            ><component :is="line.icon" class="size-4"
          /></span>
          <span class="flex-1">{{ line.text }}</span>
          <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
      </li>
    </ul>
  </section>
</template>
