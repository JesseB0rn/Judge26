<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PrinterIcon } from '@lucide/vue'
import {
  rank,
  defaultRankingConfig,
  EXAMPLE_RANKING_CONFIG,
  type Ranking,
  type RankingConfig,
  type TeamInput,
} from '@judge26/ranking-engine'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import LiveIndicator from '@/modules/live/components/LiveIndicator.vue'
import { useLiveUpdates } from '@/modules/live/useLiveUpdates'
import { getCategory, listGameRules, listRulesets } from '@/modules/scoring/api'
import { activeVersionForRound } from '@/modules/scoring/lib'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import ExportButtons from '@/shared/export/ExportButtons.vue'
import EventFrame from '@/modules/events/components/EventFrame.vue'
import { recallCategoryEvent } from '@/modules/events/frameMemory'
import PageHeader from '@/shared/components/PageHeader.vue'
import { toAppError, type AppError } from '@/shared/api/errors'
import { useSessionStore } from '@/shared/auth/session'
import { useSubmit } from '@/shared/composables/useSubmit'
import { useUnsavedChanges } from '@/shared/composables/useUnsavedChanges'
import { defaultEditorMode, type EditorMode } from '@/shared/diagram/types'
import { eventBackTarget, useQueryRefs } from '@/shared/composables/useQueryRefs'
import { formatDateTime } from '@/shared/format'
import type {
  CategoryRecord,
  CompetitionDayRecord,
  GameRecord,
  RankingSnapshotRecord,
  RoundRecord,
  GameRuleRecord,
  RulesetRecord,
  TeamRecord,
} from '@/shared/types/records'
import {
  createSnapshot,
  listApprovedTeams,
  listEventDays,
  listGames,
  listRounds,
  listSnapshots,
  saveRankingConfig,
} from '../api'
import { parseRankingConfig, toTeamInputs } from '../lib'
import { rankingTable, resultsTable } from '../export'
import GameDialog from '../components/GameDialog.vue'
import RankingBuilder from '../components/RankingBuilder.vue'
import RankingTable from '../components/RankingTable.vue'
import ResultsMatrix from '../components/ResultsMatrix.vue'
import RoundsPanel from '../components/RoundsPanel.vue'
import type { Standings } from '@judge26/match-engine'
import { listTables } from '@/modules/scheduling/api'
import { getStandings, type StandingsPayload } from '@/modules/headToHead/api'
import { gamesTable, placingTable, standingsTable } from '@/modules/headToHead/export'
import GamesPanel from '@/modules/headToHead/components/GamesPanel.vue'
import HeadToHeadConfigForm from '@/modules/headToHead/components/HeadToHeadConfigForm.vue'
import ResultsGrid from '@/modules/headToHead/components/ResultsGrid.vue'
import PlacingTable from '@/modules/headToHead/components/PlacingTable.vue'
import StandingsTable from '@/modules/headToHead/components/StandingsTable.vue'
import type { TableRecord } from '@/shared/types/records'
import { getDeliberation, type DeliberationPayload } from '@/modules/judged/api'
import AwardsPanel from '@/modules/judged/components/AwardsPanel.vue'
import DeliberationPanel from '@/modules/judged/components/DeliberationPanel.vue'
import { awardsTable, deliberationTable, gradesTable } from '@/modules/judged/export'
import { deliberationKeys } from '@/modules/judged/lib'
import VisitsPanel from '@/modules/judged/components/VisitsPanel.vue'

/** Rounds, results, ranking configuration, live ranking and snapshots of a category (M3). */
const props = defineProps<{ id: string }>()
const session = useSessionStore()

