<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import EventBoard from '@/modules/board/components/EventBoard.vue'
import { listEventDays } from '@/modules/rankings/api'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import ExportButtons from '@/shared/export/ExportButtons.vue'
import { useLoader } from '@/shared/composables/useSubmit'
import type { EventRecord } from '@/shared/types/records'
import { listEventCategories, listScheduleGames, listScheduleIssues, listTables } from '../api'
import { gamesTable } from '../export'
import { cardSelector, issuesByCard } from '../lib'
import type { ScheduleIssue } from '../api'
import GenerateSchedulePanel from './GenerateSchedulePanel.vue'
import ScheduleGamesPanel from './ScheduleGamesPanel.vue'

/**
 * The event's schedule (M4, M8-E): managers assign tables, judges and teams on the board; the
 * generator fills gaps, and the game list shows every attempt with its table and sequence.
 */
const props = defineProps<{ event: EventRecord; canManage: boolean }>()
const board = ref<InstanceType<typeof EventBoard>>()
const editable = computed(() => props.canManage && props.event.status !== 'archived')

const tables = useLoader(() => listTables(props.event.id))
const games = useLoader(() => listScheduleGames(props.event.id))
const categories = useLoader(() => listEventCategories(props.event.id))
const issues = useLoader(() => listScheduleIssues(props.event.id))
const days = useLoader(() => listEventDays(props.event.id))

const all = [tables, games, categories, issues, days]
const loading = computed(() => all.some((l) => l.loading.value))
const firstError = computed(() => all.map((l) => l.error.value).find(Boolean) ?? null)
let reloadRequested = false
let reloadPromise: Promise<void> | undefined

const labels = computed(() => {
  const map: Record<string, string> = {}
  for (const game of games.data.value ?? []) {
    const team = game.expand?.team?.name ?? t('scheduling.unknownTeam')
    const round = game.expand?.round?.name
    map[game.id] = round ? `${team} (${round})` : team
  }
  return map
})

function reload() {
  reloadRequested = true
  if (reloadPromise) return reloadPromise

  reloadPromise = (async () => {
    while (reloadRequested) {
      reloadRequested = false
      await Promise.all(all.map((loader) => loader.load()))
    }
  })().finally(() => {
    reloadPromise = undefined
  })
  return reloadPromise
}

/** E3-04: conflicts on the cards they concern, and from the list to the card. */
const cardIssues = computed(() => issuesByCard(issues.data.value ?? [], games.data.value ?? []))
function locate(issue: ScheduleIssue) {
  const selector = cardSelector(issue, games.data.value ?? [])
  const el = selector ? document.querySelector<HTMLElement>(selector) : null
  if (!el) return
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' })
  el.classList.remove('j-attention')
  void el.offsetWidth
  el.classList.add('j-attention')
  setTimeout(() => el.classList.remove('j-attention'), 2400)
}

/** Generation places games: the board shows them too. */
function onGenerated() {
  void reload()
  void board.value?.reload()
}

onMounted(reload)
watch(() => props.event.id, reload)
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- First, so the loading state of the panels below never shifts it during a drag. -->
    <EventBoard
      v-if="canManage"
      ref="board"
      :event-id="event.id"
      :editable="editable"
      :issues="cardIssues"
      @changed="reload"
    />
    <div class="flex flex-wrap items-center justify-end gap-2">
      <span class="text-sm text-muted-foreground">{{ t('scheduling.export.label') }}</span>
      <ExportButtons
        :title="t('scheduling.export.title', { event: event.name })"
        :tables="
          () => [
            gamesTable(
              games.data.value ?? [],
              categories.data.value ?? [],
              days.data.value ?? [],
              event.time_decimals ?? 0,
            ),
          ]
        "
        :disabled="!games.data.value?.length"
      />
    </div>
    <ErrorAlert :error="firstError" />
    <p v-if="loading && !games.data.value" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
    </p>
    <GenerateSchedulePanel
      :event-id="event.id"
      :issues="issues.data.value ?? []"
      :labels="labels"
      :editable="canManage"
      @changed="onGenerated"
      @locate="locate"
    />
    <ScheduleGamesPanel
      :games="games.data.value ?? []"
      :tables="tables.data.value ?? []"
      :editable="canManage"
      @changed="reload"
    />
  </div>
</template>
