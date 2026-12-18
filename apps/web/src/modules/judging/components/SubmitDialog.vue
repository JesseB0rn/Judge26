<script setup lang="ts">
import { t, translatedLabels } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { SendIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatTime } from '../lib'
import type { Outcome, TeamSignOff } from '../types'
import SlideToConfirm from './SlideToConfirm.vue'

/**
 * Final check before submission: the judge reads the result back to the team, and the team
 * confirms it by sliding (M10-06). If the event allows it, the judge can instead record that the
 * team refused, with a reason. Absent teams cannot sign.
 */
const props = defineProps<{
  team: string
  context: string
  outcome: Outcome
  total: number | null
  timeMs: number
  /** Decimals of the event's run times (M10-19). */
  decimals?: number
  /** Run times as seconds only instead of minutes:seconds. */
  secondsOnly?: boolean
  /** The time that counts instead of the measured one (zero points, M10-18), or null. */
  countedMs?: number | null
  busy?: boolean
  /** The event allows teams to refuse (M10-06). */
  allowRefusal?: boolean
  /** M12-12: head to head, the opponent signs too; `score` is the game points ("3 : 0"). */
  opponent?: string
  score?: string
  /** M13: nobody signs a judged visit (teams do not see their grades). */
  noSignOff?: boolean
  /** M15-17: the ranking uses times, so a missing one is worth a warning. */
  ranksTime?: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [signOff: TeamSignOff | undefined] }>()

const confirmed = ref(false)
const refusing = ref(false)
const reason = ref('')
const opponentConfirmed = ref(false)
const opponentRefusing = ref(false)
const opponentReason = ref('')
// Every opening asks the team again.
watch(open, (isOpen) => {
  if (!isOpen) return
  confirmed.value = false
  refusing.value = false
  reason.value = ''
  opponentConfirmed.value = false
  opponentRefusing.value = false
  opponentReason.value = ''
})

const needsTeam = computed(() => props.outcome !== 'absent' && !props.noSignOff)
const teamSignOff = computed<TeamSignOff | null>(() => {
  if (refusing.value) {
    const why = reason.value.trim()
    return why ? { team_confirmation: 'refused', refusal_reason: why } : null
  }
  return confirmed.value ? { team_confirmation: 'confirmed' } : null
})
const opponentSignOff = computed(() => {
  if (opponentRefusing.value) {
    const why = opponentReason.value.trim()
    return why ? { opponent_confirmation: 'refused' as const, opponent_refusal_reason: why } : null
  }
  return opponentConfirmed.value ? { opponent_confirmation: 'confirmed' as const } : null
})
const signOff = computed<TeamSignOff | undefined | null>(() => {
  if (!needsTeam.value) return undefined
  if (!teamSignOff.value) return null
  if (!props.opponent) return teamSignOff.value
  return opponentSignOff.value ? { ...teamSignOff.value, ...opponentSignOff.value } : null
})

const timeMissing = computed(
  () =>
    !!props.ranksTime &&
    props.outcome === 'completed' &&
    props.timeMs <= 0 &&
    (props.countedMs === null || props.countedMs === undefined),
)
/** M15-22: a judged visit is graded, it has no run. */
const outcomeLabel = computed(() =>
  props.noSignOff && props.outcome !== 'disqualified'
    ? t(`judging.submit.judgedOutcome.${props.outcome}`)
    : OUTCOME_LABELS[props.outcome],
)

function submit() {
  if (signOff.value === null) return
  emit('confirm', signOff.value)
}

