<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { CalendarCheckIcon, ChevronRightIcon, ClipboardListIcon, ListChecksIcon } from '@lucide/vue'
import { t } from '@/i18n'
import { listAllDayDates, listEvents } from '@/modules/events/api'
import { getReviewCount } from '@/modules/judging/api'
import { getSetupStatus } from '@/modules/templates/api'
import { useSessionStore } from '@/shared/auth/session'
import type { EventRecord } from '@/shared/types/records'

/**
 * What needs the user now, first on the dashboard (D6-04, ANI-61): sheets waiting for review,
 * events taking place today and drafts still being set up, each a link to its work. The
 * navigation cards stay below it.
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

const waiting = ref(0)
const today = ref<EventRecord[]>([])
const drafts = ref<{ event: EventRecord; done: number; total: number }[]>([])

/** Today's date as stored for competition days (local calendar date). */
function localDate() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

onMounted(async () => {
  const [count, events, days] = await Promise.all([
    session.canReview ? getReviewCount().catch(() => undefined) : undefined,
    listEvents().catch(() => [] as EventRecord[]),
    listAllDayDates().catch(() => []),
  ])
  waiting.value = count?.waiting ?? 0
  const date = localDate()
  const todayIds = new Set(days.filter((d) => d.date.slice(0, 10) === date).map((d) => d.event))
  today.value = events.filter((e) => todayIds.has(e.id) && e.status !== 'archived')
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
})

const lines = computed<Line[]>(() => [
  ...(waiting.value
    ? [
        {
          key: 'review',
          icon: ClipboardListIcon,
          text: t('events.overview.waiting', waiting.value),
          to: { name: 'review' },
          now: true,
        },
      ]
    : []),
  ...today.value.map((event) => ({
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
])
</script>

<template>
  <section v-if="lines.length" class="mb-6" data-testid="dashboard-status">
    <h2 class="mb-2 text-sm font-medium text-muted-foreground">
      {{ t('system.dashboard.now') }}
    </h2>
    <ul class="divide-y rounded-xl border">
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
