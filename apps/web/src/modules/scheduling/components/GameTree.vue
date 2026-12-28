<script setup lang="ts">
import FoldOut from '@/shared/components/FoldOut.vue'
import { t } from '@/i18n'
import { computed, nextTick, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  ShuffleIcon,
  WandSparklesIcon,
  XIcon,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { createTable } from '@/modules/board/api'
import IssueMark from '@/modules/board/components/IssueMark.vue'
import GenerateGamesDialog from '@/modules/headToHead/components/GenerateGamesDialog.vue'
import GenerateVisitsDialog from '@/modules/judged/components/GenerateVisitsDialog.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FilterChips from '@/shared/components/FilterChips.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { CategoryRecord, GameRecord, RoundRecord, TableRecord } from '@/shared/types/records'
import { generateSchedule, type ScheduleIssue } from '../api'
import { gameTeams, groupUnplaced, isPlaced, issueMessage, needsTable } from '../lib'
import {
  buildTree,
  filterTree,
  formatOf,
  isDeliberation,
  judgesOf,
  type TreeCategory,
} from '../matchTree'
import GameSequenceDialog from './GameSequenceDialog.vue'
import JudgeMenu from './JudgeMenu.vue'

/**
 * The games of the event as a tree (M14): category → round → table → game. Judges are assigned
 * to a single game or to everything below a level, and missing games are created on the round
 * they belong to. Other staff see the same tree without the controls.
 */
const props = defineProps<{
  eventId: string
  categories: CategoryRecord[]
  rounds: RoundRecord[]
  tables: TableRecord[]
  games: GameRecord[]
  judges: { id: string; name: string }[]
  /** Active teams per category id. */
  teamCounts: Record<string, number>
  issues: ScheduleIssue[]
  editable: boolean
}>()
const emit = defineEmits<{
  /** Games were created or moved: reload. */
  changed: []
  judge: [games: GameRecord[], judge: string, assign: boolean]
}>()

const root = ref<HTMLElement>()
const tableById = computed(() => new Map(props.tables.map((x) => [x.id, x])))
const judgeName = computed(() => new Map(props.judges.map((x) => [x.id, x.name])))
const nameOf = (id: string) => judgeName.value.get(id) ?? '?'

const unplaced = computed(() => props.games.filter((game) => !isPlaced(game)).length)
const needsJudge = (game: GameRecord) => {
  const j = judgesOf(game, tableById.value)
  return isOpenGame(game) && !j.table.length && !j.own.length
}
const isOpenGame = (game: GameRecord) => game.status === 'scheduled'
const withoutJudge = (games: GameRecord[]) => games.filter(needsJudge).length

// --- Filters -------------------------------------------------------------------------------

const categoryFilter = ref('')
const onlyMissing = ref(false)
const tree = computed(() => {
  const all = buildTree(props.categories, props.rounds, props.tables, props.games).filter(
    (c) => !categoryFilter.value || c.category.id === categoryFilter.value,
  )
  return onlyMissing.value ? filterTree(all, needsJudge) : all
})

// --- Open and closed branches --------------------------------------------------------------

/** What the user opened or closed; the rest follows the default (first round of each open). */
const toggled = reactive(new Map<string, boolean>())
const isOpen = (key: string, byDefault: boolean) =>
  onlyMissing.value || (toggled.get(key) ?? byDefault)
const toggle = (key: string, byDefault: boolean) => toggled.set(key, !isOpen(key, byDefault))
/** Categories without teams and games start closed. */
const inUse = (c: TreeCategory) => c.games.length > 0 || !!props.teamCounts[c.category.id]
const tableKey = (round: string, table: string) => `${round}:${table}`
function setAll(open: boolean) {
  for (const c of tree.value) {
    toggled.set(c.category.id, true)
    for (const r of c.rounds) {
      toggled.set(r.round.id, open)
      for (const x of r.tables) toggled.set(tableKey(r.round.id, x.id), true)
    }
  }
}

/** Opens the branches above a game and points at it (from the list of conflicts). */
async function reveal(gameId: string) {
  const game = props.games.find((g) => g.id === gameId)
  const round = props.rounds.find((r) => r.id === game?.round)
  if (!game || !round) return
  categoryFilter.value = ''
  onlyMissing.value = false
  toggled.set(round.category, true)
  toggled.set(round.id, true)
  toggled.set(tableKey(round.id, game.table), true)
  await nextTick()
  return root.value?.querySelector<HTMLElement>(`[data-game="${gameId}"]`) ?? undefined
}

// --- Issues of a game ----------------------------------------------------------------------

const issuesOf = computed(() => {
  const map = new Map<string, string[]>()
  for (const issue of props.issues) {
    // Shown as "No judge" in the row.
    if (issue.code === 'missing_table_judge') continue
    map.set(issue.gameId, [...(map.get(issue.gameId) ?? []), issueMessage(issue)])
  }
  return map
})

// --- Creating games ------------------------------------------------------------------------

const dialogRound = ref<RoundRecord>()
const dialogOpen = ref(false)
const dialogCategory = computed(() =>
  props.categories.find((c) => c.id === dialogRound.value?.category),
)
function openGenerator(round: RoundRecord) {
  dialogRound.value = round
  dialogOpen.value = true
}

/** Games a category scored by runs still misses: one per team and round, on a table. */
function missingRuns(c: TreeCategory) {
  if (formatOf(c.category) !== 'runs') return 0
  const teams = props.teamCounts[c.category.id] ?? 0
  return c.rounds.reduce((sum, r) => {
    const placed = new Set(r.games.filter(isPlaced).map((g) => g.team)).size
    return sum + Math.max(0, teams - placed)
  }, 0)
}
defineExpose({ reveal, openGenerator })

const failed = ref<{ category: string; reasons: string[]; needsTable: boolean }>()
const generating = useSubmit(async (category: string) => {
  failed.value = undefined
  const outcome = await generateSchedule(props.eventId, false, category)
  if (outcome.status === 'complete') emit('changed')
  else {
    failed.value = {
      category,
      reasons:
        outcome.status === 'infeasible'
          ? groupUnplaced(outcome.unplaced, {}).map((g) => `${g.reason} (${g.teams.join(', ')})`)
          : [outcome.message],
      needsTable: outcome.status === 'infeasible' && needsTable(outcome),
    }
  }
})

/** Solves "no table": adds one to the category and creates the games. */
const addingTable = useSubmit(async (category: string) => {
  await createTable(props.eventId, category)
  emit('changed')
  await generating.run(category)
})

const placing = ref<GameRecord>()
const placingOpen = ref(false)
function place(game: GameRecord) {
  placing.value = game
  placingOpen.value = true
}

const tab = (name: string) => ({
  name: 'event',
  params: { id: props.eventId },
  query: { tab: name },
})

const attemptLabel = (game: GameRecord, category: CategoryRecord) =>
  formatOf(category) === 'judged'
    ? t('judged.words.visit', { n: game.attempt || 1 })
    : game.attempt > 1
      ? t('scheduling.tree.attempt', { n: game.attempt })
      : ''
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>{{ t('scheduling.tree.title') }}</CardTitle>
    </CardHeader>
    <CardContent class="flex flex-col gap-3">
      <p v-if="editable" class="text-sm text-muted-foreground">
        {{ t('scheduling.tree.description') }}
      </p>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p class="text-sm text-muted-foreground">
          <span data-testid="schedule-summary">{{
            t('scheduling.games.summary', {
              assigned: games.length - unplaced,
              unassigned: unplaced,
            })
          }}</span>
          <span
            v-if="withoutJudge(games)"
            class="text-warning-ink"
            data-testid="schedule-without-judge"
          >
            · {{ t('scheduling.tree.withoutJudge', withoutJudge(games)) }}</span
          >
        </p>
        <div class="ml-auto flex flex-wrap gap-2">
          <Button
            v-if="withoutJudge(games) || onlyMissing"
            :variant="onlyMissing ? 'default' : 'outline'"
            size="sm"
            :aria-pressed="onlyMissing"
            data-testid="only-missing"
            @click="onlyMissing = !onlyMissing"
            >{{ t('scheduling.tree.onlyMissing') }}</Button
          >
          <Button variant="outline" size="sm" :disabled="onlyMissing" @click="setAll(true)">{{
            t('scheduling.tree.expandAll')
          }}</Button>
          <Button variant="outline" size="sm" :disabled="onlyMissing" @click="setAll(false)">{{
            t('scheduling.tree.collapseAll')
          }}</Button>
        </div>
      </div>
      <FilterChips
        v-if="categories.length > 1"
        v-model="categoryFilter"
        :label="t('board.category')"
        :options="categories.map((c) => ({ value: c.id, label: c.code || c.name }))"
      />
      <ErrorAlert :error="generating.error.value ?? addingTable.error.value" :shown="[]" />

      <p v-if="!categories.length" class="text-sm text-muted-foreground">
        {{ t('scheduling.games.empty') }}
      </p>
      <p v-else-if="onlyMissing && !tree.length" class="text-sm text-muted-foreground">
        {{ t('scheduling.tree.allJudged') }}
      </p>

      <ul ref="root" class="flex flex-col gap-2" data-testid="schedule-games">
        <li
          v-for="c in tree"
          :key="c.category.id"
          class="rounded-lg border"
          :data-tree-category="c.category.code"
        >
          <div class="flex flex-wrap items-center gap-2 p-2">
            <button
              type="button"
              class="flex min-h-8 min-w-0 flex-1 basis-40 pointer-coarse:min-h-11 items-center gap-2 text-left"
              :aria-expanded="isOpen(c.category.id, inUse(c))"
              @click="toggle(c.category.id, inUse(c))"
            >
              <ChevronRightIcon
                class="j-chevron size-4 shrink-0"
                :class="{ 'rotate-90': isOpen(c.category.id, inUse(c)) }"
                aria-hidden="true"
              /><span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span class="font-semibold">{{ c.category.name }}</span>
                <span class="text-sm text-muted-foreground">{{
                  t('scheduling.tree.count', c.games.length)
                }}</span>
                <span v-if="withoutJudge(c.games)" class="text-sm text-warning-ink">{{
                  t('scheduling.tree.withoutJudge', withoutJudge(c.games))
                }}</span>
              </span>
            </button>
            <Button
              v-if="editable && !onlyMissing && missingRuns(c)"
              size="sm"
              :disabled="generating.pending.value"
              data-testid="create-runs"
              @click="generating.run(c.category.id)"
              ><WandSparklesIcon />{{ t('scheduling.tree.createRuns', missingRuns(c)) }}</Button
            >
            <JudgeMenu
              v-if="editable && c.games.length"
              :label="c.category.name"
              :games="c.games.filter(isOpenGame)"
              :all="games"
              :tables="tableById"
              :judges="judges"
              @change="(...args) => emit('judge', ...args)"
            />
          </div>
          <ul
            v-if="failed?.category === c.category.id"
            class="mx-2 mb-2 rounded-md border border-warning-edge bg-warning-surface p-2 text-sm text-warning-ink"
            role="alert"
            data-testid="create-runs-failed"
          >
            <li v-for="reason in failed.reasons" :key="reason">{{ reason }}</li>
            <li v-if="failed.needsTable" class="mt-2">
              <Button
                size="sm"
                :disabled="addingTable.pending.value"
                data-testid="fix-add-table"
                @click="addingTable.run(c.category.id)"
                ><PlusIcon />{{ t('scheduling.fix.tableAndCreate') }}</Button
              >
            </li>
          </ul>

          <FoldOut :open="isOpen(c.category.id, inUse(c))"
            ><div class="border-t pb-1">
              <p v-if="!c.rounds.length" class="px-8 py-2 text-sm text-muted-foreground">
                {{ t('scheduling.tree.noRounds') }}
                <RouterLink v-if="editable" :to="tab('categories')" class="underline">{{
                  t('scheduling.fix.round')
                }}</RouterLink>
              </p>
              <ul>
                <li
                  v-for="(r, index) in c.rounds"
                  :key="r.round.id"
                  class="pl-4"
                  :data-tree-round="r.round.key"
                >
                  <div class="flex flex-wrap items-center gap-2 py-1 pr-2">
                    <button
                      type="button"
                      class="flex min-h-8 min-w-0 flex-1 basis-40 pointer-coarse:min-h-11 items-center gap-2 text-left"
                      :aria-expanded="isOpen(r.round.id, index === 0)"
                      @click="toggle(r.round.id, index === 0)"
                    >
                      <ChevronRightIcon
                        class="j-chevron size-4 shrink-0"
                        :class="{ 'rotate-90': isOpen(r.round.id, index === 0) }"
                        aria-hidden="true"
                      /><span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span class="font-medium">{{ r.round.name }}</span>
                        <span class="text-sm text-muted-foreground">{{
                          t('scheduling.tree.count', r.games.length)
                        }}</span>
                        <span v-if="withoutJudge(r.games)" class="text-sm text-warning-ink">{{
                          t('scheduling.tree.withoutJudge', withoutJudge(r.games))
                        }}</span>
                      </span>
                    </button>
                    <Button
                      v-if="
                        editable &&
                        !onlyMissing &&
                        formatOf(c.category) !== 'runs' &&
                        !isDeliberation(c.category, r.round)
                      "
                      :variant="r.games.length ? 'ghost' : 'default'"
                      size="sm"
                      data-testid="create-round-games"
                      @click="openGenerator(r.round)"
                    >
                      <ShuffleIcon />{{
                        r.games.length
                          ? t('headToHead.games.regenerate')
                          : formatOf(c.category) === 'judged'
                            ? t('judged.visits.generate')
                            : t('headToHead.games.generate')
                      }}
                    </Button>
                    <JudgeMenu
                      v-if="editable && r.games.length"
                      :label="`${c.category.code} ${r.round.name}`"
                      :games="r.games.filter(isOpenGame)"
                      :all="games"
                      :tables="tableById"
                      :judges="judges"
                      @change="(...args) => emit('judge', ...args)"
                    />
                  </div>

                  <FoldOut :open="isOpen(r.round.id, index === 0)"
                    ><ul class="ml-2 border-l pl-4">
                      <li v-if="!r.games.length" class="py-1 text-sm text-muted-foreground">
                        <template v-if="isDeliberation(c.category, r.round)">{{
                          t('scheduling.tree.deliberation')
                        }}</template>
                        <template v-else-if="teamCounts[c.category.id]">{{
                          t('scheduling.tree.noGames')
                        }}</template>
                        <template v-else>
                          {{ t('scheduling.tree.noTeams') }}
                          <RouterLink v-if="editable" :to="tab('teams')" class="underline">{{
                            t('scheduling.fix.teams')
                          }}</RouterLink>
                        </template>
                      </li>
                      <li v-for="x in r.tables" :key="x.id" :data-tree-table="x.table?.name ?? ''">
                        <div class="flex flex-wrap items-center gap-2 py-1 pr-2">
                          <button
                            type="button"
                            class="flex min-h-8 min-w-0 flex-1 basis-40 pointer-coarse:min-h-11 items-center gap-2 text-left text-sm"
                            :aria-expanded="isOpen(tableKey(r.round.id, x.id), true)"
                            @click="toggle(tableKey(r.round.id, x.id), true)"
                          >
                            <ChevronRightIcon
                              class="j-chevron size-4 shrink-0"
                              :class="{ 'rotate-90': isOpen(tableKey(r.round.id, x.id), true) }"
                              aria-hidden="true"
                            /><span class="flex min-w-0 flex-wrap items-baseline gap-x-2">
                              <span class="font-medium">{{
                                x.table?.name ?? t('scheduling.tree.noTable')
                              }}</span>
                              <span class="text-muted-foreground">{{
                                t('scheduling.tree.count', x.games.length)
                              }}</span>
                              <span
                                v-if="x.table?.judges.length"
                                class="min-w-0 truncate text-muted-foreground"
                                >· {{ x.table.judges.map(nameOf).join(', ') }}</span
                              >
                            </span>
                          </button>
                          <JudgeMenu
                            v-if="editable"
                            :label="`${r.round.name}, ${x.table?.name ?? t('scheduling.tree.noTable')}`"
                            :games="x.games.filter(isOpenGame)"
                            :all="games"
                            :tables="tableById"
                            :judges="judges"
                            @change="(...args) => emit('judge', ...args)"
                          />
                        </div>

                        <FoldOut :open="isOpen(tableKey(r.round.id, x.id), true)"
                          ><ul class="mb-1 ml-2 divide-y border-l pl-4">
                            <li
                              v-for="game in x.games"
                              :key="game.id"
                              class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-1 pr-2 text-sm"
                              :data-game="game.id"
                            >
                              <span class="w-7 shrink-0 text-muted-foreground tabular-nums">{{
                                game.sequence ? `#${game.sequence}` : '–'
                              }}</span>
                              <span class="flex min-w-48 flex-1 items-center gap-2">
                                <RouterLink
                                  v-if="editable && isPlaced(game)"
                                  :to="{
                                    name: 'judging-game',
                                    params: { id: game.id },
                                    query: { from: $route.fullPath },
                                  }"
                                  class="underline-offset-2 hover:underline"
                                  >{{ gameTeams(game) }}</RouterLink
                                >
                                <span v-else>{{ gameTeams(game) }}</span>
                                <span
                                  v-if="attemptLabel(game, c.category)"
                                  class="text-xs text-muted-foreground"
                                  >{{ attemptLabel(game, c.category) }}</span
                                >
                                <span
                                  v-if="!isOpenGame(game)"
                                  class="rounded-full border px-2 text-xs text-muted-foreground"
                                  >{{ t(`scheduling.gameStatus.${game.status}`) }}</span
                                >
                                <IssueMark :reasons="issuesOf.get(game.id) ?? []" />
                              </span>
                              <span
                                class="flex flex-wrap items-center gap-1"
                                data-testid="game-judges"
                              >
                                <span
                                  v-for="id in judgesOf(game, tableById).table"
                                  :key="id"
                                  class="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                                  :title="t('scheduling.tree.viaTable')"
                                  >{{ nameOf(id) }}</span
                                >
                                <span
                                  v-for="id in judgesOf(game, tableById).own"
                                  :key="id"
                                  class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium"
                                  >{{ nameOf(id)
                                  }}<button
                                    v-if="editable"
                                    type="button"
                                    class="-mr-1 inline-flex items-center justify-center rounded-full p-0.5 pointer-coarse:size-11 text-muted-foreground hover:bg-muted hover:text-foreground"
                                    :aria-label="
                                      t('scheduling.tree.remove', {
                                        judge: nameOf(id),
                                        game: gameTeams(game),
                                      })
                                    "
                                    @click="emit('judge', [game], id, false)"
                                  >
                                    <XIcon class="size-3" aria-hidden="true" /></button
                                ></span>
                                <span v-if="needsJudge(game)" class="text-xs text-warning-ink">{{
                                  t('scheduling.tree.noJudge')
                                }}</span>
                              </span>
                              <span v-if="editable" class="flex items-center">
                                <JudgeMenu
                                  compact
                                  :label="gameTeams(game)"
                                  :games="[game]"
                                  :all="games"
                                  :tables="tableById"
                                  :judges="judges"
                                  @change="(...args) => emit('judge', ...args)"
                                />
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  :aria-label="
                                    t('scheduling.games.setSequence', { team: gameTeams(game) })
                                  "
                                  :title="t('scheduling.tree.move')"
                                  @click="place(game)"
                                >
                                  <PencilIcon />
                                </Button>
                              </span>
                            </li></ul
                        ></FoldOut>
                      </li></ul
                  ></FoldOut>
                </li>
              </ul></div
          ></FoldOut>
        </li>
      </ul>

      <GenerateGamesDialog
        :event-id="eventId"
        v-if="dialogRound && dialogCategory && formatOf(dialogCategory) === 'head_to_head'"
        :key="dialogRound.id"
        v-model:open="dialogOpen"
        :round="dialogRound"
        :team-count="teamCounts[dialogCategory.id] ?? 0"
        :rounds="rounds.filter((r) => r.category === dialogCategory!.id)"
        :has-games="games.some((g) => g.round === dialogRound!.id)"
        @generated="emit('changed')"
      />
      <GenerateVisitsDialog
        :event-id="eventId"
        v-else-if="dialogRound"
        :key="dialogRound.id"
        v-model:open="dialogOpen"
        :round="dialogRound"
        :has-games="games.some((g) => g.round === dialogRound!.id)"
        @generated="emit('changed')"
      />
      <GameSequenceDialog
        v-model:open="placingOpen"
        :game="placing"
        :tables="tables"
        @saved="emit('changed')"
      />
    </CardContent>
  </Card>
</template>
