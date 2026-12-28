<script setup lang="ts">
import { scrollBehavior } from '@/shared/motion'
import { t } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { snack } from '@/shared/snack'
import EventBoard from '@/modules/board/components/EventBoard.vue'
import { listEventDays } from '@/modules/rankings/api'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import ExportButtons from '@/shared/export/ExportButtons.vue'
import { errorDetails, toAppError } from '@/shared/api/errors'
import { useLoader } from '@/shared/composables/useSubmit'
import type { EventRecord, GameRecord } from '@/shared/types/records'
import {
  changeGameJudges,
  countTeams,
  listEventCategories,
  listEventJudges,
  listEventRounds,
  listScheduleGames,
  listScheduleIssues,
  listTables,
} from '../api'
import { gamesTable } from '../export'
import { cardSelector, gameLabel, issuesByCard, JUDGE_CODES } from '../lib'
import { formatOf, isDeliberation } from '../matchTree'
import type { ScheduleIssue } from '../api'
import GenerateSchedulePanel from './GenerateSchedulePanel.vue'
import GameTree from './GameTree.vue'

/**
 * The event's schedule (M4, M8-E, M14): managers assign tables, judges and teams on the board;
 * the tree below it shows every game, where judges are assigned and missing games created; the
 * schedule check lists what is still wrong.
 */
const props = defineProps<{ event: EventRecord; canManage: boolean }>()
const board = ref<InstanceType<typeof EventBoard>>()
const tree = ref<InstanceType<typeof GameTree>>()
const editable = computed(() => props.canManage && props.event.status !== 'archived')

const tables = useLoader(() => listTables(props.event.id))
const games = useLoader(() => listScheduleGames(props.event.id))
const categories = useLoader(() => listEventCategories(props.event.id))
const issues = useLoader(() => listScheduleIssues(props.event.id))
const days = useLoader(() => listEventDays(props.event.id))
const rounds = useLoader(() => listEventRounds(props.event.id))
const judges = useLoader(() => listEventJudges(props.event.id))
const teamCounts = useLoader(() => countTeams(props.event.id))

const all = [tables, games, categories, issues, days, rounds, judges, teamCounts]
const loading = computed(() => all.some((l) => l.loading.value))
const firstError = computed(() => all.map((l) => l.error.value).find(Boolean) ?? null)
let reloadRequested = false
let reloadPromise: Promise<void> | undefined

const labels = computed(() => {
  const map: Record<string, string> = {}
  for (const game of games.data.value ?? []) map[game.id] = gameLabel(game)
  return map
})

function reload() {
  reloadRequested = true
  if (reloadPromise) return reloadPromise

  reloadPromise = (async () => {
    try {
      while (reloadRequested) {
        reloadRequested = false
        await Promise.all(all.map((loader) => loader.load()))
      }
    } finally {
      // Right after the last check: a request in between would be lost.
      reloadPromise = undefined
    }
  })()
  return reloadPromise
}

// --- Judges of games (M14) -----------------------------------------------------------------

let judgeQueue = Promise.resolve()
/**
 * Adds a judge to games or removes them. One change at a time, each based on the versions the
 * one before it returned, so several judges can be ticked quickly.
 */
function onJudge(chosen: GameRecord[], judge: string, assign: boolean) {
  const ids = new Set(chosen.map((g) => g.id))
  judgeQueue = judgeQueue.then(async () => {
    const current = (games.data.value ?? []).filter((g) => ids.has(g.id))
    if (!current.length) return
    try {
      const changed = new Map(
        (
          await changeGameJudges(
            props.event.id,
            current,
            assign ? { add: [judge] } : { remove: [judge] },
          )
        ).map((g) => [g.id, g]),
      )
      games.data.value = games.data.value?.map((g) => ({ ...g, ...changed.get(g.id) }))
      await issues.load()
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        snack.warning(t('board.changedMeanwhile'))
        await reload()
      } else {
        // Judges are assigned far down the page: a toast is seen from there.
        const error = toAppError(e)
        snack.error([error.message, ...errorDetails(error)].join(' '))
      }
    }
    void board.value?.reload()
  })
}

/** Head-to-head and judged rounds that still need their games. */
const openRounds = computed(() => {
  const withGames = new Set(games.data.value?.map((g) => g.round))
  const generated = new Map(
    (categories.data.value ?? []).filter((c) => formatOf(c) !== 'runs').map((c) => [c.id, c]),
  )
  return (rounds.data.value ?? [])
    .filter(
      (r) =>
        generated.has(r.category) &&
        !withGames.has(r.id) &&
        !isDeliberation(generated.get(r.category)!, r) &&
        teamCounts.data.value?.[r.category],
    )
    .map((round) => ({ round, label: `${generated.get(round.category)!.code} ${round.name}` }))
})

/** Games whose teams are not cards on the board: judged and head-to-head ones are generated. */
function isGenerated(gameId: string) {
  const category = games.data.value?.find((g) => g.id === gameId)?.expand?.round?.category
  const record = categories.data.value?.find((c) => c.id === category)
  return !!record && formatOf(record) !== 'runs'
}

/** E3-04: conflicts on the cards they concern, and from the list to the card or game. */
const cardIssues = computed(() => issuesByCard(issues.data.value ?? [], games.data.value ?? []))
async function locate(issue: ScheduleIssue) {
  const selector = cardSelector(issue, games.data.value ?? [])
  const inTree = JUDGE_CODES.has(issue.code) || isGenerated(issue.gameId) || !props.canManage
  const el = inTree
    ? await tree.value?.reveal(issue.gameId)
    : selector
      ? document.querySelector<HTMLElement>(selector)
      : null
  if (!el) return
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: scrollBehavior() })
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
    <ErrorAlert :error="firstError" />
    <p v-if="loading && !games.data.value" class="text-sm text-muted-foreground">
      {{ t('common.loading') }}
    </p>
    <GameTree
      v-else
      ref="tree"
      :event-id="event.id"
      :categories="categories.data.value ?? []"
      :rounds="rounds.data.value ?? []"
      :tables="tables.data.value ?? []"
      :games="games.data.value ?? []"
      :judges="judges.data.value ?? []"
      :team-counts="teamCounts.data.value ?? {}"
      :issues="issues.data.value ?? []"
      :editable="editable"
      @changed="onGenerated"
      @judge="onJudge"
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
              tables.data.value ?? [],
              judges.data.value ?? [],
            ),
          ]
        "
        :disabled="!games.data.value?.length"
      />
    </div>
    <GenerateSchedulePanel
      :event-id="event.id"
      :issues="issues.data.value ?? []"
      :labels="labels"
      :editable="editable"
      :categories="categories.data.value ?? []"
      :open-rounds="openRounds"
      @changed="onGenerated"
      @locate="locate"
      @generate="(round) => tree?.openGenerator(round)"
    />
  </div>
</template>
