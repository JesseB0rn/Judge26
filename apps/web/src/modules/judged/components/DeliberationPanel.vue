<script setup lang="ts">
import FoldCell from '@/shared/components/FoldCell.vue'
import { t } from '@/i18n'
import { computed, ref } from 'vue'
import { ChevronRightIcon, Trash2Icon, TriangleAlertIcon } from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import {
  addCorrection,
  deleteCorrection,
  type DeliberationPayload,
  type DeliberationTeam,
} from '../api'
import { certificate, criteria, formatPoints, type Certificate } from '../lib'

/**
 * The deliberation of a judged category (M13-11, M13-12, M13-14): every team with its visits'
 * points side by side, the average, the corrections and the total of the live ranking; a team
 * opens to its grades per criterion and the judges' comments, where head judges enter
 * corrections with a reason.
 */
const props = defineProps<{
  data: DeliberationPayload
  editable: boolean
}>()
const emit = defineEmits<{ changed: [] }>()

const entries = computed(() => new Map((props.data.ranking?.entries ?? []).map((e) => [e.team, e])))
const rankedCount = computed(
  () => (props.data.ranking?.entries ?? []).filter((e) => e.rank !== null).length,
)
const rows = computed(() =>
  [...props.data.teams].sort((a, b) => {
    const ra = entries.value.get(a.id)?.rank ?? Number.MAX_SAFE_INTEGER
    const rb = entries.value.get(b.id)?.rank ?? Number.MAX_SAFE_INTEGER
    return ra - rb || a.name.localeCompare(b.name)
  }),
)
const maxVisits = computed(() => Math.max(0, ...props.data.teams.map((x) => x.visits.length)))
const progress = computed(() => ({
  scored: props.data.teams.reduce((s, x) => s + x.scored, 0),
  planned: props.data.teams.reduce((s, x) => s + x.planned, 0),
}))

/** The round corrections go to: the first round without visits (the template's "D"). */
const correctionRound = computed(
  () => props.data.rounds.find((r) => r.deliberation) ?? props.data.rounds.find((r) => !r.visits),
)

const certificateOf = (team: DeliberationTeam): Certificate | null => {
  const rank = entries.value.get(team.id)?.rank
  return rank && rankedCount.value
    ? certificate(rank, rankedCount.value, props.data.category.certificates)
    : null
}
const CERTIFICATE_CLASS: Record<Certificate, string> = {
  gold: 'border-amber-400 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100',
  silver: 'border-slate-400 bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100',
  bronze: 'border-orange-400 bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-100',
}

const open = ref<string | null>(null)
const toggle = (id: string) => (open.value = open.value === id ? null : id)

const gradeRows = (team: DeliberationTeam) => {
  const ruleset = team.visits.find((v) => v.sheet?.ruleset)?.sheet?.ruleset
  return criteria(ruleset ? props.data.rulesets[ruleset] : null)
}

