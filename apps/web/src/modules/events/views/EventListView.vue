<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ChevronRightIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import PageHeader from '@/shared/components/PageHeader.vue'
import SortableTableHead from '@/shared/components/SortableTableHead.vue'
import { useSessionStore } from '@/shared/auth/session'
import { useLoader } from '@/shared/composables/useSubmit'
import { useSort } from '@/shared/composables/useSort'
import { useQueryRefs } from '@/shared/composables/useQueryRefs'
import FilterChips from '@/shared/components/FilterChips.vue'
import { formatDayRange } from '@/shared/format'
import type { EventRecord } from '@/shared/types/records'
import { listAllDayDates, listEvents } from '../api'
import NewEventDialog from '../components/NewEventDialog.vue'
import EventStatusBadge from '../components/EventStatusBadge.vue'
import { EVENT_STATUS_LABELS } from '../lib'

const session = useSessionStore()
const router = useRouter()
const { data: events, loading, error, load } = useLoader(listEvents)
const creating = ref(false)

// D4-08 (ANI-37): when each event takes place, from its competition days.
const dayDates = ref<{ event: string; date: string }[]>([])
const dates = computed(() => {
  const map = new Map<string, { first: string; last: string }>()
  for (const { event, date } of dayDates.value) {
    const day = date.slice(0, 10)
    const range = map.get(event)
    if (!range) map.set(event, { first: day, last: day })
    else if (day > range.last) range.last = day
  }
  return map
})
const dateLabel = (event: EventRecord) => {
  const range = dates.value.get(event.id)
  return range ? formatDayRange(range.first, range.last) : '–'
}

// Current events by default; drafts, archived or all on request. Newest first.
const { show } = useQueryRefs({ show: 'current' })
const filters = [
  { value: 'current', label: t('events.list.current') },
  { value: 'draft', label: EVENT_STATUS_LABELS.draft },
  { value: 'archived', label: EVENT_STATUS_LABELS.archived },
  { value: 'all', label: t('common.all') },
]
const shown = computed(() => {
  const list = (events.value ?? []).filter((e) =>
    show.value === 'all'
      ? true
      : show.value === 'current'
        ? e.status !== 'archived'
        : e.status === show.value,
  )
  const start = (e: EventRecord) => dates.value.get(e.id)?.first ?? ''
  return [...list].sort((a, b) => start(b).localeCompare(start(a)) || b.season - a.season)
})
const { sorted, toggle, directionOf } = useSort(shown, {
  name: (event) => event.name,
  dates: (event) => dates.value.get(event.id)?.first,
  season: (event) => event.season,
  venue: (event) => event.venue,
  status: (event) => EVENT_STATUS_LABELS[event.status],
})

function onCreated(event: EventRecord) {
  // A new event opens its setup checklist (M8-20).
  router.push({ name: 'event', params: { id: event.id }, query: { tab: 'setup' } })
}

onMounted(() => {
  void load()
  listAllDayDates()
    .then((list) => (dayDates.value = list))
    .catch(() => undefined)
})
</script>

<template>
  <PageHeader :title="t('shell.nav.events')" :description="t('events.list.description')">
    <template #actions>
      <!-- M11-12: one New event dialog, empty or from a template. -->
      <Button v-if="session.isAdmin" @click="creating = true"
        ><PlusIcon /> {{ t('events.form.newTitle') }}</Button
      >
    </template>
  </PageHeader>
  <ErrorAlert :error="error" />
  <FilterChips
    v-model="show"
    class="mb-3"
    :label="t('common.status')"
    :options="filters"
    required
    data-testid="event-filter"
  />
  <Table data-testid="event-list">
    <TableHeader>
      <TableRow>
        <SortableTableHead :direction="directionOf('name')" @toggle="toggle('name')">
          {{ t('events.event') }}
        </SortableTableHead>
        <SortableTableHead
          class="hidden sm:table-cell"
          :direction="directionOf('dates')"
          @toggle="toggle('dates')"
        >
          {{ t('events.list.dates') }}
        </SortableTableHead>
        <SortableTableHead
          class="hidden md:table-cell"
          :direction="directionOf('season')"
          @toggle="toggle('season')"
        >
          {{ t('events.season') }}
        </SortableTableHead>
        <SortableTableHead
          class="hidden sm:table-cell"
          :direction="directionOf('venue')"
          @toggle="toggle('venue')"
        >
          {{ t('events.venue') }}
        </SortableTableHead>
        <SortableTableHead :direction="directionOf('status')" @toggle="toggle('status')">
          {{ t('common.status') }}
        </SortableTableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow v-for="event in sorted" :key="event.id">
        <TableCell class="font-medium whitespace-normal">
          <RouterLink
            :to="{ name: 'event', params: { id: event.id } }"
            class="inline-flex min-h-11 items-center gap-1 hover:underline"
          >
            {{ event.name }}
            <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
          </RouterLink>
          <!-- Phones: when, under the name. -->
          <span class="block text-xs font-normal text-muted-foreground sm:hidden">{{
            dateLabel(event)
          }}</span>
        </TableCell>
        <TableCell class="hidden tabular-nums sm:table-cell" data-testid="event-dates">{{
          dateLabel(event)
        }}</TableCell>
        <TableCell class="hidden md:table-cell">{{ event.season }}</TableCell>
        <TableCell class="hidden sm:table-cell">{{ event.venue || '–' }}</TableCell>
        <TableCell><EventStatusBadge :status="event.status" /></TableCell>
      </TableRow>
      <TableEmpty v-if="!loading && !sorted.length" :colspan="5">{{
        t('events.list.empty')
      }}</TableEmpty>
    </TableBody>
  </Table>
  <NewEventDialog v-if="session.isAdmin" v-model:open="creating" @created="onCreated" />
</template>