const category = ref<CategoryRecord>()
const rounds = ref<RoundRecord[]>([])
const days = ref<CompetitionDayRecord[]>([])
const teams = ref<TeamRecord[]>([])
const games = ref<GameRecord[]>([])
const snapshots = ref<RankingSnapshotRecord[]>([])
const rulesets = ref<RulesetRecord[]>([])
const gameRules = ref<GameRuleRecord[]>([])
const text = ref('')
const loading = ref(true)
const loadError = ref<AppError>()
const { tab } = useQueryRefs({ tab: 'ranking' })
// Deep link from the schedule planner: open a round's settings and offer the way back (M4-14-16).
const route = useRoute()
const editRound = computed(() =>
  typeof route.query.round === 'string' ? route.query.round : undefined,
)
// M11-08: Back returns to the page this one was opened from, else to the event's Categories tab.
const fromBack = computed(() => eventBackTarget(route.query.from))
const fromPlanner = computed(() => !!fromBack.value?.split('?')[0]?.endsWith('/planner'))
const editor = ref<EditorMode>(defaultEditorMode())

// M12: a head-to-head category shows standings, its games and the match configuration instead.
const isH2h = computed(() => category.value?.format === 'head_to_head')
const standings = ref<StandingsPayload>()
const tables = ref<TableRecord[]>([])
async function loadStandings() {
  if (!isH2h.value || isTemplate.value) return
  standings.value = await getStandings(props.id)
}
const standingsTables = (result: Standings) => [
  ...(result.placing ? [placingTable(result.placing)] : []),
  standingsTable(result),
]
const standingsExport = () => {
  const names = new Map(teams.value.map((x) => [x.id, x.name]))
  const tableNames = new Map(tables.value.map((x) => [x.id, x.name]))
  return [
    ...standingsTables(standings.value!.result),
    gamesTable(standings.value!.games, names, tableNames),
  ]
}
// M13: a judged category shows its visits and the deliberation.
const isJudged = computed(() => category.value?.format === 'judged')
const deliberation = ref<DeliberationPayload>()
async function loadDeliberation() {
  if (!isJudged.value || isTemplate.value || !canDeliberate.value) return
  deliberation.value = await getDeliberation(props.id)
}
/** Head judges, event managers and admins see the deliberation and enter corrections (M13-12). */
const canDeliberate = computed(() => {
  if (!category.value?.event) return false
  return (
    session.isAdmin ||
    session.rolesFor(category.value.event).some((r) => r === 'head_judge' || r === 'event_manager')
  )
})

const openH2hGames = computed(
  () => standings.value?.games.filter((g) => g.status !== 'completed').length ?? 0,
)

const event = computed(() => category.value?.expand?.event)
// The header and navigation do not wait for the category.
const frameEvent = computed(() => event.value ?? recallCategoryEvent(props.id))
const isTemplate = computed(() => !!category.value && !category.value.event)
const canManage = computed(() => {
  if (!category.value) return false
  if (isTemplate.value) return session.isAdmin
  return session.canManageEvent(category.value.event) && event.value?.status !== 'archived'
})
const savedText = computed(() =>
  category.value?.ranking ? JSON.stringify(category.value.ranking, null, 2) : '',
)
// Live preview with the event's run time precision (M10-20), as the server ranks.
const timeDecimals = computed(
  () => event.value?.time_decimals ?? (isTemplate.value ? undefined : 0),
)
const parsed = computed(() => parseRankingConfig(text.value, timeDecimals.value))
const dirty = computed(() => text.value !== savedText.value)
const inputs = computed(() => toTeamInputs(teams.value, games.value, rounds.value))
const ranking = computed(() =>
  parsed.value.config ? rank(parsed.value.config, inputs.value) : undefined,
)

// Exports (M7-05, M7-06): the ranking as shown, and the results it was computed from.
function exportTables(data: { ranking: Ranking; config: RankingConfig; inputs: TeamInput[] }) {
  const context = { ...data, teams: teams.value, rounds: rounds.value }
  return [rankingTable(context), resultsTable(context)]
}
const liveExport = () =>
  exportTables({
    ranking: ranking.value!,
    config: parsed.value.config!.config,
    inputs: inputs.value,
  })