/** The number input yields a number, or '' when empty. */
const points = ref<string | number>('')
const reason = ref('')
const add = useSubmit(
  async (team: DeliberationTeam) => {
    await addCorrection({
      category: props.data.category.id,
      round: correctionRound.value!.id,
      team: team.id,
      points: Number(points.value),
      reason: reason.value.trim(),
    })
    points.value = ''
    reason.value = ''
    emit('changed')
  },
  { success: () => t('judged.corrections.added') },
)
const remove = useSubmit(
  async (id: string) => {
    await deleteCorrection(id)
    emit('changed')
  },
  { success: () => t('judged.corrections.removed') },
)
const canAdd = computed(
  () =>
    !!correctionRound.value &&
    String(points.value).trim() !== '' &&
    Number.isFinite(Number(points.value)) &&
    reason.value.trim().length >= 3,
)
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="deliberation">
    <p class="text-sm text-muted-foreground" data-testid="deliberation-progress">
      {{ t('judged.deliberation.progress', progress) }}
      · {{ t('judged.deliberation.certificates') }}
    </p>
    <Alert v-if="editable && !correctionRound">
      <AlertDescription>{{ t('judged.corrections.noRound') }}</AlertDescription>
    </Alert>
    <Alert v-if="!data.teams.length">
      <AlertDescription>{{ t('judged.deliberation.noTeams') }}</AlertDescription>
    </Alert>

    <Table v-else>
      <TableHeader>
        <TableRow>
          <TableHead class="w-8" />
          <TableHead class="w-12 text-right">{{ t('judged.deliberation.rank') }}</TableHead>
          <TableHead>{{ t('judged.deliberation.team') }}</TableHead>
          <TableHead v-for="n in maxVisits" :key="n" class="text-right">{{
            t('judged.words.visit', { n })
          }}</TableHead>
          <TableHead class="text-right">{{ t('judged.deliberation.average') }}</TableHead>
          <TableHead class="text-right">{{ t('judged.deliberation.corrections') }}</TableHead>
          <TableHead class="text-right">{{ t('judged.deliberation.total') }}</TableHead>
          <TableHead>{{ t('judged.deliberation.certificate') }}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <template v-for="team in rows" :key="team.id">
          <TableRow
            class="cursor-pointer"
            :data-team="team.id"
            data-testid="deliberation-row"
            @click="toggle(team.id)"
          >
            <TableCell>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-expanded="open === team.id"
                :aria-label="t('judged.deliberation.details', { team: team.name })"
                @click.stop="toggle(team.id)"
              >
                <ChevronRightIcon class="j-chevron" :class="open === team.id && 'rotate-90'" />
              </Button>
            </TableCell>
            <TableCell class="text-right tabular-nums">{{
              entries.get(team.id)?.rank ?? '–'
            }}</TableCell>
            <TableCell>
              <span class="font-medium">{{ team.name }}</span>
              <span
                v-if="team.provisional"
                class="ml-2 rounded-full border px-2 py-0.5 text-xs text-muted-foreground"
                data-testid="provisional"
                >{{ t('judged.deliberation.provisional', { n: team.planned - team.scored }) }}</span
              >
              <span
                v-if="team.organization || team.country"
                class="block text-xs text-muted-foreground"
                >{{ [team.organization, team.country].filter(Boolean).join(' · ') }}</span
              >
            </TableCell>
            <TableCell
              v-for="n in maxVisits"
              :key="n"
              class="text-right tabular-nums"
              :title="team.visits[n - 1]?.group.name"
            >
              <template v-if="team.visits[n - 1]">
                <TriangleAlertIcon
                  v-if="team.visits[n - 1]!.conflict.length"
                  class="mr-1 inline size-3.5 text-destructive"
                  :aria-label="
                    t('judged.visits.conflict', { judges: team.visits[n - 1]!.conflict.join(', ') })
                  "
                />{{
                  team.visits[n - 1]!.status === 'completed'
                    ? formatPoints(team.visits[n - 1]!.points)
                    : team.visits[n - 1]!.status === 'scheduled'
                      ? '…'
                      : t(`judged.visits.status.${team.visits[n - 1]!.status}`)
                }}
              </template>
            </TableCell>
            <TableCell class="text-right tabular-nums">{{ formatPoints(team.average) }}</TableCell>
            <TableCell class="text-right tabular-nums">{{
              team.correction_total ? formatPoints(team.correction_total) : ''
            }}</TableCell>
            <TableCell class="text-right font-semibold tabular-nums" data-testid="total">{{
              formatPoints(entries.get(team.id)?.values[0])
            }}</TableCell>
            <TableCell>
              <span
                v-if="certificateOf(team)"
                class="rounded-full border px-2 py-0.5 text-xs font-medium"
                :class="CERTIFICATE_CLASS[certificateOf(team)!]"
                data-testid="certificate"
                >{{ t(`judged.certificate.${certificateOf(team)!}`) }}</span
              >
            </TableCell>
          </TableRow>

          <Transition name="j-row">
            <TableRow
              v-if="open === team.id"
              class="j-fold-row"
              :data-testid="`details-${team.id}`"
            >
              <FoldCell :colspan="maxVisits + 7" class="bg-muted/30">
                <div class="flex flex-col gap-4">
                  <!-- M13-11: the grades of every visit side by side. -->
                  <div class="overflow-x-auto">
                    <table class="w-full text-sm" data-testid="grades">
                      <thead>
                        <tr class="text-left text-muted-foreground">
                          <th class="py-1 pr-4 font-medium">
                            {{ t('judged.deliberation.criterion') }}
                          </th>
                          <th
                            v-for="visit in team.visits"
                            :key="visit.game"
                            class="py-1 pr-4 text-right font-medium"
                          >
                            {{ visit.group.name }}
                            <span class="block text-xs font-normal">{{
                              t('judged.words.session', { n: visit.session })
                            }}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="row in gradeRows(team)" :key="row.id" class="border-t">
                          <td class="py-1 pr-4">
                            {{ row.label }}
                            <span v-if="row.section" class="block text-xs text-muted-foreground">{{
                              row.section
                            }}</span>
                          </td>
                          <td
                            v-for="visit in team.visits"
                            :key="visit.game"
                            class="py-1 pr-4 text-right tabular-nums"
                          >
                            <template v-if="visit.sheet && visit.sheet.values[row.id] !== undefined"
                              >{{ visit.sheet.values[row.id]
                              }}<span v-if="row.scale" class="text-muted-foreground"
                                >/{{ row.scale }}</span
                              ></template
                            >
                          </td>
                        </tr>
                        <tr class="border-t align-top">
                          <td class="py-1 pr-4 font-medium">{{ t('judged.comment.label') }}</td>
                          <td
                            v-for="visit in team.visits"
                            :key="visit.game"
                            class="max-w-64 py-1 pr-4 text-left whitespace-pre-line"
                            data-testid="visit-comment"
                          >
                            {{ visit.sheet?.comment }}
                            <span
                              v-if="visit.sheet?.judge"
                              class="block text-xs text-muted-foreground"
                              >— {{ visit.sheet.judge }}</span
                            >
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <!-- M13-12: corrections with their reason. -->
                  <section class="flex flex-col gap-2">
                    <h3 class="font-semibold">{{ t('judged.corrections.title') }}</h3>
                    <ul v-if="team.corrections.length" class="flex flex-col gap-1">
                      <li
                        v-for="c in team.corrections"
                        :key="c.id"
                        class="flex items-start gap-2 text-sm"
                        data-testid="correction"
                      >
                        <span class="w-16 text-right font-semibold tabular-nums">{{
                          c.points > 0 ? `+${formatPoints(c.points)}` : formatPoints(c.points)
                        }}</span>
                        <span class="flex-1">
                          {{ c.reason }}
                          <span class="block text-xs text-muted-foreground">{{
                            c.created_by
                          }}</span>
                        </span>
                        <Button
                          v-if="editable"
                          variant="ghost"
                          size="icon-sm"
                          :aria-label="t('judged.corrections.remove')"
                          :disabled="remove.pending.value"
                          @click="remove.run(c.id)"
                        >
                          <Trash2Icon />
                        </Button>
                      </li>
                    </ul>
                    <p v-else class="text-sm text-muted-foreground">
                      {{ t('judged.corrections.none') }}
                    </p>
                    <form
                      v-if="editable && correctionRound"
                      class="flex flex-col gap-2 sm:flex-row sm:items-start"
                      data-testid="correction-form"
                      @submit.prevent="canAdd && add.run(team)"
                    >
                      <Input
                        v-model="points"
                        type="number"
                        step="any"
                        inputmode="decimal"
                        class="sm:w-28"
                        :aria-label="t('judged.corrections.points')"
                        :placeholder="t('judged.corrections.points')"
                      />
                      <Textarea
                        v-model="reason"
                        rows="1"
                        class="flex-1"
                        maxlength="1000"
                        :aria-label="t('judged.corrections.reason')"
                        :placeholder="t('judged.corrections.reason')"
                      />
                      <Button type="submit" :disabled="!canAdd || add.pending.value">{{
                        t('judged.corrections.add')
                      }}</Button>
                    </form>
                    <p v-if="editable" class="text-xs text-muted-foreground">
                      {{ t('judged.corrections.hint') }}
                    </p>
                    <ErrorAlert :error="add.error.value ?? remove.error.value" :shown="[]" />
                  </section>
                </div>
              </FoldCell>
            </TableRow>
          </Transition>
        </template>
      </TableBody>
    </Table>
  </div>
</template>
