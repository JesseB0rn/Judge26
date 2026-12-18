<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { DicesIcon, MinusIcon, PlusIcon } from '@lucide/vue'
import type {
  DecisiveCase,
  HeadToHeadConfig,
  MatchInput,
  MatchResult,
  Side,
} from '@judge26/match-engine'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  SIDES,
  drawLayout,
  drawLength,
  formatScore,
  formatValue,
  layoutCell,
  layoutCode,
  parseLayout,
  withBall,
} from '../headToHead'
import { ballLabel, caseLabel } from '../headToHeadLabels'
import MatchTimer from './MatchTimer.vue'

/**
 * One match of a head-to-head game (M12-09, M12-10): the draw (ball layout and length), the
 * timer, the balls on each half or the decisive case that ended it, and its result.
 */
const props = defineProps<{
  index: number
  config: HeadToHeadConfig
  cases: readonly DecisiveCase[]
  teams: { a: string; b: string }
  match: MatchInput | null | undefined
  result: MatchResult | undefined
  disabled?: boolean
  missing?: boolean
  /** The game was forfeited: no match is played. */
  forfeited?: boolean
  /** Heading instead of "Match n", e.g. for an additional match (M12-18). */
  title?: string
  /** Where the sheet scrolls to: "match-<n>" or "extra-<n>". */
  node?: string
}>()
const emit = defineEmits<{ update: [match: MatchInput | null] }>()

const matchCases = computed(() => props.cases.filter((c) => c.levels.includes('match')))
const end = computed(() => props.match?.end ?? null)
const endCase = computed(() => props.cases.find((c) => c.id === end.value?.case))
/** A losing case ends the match without counting balls. */
const lost = computed(() => endCase.value?.outcome === 'loss')
const layout = computed(() => parseLayout(props.match?.draw?.layout))
const cellLabel = (cell: 'orange' | 'purple' | 'empty') =>
  cell === 'empty' ? undefined : t(`headToHead.helper.${cell}`)

function update(patch: Partial<MatchInput>) {
  const next: MatchInput = { ...props.match, ...patch }
  for (const key of Object.keys(next) as (keyof MatchInput)[]) {
    if (next[key] === undefined) delete next[key]
  }
  emit('update', Object.keys(next).length ? next : null)
}

function draw() {
  update({
    draw: { layout: layoutCode(drawLayout()), lengthMs: drawLength(props.config) },
  })
}

function count(side: Side, ball: string) {
  const value = props.match?.balls?.[side]?.[ball]
  return typeof value === 'number' ? value : null
}
function step(side: Side, ball: string, delta: number, max: number) {
  const current = count(side, ball)
  const next = current === null ? (delta > 0 ? delta : 0) : current + delta
  emit('update', withBall(props.match, side, ball, Math.min(max, Math.max(0, next))))
}

/** M15-12: balls nobody counted yet; one tap says there are none. */
const uncounted = computed(() =>
  SIDES.flatMap((side) => props.config.balls.map((ball) => ({ side, ball: ball.id }))).filter(
    ({ side, ball }) => count(side, ball) === null,
  ),
)
function setRestToZero() {
  let next = props.match
  for (const { side, ball } of uncounted.value) next = withBall(next, side, ball, 0)
  if (next) emit('update', next)
}

function setCase(id: string) {
  if (!id) return update({ end: undefined })
  const c = props.cases.find((x) => x.id === id)
  update({
    end: {
      case: id,
      ...(end.value?.team && c?.outcome === 'loss' ? { team: end.value.team } : {}),
    },
  })
}
function setTeam(team: Side) {
  if (end.value) update({ end: { ...end.value, team } })
}

const sideName = (side: Side) => props.teams[side]
const winnerText = computed(() => {
  const r = props.result
  if (!r?.complete) return t('headToHead.sheet.notPlayed')
  return r.winner
    ? t('headToHead.sheet.wins', { team: sideName(r.winner) })
    : t('headToHead.sheet.tie')
})
</script>