const snapshotExport = () =>
  shownSnapshot.value?.kind === 'standings'
    ? standingsTables(shownSnapshot.value.result as unknown as Standings)
    : exportTables({
        ranking: shownSnapshot.value!.result,
        config: shownSnapshot.value!.config as RankingConfig,
        inputs: (shownSnapshot.value!.inputs as TeamInput[]) ?? [],
      })
const unknownRounds = computed(() => {
  const config = parsed.value.config
  if (!config) return []
  const existing = new Set(rounds.value.map((r) => r.key))
  return [...config.rounds.keys()].filter((key) => !existing.has(key))
})

// Incremented whenever rounds or games are reloaded, so a slower earlier load (the initial one)
// cannot overwrite newer data, e.g. a round added while the page was still loading. Rounds and
// games are tracked separately: listing rounds can take seconds (its access rule), and a saved
// result must not wait for it.
let roundsVersion = 0
let gamesVersion = 0

async function loadRounds() {
  const version = ++roundsVersion
  const r = await listRounds(props.id)
  if (version === roundsVersion) rounds.value = r
}

/** Results only: saving a game never changes the rounds. */
async function loadGames() {
  if (isTemplate.value) return
  const version = ++gamesVersion
  const g = await listGames(props.id)
  if (version === gamesVersion) games.value = g
}

async function loadResults() {
  await Promise.all([loadRounds(), loadGames(), loadStandings(), loadDeliberation()])
}

async function loadDays(eventId: string) {
  try {
    days.value = (await listEventDays(eventId)) ?? []
  } catch {
    days.value = []
  }
}

async function load() {
  loading.value = true
  const rv = ++roundsVersion
  const gv = ++gamesVersion
  try {
    category.value = await getCategory(props.id)
    text.value = savedText.value
    const template = !category.value.event
    // Days only add a field to the rounds form; they must not delay the rounds themselves.
    if (!template) void loadDays(category.value.event)
    const [r, t, g, s, rs, gr] = await Promise.all([
      listRounds(props.id),
      template ? [] : listApprovedTeams(props.id),
      template ? [] : listGames(props.id),
      template ? [] : listSnapshots(props.id),
      listRulesets(props.id),
      listGameRules(props.id),
    ])
    if (rv === roundsVersion) rounds.value = r
    if (gv === gamesVersion) games.value = g
    teams.value = t
    snapshots.value = s
    rulesets.value = rs ?? []
    gameRules.value = gr ?? []
    if (template) tab.value = 'rounds'
    if (isH2h.value && !template) {
      await loadStandings()
      tables.value = (await listTables(category.value.event)) ?? []
    }
    if (isJudged.value && !template) await loadDeliberation()
  } catch (e) {
    loadError.value = toAppError(e)
  } finally {
    loading.value = false
  }
}

const saveConfig = useSubmit(
  async () => {
    category.value = {
      ...category.value!,
      ...(await saveRankingConfig(props.id, parsed.value.definition ?? null)),
    }
    text.value = savedText.value
  },
  { success: () => t('rankings.view.configSaved') },
)

const canSaveConfig = computed(
  () =>
    canManage.value &&
    dirty.value &&
    !parsed.value.syntaxError &&
    !parsed.value.issues.length &&
    !saveConfig.pending.value,
)
useUnsavedChanges(() => canManage.value && dirty.value)

function useTemplate(config: RankingConfig) {
  text.value = JSON.stringify(config, null, 2)
  tab.value = 'configuration'
}

// Live ranking (M6-01): reload results whenever the event's data changes, e.g. a head judge
// approves or corrects a score on another device.
const live = useLiveUpdates(() => category.value?.event || undefined, loadResults)
const updatedAt = ref<Date>()
watch(games, () => (updatedAt.value = new Date()))

// Provisional results (M6-02): games without a final result yet.
const openGames = computed(() => games.value.filter((g) => g.status === 'scheduled').length)