const OUTCOME_LABELS = translatedLabels<Outcome>(['completed', 'disqualified', 'absent'], (o) =>
  t(`judging.submit.outcome.${o}`),
)
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <!-- pr-8: a long title wraps before the close button instead of under it. -->
        <DialogTitle class="pr-8 leading-snug">{{
          t(noSignOff ? 'judging.submit.judgedTitle' : 'judging.submit.title', {
            team: opponent ? t('headToHead.vs', { a: team, b: opponent }) : team,
          })
        }}</DialogTitle>
        <DialogDescription>{{
          t(noSignOff ? 'judging.submit.judgedDescription' : 'judging.submit.description')
        }}</DialogDescription>
      </DialogHeader>
      <dl
        class="grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2"
        data-testid="submit-summary"
      >
        <dt class="text-sm text-muted-foreground">{{ t('judging.submit.game') }}</dt>
        <dd class="text-sm">{{ context }}</dd>
        <dt class="text-sm text-muted-foreground">{{ t('judging.outcome.label') }}</dt>
        <dd class="font-medium">{{ outcomeLabel }}</dd>
        <template v-if="opponent">
          <dt class="text-sm text-muted-foreground">{{ t('headToHead.sheet.points') }}</dt>
          <dd class="display-number text-4xl font-bold" data-testid="submit-score">
            {{ score ?? '–' }}
          </dd>
        </template>
        <template v-else-if="outcome === 'completed'">
          <!-- M13: a judged visit has no time. -->
          <dt v-if="!noSignOff" class="text-sm text-muted-foreground">{{ t('judging.time') }}</dt>
          <dd v-if="!noSignOff" class="numeral text-lg">
            <template v-if="countedMs !== null && countedMs !== undefined">
              {{ formatTime(countedMs, decimals ?? 2, secondsOnly) }}
              <span class="block text-xs font-normal text-muted-foreground">{{
                t('judging.submit.countedTime', {
                  measured:
                    timeMs > 0
                      ? formatTime(timeMs, decimals ?? 2, secondsOnly)
                      : t('judging.submit.noTime'),
                })
              }}</span>
            </template>
            <template v-else>{{
              timeMs > 0
                ? formatTime(timeMs, decimals ?? 2, secondsOnly)
                : t('judging.submit.noTime')
            }}</template>
          </dd>
          <dt class="text-sm text-muted-foreground">{{ t('scheduling.export.points') }}</dt>
          <dd class="display-number text-4xl font-bold">{{ total ?? '–' }}</dd>
        </template>
      </dl>
      <p
        v-if="timeMissing"
        role="alert"
        class="rounded-md border border-warning-edge bg-warning-surface p-3 text-sm text-warning-ink"
        data-testid="time-missing"
      >
        {{ t('judging.submit.timeMissing') }}
      </p>
      <section v-if="needsTeam" class="flex flex-col gap-2" data-testid="team-sign-off">
        <template v-if="!refusing">
          <SlideToConfirm v-model="confirmed" :label="t('judging.confirm.slide', { team })" />
          <button
            v-if="allowRefusal && !confirmed"
            type="button"
            class="self-start text-sm text-muted-foreground underline underline-offset-2"
            data-testid="team-refuses"
            @click="refusing = true"
          >
            {{ t('judging.confirm.refuses') }}
          </button>
        </template>
        <template v-else>
          <label for="refusal-reason" class="text-sm font-medium">{{
            t('judging.confirm.refusalReason')
          }}</label>
          <Textarea id="refusal-reason" v-model="reason" rows="2" maxlength="1000" />
          <button
            type="button"
            class="self-start text-sm text-muted-foreground underline underline-offset-2"
            @click="refusing = false"
          >
            {{ t('judging.confirm.backToSlide') }}
          </button>
        </template>
      </section>
      <!-- M12-12: the opponent signs the same sheet (rule 7.8). -->
      <section v-if="opponent" class="flex flex-col gap-2" data-testid="opponent-sign-off">
        <template v-if="!opponentRefusing">
          <SlideToConfirm
            v-model="opponentConfirmed"
            :label="t('judging.confirm.slide', { team: opponent })"
          />
          <button
            v-if="allowRefusal && !opponentConfirmed"
            type="button"
            class="self-start text-sm text-muted-foreground underline underline-offset-2"
            data-testid="opponent-refuses"
            @click="opponentRefusing = true"
          >
            {{ t('judging.confirm.refuses') }}
          </button>
        </template>
        <template v-else>
          <label for="opponent-refusal-reason" class="text-sm font-medium">{{
            t('judging.confirm.refusalReason')
          }}</label>
          <Textarea
            id="opponent-refusal-reason"
            v-model="opponentReason"
            rows="2"
            maxlength="1000"
          />
          <button
            type="button"
            class="self-start text-sm text-muted-foreground underline underline-offset-2"
            @click="opponentRefusing = false"
          >
            {{ t('judging.confirm.backToSlide') }}
          </button>
        </template>
      </section>
      <DialogFooter class="gap-2">
        <Button variant="outline" size="touch" @click="open = false">{{
          t('judging.submit.back')
        }}</Button>
        <Button size="touch" :disabled="busy || signOff === null" @click="submit">
          <SendIcon /> {{ t('judging.submit.submit') }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