<template>
  <section
    class="flex flex-col gap-3 rounded-lg border-2 p-3"
    :class="missing ? 'border-destructive' : 'border-border'"
    :data-node="node ?? `match-${index + 1}`"
    data-testid="match-panel"
  >
    <header class="flex flex-wrap items-center gap-2">
      <h2 class="text-lg font-semibold">
        {{ title ?? t('headToHead.sheet.match', { n: index + 1 }) }}
      </h2>
      <span class="ml-auto text-sm font-medium" data-testid="match-result"
        >{{ formatScore(result?.score.a) }} : {{ formatScore(result?.score.b) }} ·
        {{ winnerText }}</span
      >
    </header>

    <p v-if="forfeited" class="text-sm text-muted-foreground">
      {{ t('headToHead.sheet.forfeitedMatch') }}
    </p>
    <template v-else>
      <!-- M12-10: the draw before the match. -->
      <div class="flex flex-wrap items-start gap-3">
        <div v-if="layout" class="flex flex-col gap-1" data-testid="layout">
          <span class="text-xs font-semibold text-muted-foreground uppercase">{{
            t('headToHead.helper.layout')
          }}</span>
          <div class="grid grid-cols-[auto_repeat(4,2rem)] items-center gap-1 text-xs">
            <template v-for="row in ['A', 'B'] as const" :key="row">
              <span class="pr-1 text-muted-foreground">{{ row }}</span>
              <span
                v-for="column in 4"
                :key="column"
                class="flex size-8 items-center justify-center rounded-full border"
                :class="{
                  'border-orange-500 bg-orange-400':
                    layoutCell(layout, column - 1, row) === 'orange',
                  'border-purple-700 bg-purple-500':
                    layoutCell(layout, column - 1, row) === 'purple',
                }"
                :aria-label="cellLabel(layoutCell(layout, column - 1, row))"
              />
            </template>
          </div>
          <span class="max-w-64 text-xs text-muted-foreground">{{
            t('headToHead.helper.layoutHint')
          }}</span>
        </div>
        <Button v-if="!disabled" variant="outline" size="touch" data-testid="draw" @click="draw">
          <DicesIcon />
          {{ match?.draw ? t('headToHead.helper.redraw') : t('headToHead.helper.draw') }}
        </Button>
      </div>
      <MatchTimer v-if="!disabled" :length-ms="match?.draw?.lengthMs ?? 0" />

      <!-- How the match ended. -->
      <div class="flex flex-wrap items-end gap-3">
        <label class="flex min-w-60 flex-1 flex-col gap-1 text-sm font-medium">
          {{ t('headToHead.sheet.end') }}
          <NativeSelect
            :model-value="end?.case ?? ''"
            :disabled="disabled"
            data-testid="end-case"
            @update:model-value="setCase(String($event ?? ''))"
          >
            <NativeSelectOption value="">{{
              t('headToHead.sheet.timerExpired')
            }}</NativeSelectOption>
            <NativeSelectOption v-for="c in matchCases" :key="c.id" :value="c.id"
              >{{ c.row }}. {{ caseLabel(c) }}</NativeSelectOption
            >
          </NativeSelect>
        </label>
        <div v-if="endCase" class="flex flex-col gap-1 text-sm font-medium">
          {{ lost ? t('headToHead.sheet.loser') : t('headToHead.sheet.causedBy') }}
          <div class="flex gap-1" role="group">
            <Button
              v-for="side in SIDES"
              :key="side"
              size="touch"
              :variant="end?.team === side ? 'default' : 'outline'"
              :disabled="disabled"
              :aria-pressed="end?.team === side"
              @click="setTeam(side)"
              >{{ sideName(side) }}</Button
            >
          </div>
        </div>
      </div>
      <p v-if="endCase" class="text-sm text-muted-foreground">
        {{
          lost
            ? t('headToHead.sheet.lossHint', { rule: endCase.rule })
            : t('headToHead.sheet.scoredHint', { rule: endCase.rule })
        }}
        <template v-if="endCase.violation"> {{ t('headToHead.sheet.violationHint') }}</template>
      </p>

      <!-- Balls on each half (lower ball score wins). -->
      <div v-if="!lost" class="grid gap-3 sm:grid-cols-2">
        <div
          v-for="side in SIDES"
          :key="side"
          class="flex flex-col gap-2 rounded-md bg-muted/40 p-2"
          :data-testid="`balls-${side}`"
        >
          <div class="flex items-baseline justify-between gap-2">
            <span class="font-medium break-words">{{
              t('headToHead.sheet.ballsOn', { team: sideName(side) })
            }}</span>
            <span class="display-number text-2xl font-bold">{{
              formatScore(result?.score[side])
            }}</span>
          </div>
          <div
            v-for="ball in config.balls"
            :key="ball.id"
            class="flex items-center justify-between gap-2"
          >
            <span class="text-sm"
              >{{ ballLabel(ball) }}
              <span class="text-muted-foreground">({{ formatValue(ball.value) }})</span></span
            >
            <span class="flex items-center gap-1">
              <Button
                size="icon-touch"
                variant="outline"
                :disabled="disabled || count(side, ball.id) === 0"
                :aria-label="
                  t('headToHead.sheet.less', { ball: ballLabel(ball), team: sideName(side) })
                "
                @click="step(side, ball.id, -1, ball.count)"
                ><MinusIcon
              /></Button>
              <span
                class="display-number w-10 text-center text-2xl font-bold"
                :data-testid="`count-${side}-${ball.id}`"
                >{{ count(side, ball.id) ?? '–' }}</span
              >
              <Button
                size="icon-touch"
                variant="outline"
                :disabled="disabled || (count(side, ball.id) ?? 0) >= ball.count"
                :aria-label="
                  t('headToHead.sheet.more', { ball: ballLabel(ball), team: sideName(side) })
                "
                @click="step(side, ball.id, 1, ball.count)"
                ><PlusIcon
              /></Button>
            </span>
          </div>
        </div>
      </div>
      <Button
        v-if="!lost && !disabled && uncounted.length"
        variant="outline"
        size="touch"
        class="self-start"
        data-testid="rest-zero"
        @click="setRestToZero"
        >{{ t('headToHead.sheet.restZero') }}</Button
      >
      <p v-if="result?.violation" class="text-sm font-medium text-destructive">
        {{ t('headToHead.sheet.violationOf', { team: sideName(result.violation) }) }}
      </p>
    </template>
  </section>
</template>