// Results dialog
const dialogOpen = ref(false)
const dialogTeam = ref<TeamRecord>()
const dialogRound = ref<RoundRecord>()
/** Manually recorded results are scored with the active version of the round's game. */
const dialogRuleset = computed(() =>
  dialogRound.value
    ? activeVersionForRound(dialogRound.value, gameRules.value, rulesets.value)
    : undefined,
)
function openGame(team: TeamRecord, round: RoundRecord) {
  dialogTeam.value = team
  dialogRound.value = round
  dialogOpen.value = true
}

// Snapshots
const snapshotTitle = ref('')
const selectedSnapshot = ref('')
const shownSnapshot = computed(() => snapshots.value.find((s) => s.id === selectedSnapshot.value))
/** A head-to-head snapshot holds standings. */
const shownStandings = computed(() =>
  shownSnapshot.value?.kind === 'standings'
    ? (shownSnapshot.value.result as unknown as Standings)
    : null,
)
const publish = useSubmit(
  async () => {
    const created = await createSnapshot(props.id, snapshotTitle.value)
    snapshots.value = [created, ...snapshots.value]
    selectedSnapshot.value = created.id
    snapshotTitle.value = ''
    tab.value = 'snapshots'
  },
  { success: () => t('rankings.view.snapshotPublished') },
)

onMounted(load)
</script>

