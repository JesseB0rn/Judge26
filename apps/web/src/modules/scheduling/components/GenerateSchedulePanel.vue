<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref } from 'vue'
import { PlusIcon, ShuffleIcon, TriangleAlertIcon, WandSparklesIcon } from '@lucide/vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { CategoryRecord, RoundRecord } from '@/shared/types/records'
import { createTable } from '@/modules/board/api'
import { generateSchedule, type GenerationOutcome, type ScheduleIssue } from '../api'
import { groupIssues, groupUnplaced, issueMessage, needsTable } from '../lib'

const props = defineProps<{
  eventId: string
  issues: ScheduleIssue[]
  /** Game id → readable label, for messages. */
  labels: Record<string, string>
  editable: boolean
  categories: CategoryRecord[]
  /** Head-to-head and judged rounds without games: their games are created per round. */
  openRounds: { round: RoundRecord; label: string }[]
}>()
const emit = defineEmits<{
  changed: []
  locate: [issue: ScheduleIssue]
  generate: [round: RoundRecord]
}>()

const outcome = ref<GenerationOutcome>()
const groups = computed(() => groupIssues(props.issues))
const gameLabel = (issue: ScheduleIssue) => props.labels[issue.gameId] ?? issue.gameId
const issueLabel = (issue: ScheduleIssue) => `${gameLabel(issue)}: ${issueMessage(issue)}`

let lastDryRun = true
const run = useSubmit(async (dryRun: boolean) => {
  lastDryRun = dryRun
  outcome.value = await generateSchedule(props.eventId, dryRun)
  if (outcome.value.status === 'complete' && !dryRun) emit('changed')
  return outcome.value
})

/** Categories (by code) that only need a table; it is added here and the generation repeated. */
const categoryByCode = computed(() => new Map(props.categories.map((c) => [c.code, c])))
const canAddTable = (code: string) =>
  outcome.value?.status === 'infeasible' &&
  categoryByCode.value.has(code) &&
  needsTable({ unplaced: outcome.value.unplaced.filter((x) => x.category === code) })
const addingTable = useSubmit(async (code: string) => {
  await createTable(props.eventId, categoryByCode.value.get(code)!.id)
  emit('changed')
  await run.run(lastDryRun)
})

const summary = computed(() => {
  const o = outcome.value
  if (!o) return null
  if (o.status === 'complete') {
    const created = o.created_games ?? 0
    const count = o.placements.length
    if (!created && !count) return t('scheduling.generate.nothingToDo')
    const createdSummary = created
      ? ' ' +
        (o.dry_run
          ? t('scheduling.generate.wouldCreate', created)
          : t('scheduling.generate.created', created))
      : ''
    return o.dry_run
      ? t('scheduling.generate.preview', { count }) +
          createdSummary +
          ' ' +
          t('scheduling.generate.nothingSaved')
      : t('scheduling.generate.saved', { count }) + createdSummary
  }
  return o.status === 'infeasible' ? t('scheduling.generate.infeasible') : o.message
})
</script>

<template>
  <Card>
    <CardHeader
      ><CardTitle>{{ t('scheduling.generate.title') }}</CardTitle></CardHeader
    >
    <CardContent class="flex flex-col gap-4">
      <ErrorAlert :error="run.error.value ?? addingTable.error.value" :shown="[]" />

      <section class="flex flex-col gap-2" data-testid="schedule-issues">
        <p v-if="!issues.length" class="text-sm text-muted-foreground">
          {{ t('scheduling.generate.noConflicts') }}
        </p>
        <!--
          D4-04 (ANI-33): one warning for the list, one line per cause with the games it
          affects, in the warning tone rather than a wall of red.
        -->
        <Alert v-else class="border-warning-edge bg-warning-surface text-warning-ink">
          <TriangleAlertIcon />
          <AlertTitle>{{ t('scheduling.generate.conflicts', issues.length) }}</AlertTitle>
          <AlertDescription class="text-warning-ink">
            <ul class="flex flex-col gap-2">
              <li v-for="group in groups" :key="group.message" data-testid="issue-group">
                <span class="font-medium">{{ group.message }}</span>
                <!-- E3-04 (ANI-79): from the list to the card on the board. -->
                <button
                  type="button"
                  class="ml-2 text-sm font-medium underline underline-offset-2 hover:no-underline"
                  data-testid="issue-locate"
                  @click="emit('locate', group.issues[0]!)"
                >
                  {{ t('scheduling.generate.showOnBoard') }}
                </button>
                <span class="block opacity-90">{{
                  t('scheduling.generate.affects', {
                    games: group.issues.map(gameLabel).join(', '),
                    count: group.issues.length,
                  })
                }}</span>
              </li>
            </ul>
          </AlertDescription>
        </Alert>
      </section>

      <section v-if="editable" class="flex flex-col gap-3">
        <div v-if="openRounds.length" class="flex flex-col gap-2" data-testid="open-rounds">
          <p class="text-sm">{{ t('scheduling.generate.openRounds') }}</p>
          <div class="flex flex-wrap gap-2">
            <Button
              v-for="open in openRounds"
              :key="open.round.id"
              size="sm"
              @click="emit('generate', open.round)"
              ><ShuffleIcon />{{
                t('scheduling.generate.openRound', { round: open.label })
              }}</Button
            >
          </div>
        </div>
        <p class="text-sm text-muted-foreground">
          {{ t('scheduling.generate.explanation') }}
        </p>
        <div class="flex gap-2">
          <Button variant="outline" :disabled="run.pending.value" @click="run.run(true)">
            {{ t('scheduling.generate.previewButton') }}
          </Button>
          <Button :disabled="run.pending.value" @click="run.run(false)">
            <WandSparklesIcon /> {{ t('scheduling.generate.generate') }}
          </Button>
        </div>

        <Alert v-if="summary" :variant="outcome?.status === 'complete' ? 'default' : 'destructive'">
          <AlertDescription data-testid="generation-summary">{{ summary }}</AlertDescription>
        </Alert>
      </section>

      <p v-else class="text-sm text-muted-foreground" data-testid="schedule-permission">
        {{ t('scheduling.generate.permission') }}
      </p>

      <section v-if="editable">
        <ul
          v-if="outcome && outcome.status === 'infeasible'"
          class="list-disc pl-5 text-sm"
          data-testid="unplaced"
        >
          <li
            v-for="group in groupUnplaced(outcome.unplaced, labels)"
            :key="group.category + group.reason"
          >
            <span v-if="group.category" class="font-medium">{{ group.category }}: </span>
            {{ group.reason }} ({{ group.teams.join(', ') }})
            <Button
              v-if="canAddTable(group.category)"
              variant="outline"
              size="sm"
              class="ml-1"
              :disabled="addingTable.pending.value"
              data-testid="fix-add-table"
              @click="addingTable.run(group.category)"
              ><PlusIcon />{{ t('scheduling.fix.tableFor', { category: group.category }) }}</Button
            >
          </li>
        </ul>
        <ul
          v-if="outcome && outcome.status === 'invalid'"
          class="list-disc pl-5 text-sm"
          data-testid="locked-issues"
        >
          <li v-for="(issue, i) in outcome.issues" :key="i">{{ issueLabel(issue) }}</li>
        </ul>
      </section>
    </CardContent>
  </Card>
</template>
