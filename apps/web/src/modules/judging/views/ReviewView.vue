<script lang="ts">
/** What the page last knew, so a sheet closes back into its queue at once (lastList.ts). */
let known:
  { adminEvents: { id: string; name: string }[]; waiting: Record<string, number> } | undefined
</script>

<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { Skeleton } from '@/components/ui/skeleton'
import { listAllDayDates, listEvents } from '@/modules/events/api'
import { getReviewCount } from '../api'
import { preferredReviewEvent } from '../lib'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import { toAppError, type AppError } from '@/shared/api/errors'
import { useSessionStore } from '@/shared/auth/session'
import { decision, lastReviewEvent } from '../lastList'
import { zoom } from '@/shared/zoom'
import ReviewQueue from '../components/ReviewQueue.vue'

/**
 * The single place where head judges and event managers review score sheets (M5-11). It has
 * its own entry in the main navigation, so nobody has to remember which event tab or judging
 * tab the queue was hidden in.
 */
const session = useSessionStore()
const adminEvents = ref<{ id: string; name: string }[]>([])
const loading = ref(true)
const error = ref<AppError | null>(null)
/** E3-02: sheets waiting per event, and the events on today, to open on the right one. */
const waiting = ref<Record<string, number>>({})
const today = ref(new Set<string>())

const events = computed(() => {
  const seen = new Map(session.reviewEvents.map((e) => [e.id, e.name]))
  for (const e of adminEvents.value) if (!seen.has(e.id)) seen.set(e.id, e.name)
  return [...seen].map(([id, name]) => ({ id, name }))
})

// Back from a sheet, the queue it was opened from is still there.
const returned =
  known && (zoom.value === 'out' || decision.value)
    ? lastReviewEvent(session.user?.id ?? '')
    : undefined
if (known && returned) {
  adminEvents.value = known.adminEvents
  waiting.value = known.waiting
  loading.value = false
}

const initial = computed(
  () => returned ?? preferredReviewEvent(events.value, waiting.value, today.value),
)

/** Today's date as stored for competition days (local calendar date). */
function localDate() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

onMounted(async () => {
  try {
    const [count, days, all] = await Promise.all([
      getReviewCount().catch(() => undefined),
      listAllDayDates().catch(() => []),
      // Admins review every event that is still running, not only the ones they hold a role in.
      session.isAdmin ? listEvents() : undefined,
    ])
    waiting.value = Object.fromEntries((count?.events ?? []).map((e) => [e.id, e.waiting]))
    const date = localDate()
    today.value = new Set(days.filter((d) => d.date.slice(0, 10) === date).map((d) => d.event))
    if (all)
      adminEvents.value = all
        .filter((e) => e.status !== 'archived')
        .map((e) => ({ id: e.id, name: e.name }))
    known = { adminEvents: adminEvents.value, waiting: waiting.value }
  } catch (e) {
    error.value = toAppError(e)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <PageHeader :title="t('shell.nav.review')" :description="t('system.dashboard.review')" />
  <ErrorAlert :error="error" />
  <Skeleton v-if="loading" class="h-24 w-full" />
  <ReviewQueue
    v-else-if="events.length"
    :key="`${events.length}:${initial}`"
    :events="events"
    :initial="initial"
    :waiting="waiting"
  />
  <p
    v-else
    class="rounded-xl border border-dashed p-8 text-center text-muted-foreground"
    data-testid="no-review-events"
  >
    {{ t('judging.review.noEvents') }}
  </p>
</template>