<template>
  <ErrorAlert :error="loadError" />
  <!-- M11-15: a category of an event is shown in the event frame, under Categories. -->
  <EventFrame
    v-if="frameEvent"
    :event-id="frameEvent.id"
    :event="frameEvent"
    section="categories"
  />
  <Skeleton v-if="loading && !category" class="h-10 w-1/2" />
  <template v-else-if="category">
    <PageHeader
      :title="t('rankings.view.title', { category: category.name })"
      :description="event ? category.code : `${category.code} · ${t('categories.template')}`"
      :sub="!!event"
    >
      <template #actions>
        <Button v-if="fromBack" as-child variant="outline">
          <RouterLink :to="fromBack" data-testid="back-link">{{
            fromPlanner ? t('rankings.view.backToPlanner') : t('common.back')
          }}</RouterLink>
        </Button>
        <Button v-else-if="!event" as-child variant="outline">
          <RouterLink :to="{ name: 'category-library' }">{{
            t('rankings.view.backToLibrary')
          }}</RouterLink>
        </Button>
      </template>
    </PageHeader>

    <Tabs v-model="tab">
      <TabsList>
        <TabsTrigger v-if="!isTemplate" value="ranking">{{
          isH2h ? t('headToHead.standings.title') : t('categories.ranking')
        }}</TabsTrigger>
        <TabsTrigger v-if="!isTemplate" value="results">{{
          isH2h
            ? t('headToHead.games.title')
            : isJudged
              ? t('judged.visits.title')
              : t('rankings.view.results')
        }}</TabsTrigger>
        <TabsTrigger v-if="!isTemplate && isJudged && canDeliberate" value="deliberation">{{
          t('judged.deliberation.title')
        }}</TabsTrigger>
        <TabsTrigger value="rounds">{{ t('administration.audit.areas.rounds') }}</TabsTrigger>
        <TabsTrigger value="configuration">{{ t('rankings.view.configuration') }}</TabsTrigger>
        <TabsTrigger v-if="!isTemplate" value="snapshots">{{
          t('rankings.view.snapshots')
        }}</TabsTrigger>
      </TabsList>

      <TabsContent v-if="!isTemplate && isH2h" value="ranking" class="flex flex-col gap-4">
        <template v-if="standings">
          <div class="flex flex-wrap items-center gap-2">
            <LiveIndicator :status="live.status.value" :updated-at="updatedAt" />
            <span v-if="category.public_live" class="text-sm text-muted-foreground">{{
              t('rankings.view.livePublic')
            }}</span>
            <div class="ml-auto">
              <ExportButtons
                :title="t('rankings.export.title', { category: category.name })"
                :tables="standingsExport"
              />
            </div>
          </div>
          <Alert v-if="openH2hGames" data-testid="provisional">
            <AlertDescription>{{
              t('rankings.view.provisional', {
                open: openH2hGames,
                total: standings.games.length,
              })
            }}</AlertDescription>
          </Alert>
          <template v-if="standings.result.placing">
            <h2 class="text-lg font-semibold">{{ t('headToHead.placing.title') }}</h2>
            <PlacingTable :placing="standings.result.placing" />
            <p class="text-sm text-muted-foreground">
              {{ t('headToHead.placing.explanation') }}
            </p>
            <h2 class="mt-2 text-lg font-semibold">{{ t('headToHead.placing.before') }}</h2>
          </template>
          <StandingsTable :standings="standings.result" />
          <p class="text-sm text-muted-foreground">{{ t('headToHead.standings.explanation') }}</p>
          <form
            v-if="canManage"
            class="flex flex-wrap items-end gap-2"
            @submit.prevent="publish.run()"
          >
            <Input
              v-model="snapshotTitle"
              class="max-w-xs"
              :placeholder="t('rankings.view.snapshotPlaceholder')"
              :aria-label="t('rankings.view.snapshotTitle')"
              required
            />
            <Button type="submit" :disabled="publish.pending.value">{{
              t('rankings.view.publishSnapshot')
            }}</Button>
          </form>
          <p v-if="canManage" class="text-sm text-muted-foreground" data-testid="snapshot-hint">
            {{ t('rankings.view.snapshotHint') }}
            <RouterLink
              :to="{
                name: 'event',
                params: { id: category.event },
                query: { tab: 'publication' },
              }"
              class="underline underline-offset-2"
              >{{ t('events.tabs.publication') }}</RouterLink
            >.
          </p>
          <ErrorAlert :error="publish.error.value" />
        </template>
      </TabsContent>
      <TabsContent v-if="!isTemplate && !isH2h" value="ranking" class="flex flex-col gap-4">
        <Alert v-if="!parsed.config">
          <AlertDescription>{{ t('rankings.view.configureFirst') }}</AlertDescription>
        </Alert>
        <template v-else-if="ranking">
          <div class="flex flex-wrap items-center gap-2">
            <LiveIndicator :status="live.status.value" :updated-at="updatedAt" />
            <span
              v-if="category.published_snapshot"
              class="text-sm text-muted-foreground"
              data-testid="publication-state"
              >{{ t('live.publication.published').replace(/\.$/, '') }}</span
            >
            <span v-else-if="category.public_live" class="text-sm text-muted-foreground">{{
              t('rankings.view.livePublic')
            }}</span>
            <div class="ml-auto flex flex-wrap gap-1">
              <ExportButtons
                :title="t('rankings.export.title', { category: category.name })"
                :tables="liveExport"
                :disabled="dirty"
              />
              <Button v-if="!dirty" as-child variant="outline" size="sm">
                <RouterLink :to="{ name: 'category-ranking-report', params: { id: category.id } }"
                  ><PrinterIcon /> PDF</RouterLink
                >
              </Button>
            </div>
          </div>
          <Alert v-if="dirty">
            <AlertDescription>{{ t('rankings.view.unsavedPreview') }}</AlertDescription>
          </Alert>
          <Alert v-if="openGames" data-testid="provisional">
            <AlertDescription>
              {{ t('rankings.view.provisional', { open: openGames, total: games.length }) }}
            </AlertDescription>
          </Alert>
          <RankingTable
            :ranking="ranking"
            :config="parsed.config.config"
            :seconds-only="!!event?.time_seconds_only"
            :changes-key="dirty ? undefined : `admin:${id}`"
          />
          <p
            v-if="ranking.issues.length"
            class="text-sm text-destructive"
            data-testid="ranking-issues"
          >
            {{ t('rankings.view.ignored', ranking.issues.length) }}
            {{ ranking.issues.map((i) => i.message).join(' ') }}
          </p>
          <form
            v-if="canManage"
            class="flex flex-wrap items-end gap-2"
            @submit.prevent="publish.run()"
          >
            <Input
              v-model="snapshotTitle"
              class="max-w-xs"
              :placeholder="t('rankings.view.snapshotPlaceholder')"
              :aria-label="t('rankings.view.snapshotTitle')"
              required
            />
            <Button type="submit" :disabled="publish.pending.value || dirty">{{
              t('rankings.view.publishSnapshot')
            }}</Button>
            <span v-if="dirty" class="text-sm text-muted-foreground">{{
              t('rankings.view.saveFirst')
            }}</span>
          </form>
          <p v-if="canManage" class="text-sm text-muted-foreground" data-testid="snapshot-hint">
            {{ t('rankings.view.snapshotHint') }}
            <RouterLink
              :to="{
                name: 'event',
                params: { id: category.event },
                query: { tab: 'publication' },
              }"
              class="underline underline-offset-2"
              >{{ t('events.tabs.publication') }}</RouterLink
            >.
          </p>
          <ErrorAlert :error="publish.error.value" />
        </template>
      </TabsContent>

      <TabsContent v-if="!isTemplate && isH2h" value="results" class="flex flex-col gap-6">
        <GamesPanel
          :event-id="category?.event ?? ''"
          :rounds="rounds"
          :teams="teams"
          :games="standings?.games ?? []"
          :tables="tables"
          :editable="canManage"
          @changed="loadResults"
        />
        <section v-if="standings?.games.length" class="flex flex-col gap-2">
          <h2 class="text-lg font-semibold">{{ t('headToHead.grid.title') }}</h2>
          <ResultsGrid :teams="teams" :games="standings.games" />
        </section>
      </TabsContent>
      <TabsContent v-if="!isTemplate && isJudged" value="results">
        <VisitsPanel
          :event-id="category?.event ?? ''"
          :rounds="rounds"
          :data="deliberation"
          :deliberation="deliberationKeys(category.ranking as RankingConfig | null)"
          :editable="canManage"
          @changed="loadResults"
        />
      </TabsContent>
      <TabsContent v-if="!isTemplate && isJudged && canDeliberate" value="deliberation">
        <div v-if="deliberation" class="mb-3 flex justify-end">
          <ExportButtons
            :title="t('judged.export.title', { category: category.name })"
            :tables="
              () => [
                deliberationTable(deliberation!),
                gradesTable(deliberation!),
                ...(deliberation!.awards?.length ? [awardsTable(deliberation!)] : []),
              ]
            "
          />
        </div>
        <DeliberationPanel
          v-if="deliberation"
          :data="deliberation"
          :editable="canDeliberate && event?.status !== 'archived'"
          @changed="loadResults"
        />
        <AwardsPanel
          v-if="deliberation"
          class="mt-8"
          :data="deliberation"
          :editable="canDeliberate && event?.status !== 'archived'"
          @changed="loadResults"
        />
      </TabsContent>
      <TabsContent v-if="!isTemplate && !isH2h && !isJudged" value="results">
        <Alert v-if="!rounds.length"
          ><AlertDescription>{{ t('rankings.view.addRoundsFirst') }}</AlertDescription></Alert
        >
        <ResultsMatrix
          v-else
          :teams="teams"
          :rounds="rounds"
          :games="games"
          :decimals="timeDecimals ?? 0"
          :seconds-only="!!event?.time_seconds_only"
          :editable="canManage"
          @open="openGame"
        />
      </TabsContent>

      <TabsContent value="rounds">
        <RoundsPanel
          :category-id="category.id"
          :rounds="rounds"
          :days="days"
          :game-rules="gameRules"
          :editable="canManage"
          :edit-round="editRound"
          :event-id="category.event || undefined"
          @changed="loadResults"
        />
      </TabsContent>

      <TabsContent v-if="isH2h" value="configuration">
        <HeadToHeadConfigForm
          :category="category"
          :editable="canManage"
          @saved="(c) => ((category = { ...category!, ...c }), loadStandings())"
        />
      </TabsContent>
      <TabsContent v-else value="configuration" class="flex flex-col gap-3">
        <div v-if="canManage" class="flex flex-wrap gap-2">
          <Button
            variant="outline"
            :disabled="!rounds.length"
            @click="
              useTemplate(defaultRankingConfig(rounds.map((r) => ({ key: r.key, label: r.name }))))
            "
          >
            {{ t('rankings.view.generate') }}
          </Button>
          <Button variant="outline" @click="useTemplate(EXAMPLE_RANKING_CONFIG)">{{
            t('rankings.view.example')
          }}</Button>
          <Button class="ml-auto" :disabled="!canSaveConfig" @click="saveConfig.run()">
            {{ t('rankings.view.saveConfig') }}
          </Button>
        </div>
        <ErrorAlert :error="saveConfig.error.value" />
        <Alert v-if="unknownRounds.length" variant="destructive">
          <AlertDescription>
            {{ t('rankings.view.unknownRounds', { rounds: unknownRounds.join(', ') }) }}
          </AlertDescription>
        </Alert>
        <RankingBuilder
          v-model="text"
          v-model:mode="editor"
          :readonly="!canManage"
          :ranking="ranking"
          :rounds="rounds.map((r) => ({ key: r.key, label: r.name }))"
          @save="canSaveConfig && saveConfig.run()"
        />
      </TabsContent>

      <TabsContent v-if="!isTemplate" value="snapshots" class="flex flex-col gap-3">
        <p v-if="!snapshots.length" class="text-sm text-muted-foreground">
          {{ t('rankings.view.noSnapshots') }}
        </p>
        <template v-else>
          <NativeSelect
            v-model="selectedSnapshot"
            :aria-label="t('rankings.view.snapshot')"
            class="max-w-md"
          >
            <NativeSelectOption value="">{{
              t('rankings.view.selectSnapshot')
            }}</NativeSelectOption>
            <NativeSelectOption v-for="s in snapshots" :key="s.id" :value="s.id">
              {{ s.title }} – {{ formatDateTime(s.created)
              }}{{
                s.id === category.published_snapshot
                  ? ` · ${t('rankings.view.officialPublic')}`
                  : ''
              }}
            </NativeSelectOption>
          </NativeSelect>
          <template v-if="shownSnapshot">
            <div class="flex flex-wrap gap-1">
              <ExportButtons
                :title="`${category.name} ${shownSnapshot.title}`"
                :tables="snapshotExport"
              />
              <Button
                v-if="shownSnapshot.kind !== 'standings'"
                as-child
                variant="outline"
                size="sm"
              >
                <RouterLink
                  :to="{
                    name: 'category-ranking-report',
                    params: { id: category.id },
                    query: { snapshot: shownSnapshot.id },
                  }"
                  ><PrinterIcon /> PDF</RouterLink
                >
              </Button>
            </div>
            <p class="font-mono text-xs text-muted-foreground" data-testid="snapshot-fingerprint">
              {{
                t('rankings.view.fingerprints', {
                  result: shownSnapshot.fingerprint,
                  config: shownSnapshot.config_fingerprint,
                })
              }}
            </p>
            <template v-if="shownStandings">
              <template v-if="shownStandings.placing">
                <PlacingTable :placing="shownStandings.placing" />
                <h2 class="mt-2 text-lg font-semibold">{{ t('headToHead.placing.before') }}</h2>
              </template>
              <StandingsTable :standings="shownStandings" />
            </template>
            <RankingTable
              v-else
              :ranking="shownSnapshot.result"
              :config="shownSnapshot.config as RankingConfig"
              :seconds-only="!!event?.time_seconds_only"
            />
          </template>
        </template>
      </TabsContent>
    </Tabs>

    <GameDialog
      v-if="!isTemplate"
      v-model:open="dialogOpen"
      :team="dialogTeam"
      :round="dialogRound"
      :games="games"
      :ruleset="dialogRuleset"
      @saved="loadGames"
    />
  </template>
</template>
