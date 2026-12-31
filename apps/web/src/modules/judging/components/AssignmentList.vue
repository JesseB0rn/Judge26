<script setup lang="ts">
import { t } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { CheckIcon, ChevronRightIcon, LockIcon, Undo2Icon } from '@lucide/vue'
import {
  buildTimeline,
  formatTime,
  gateLabel,
  gateOf,
  scoreState,
  type RobotCheckBlock,
} from '../lib'
import type { Assignment } from '../types'
import { decision, endDecision } from '../lastList'
import { leaveList } from '@/shared/motion'
import { zoom } from '@/shared/zoom'
import RobotCheckRow from './RobotCheckRow.vue'
import ScoreStateBadge from './ScoreStateBadge.vue'

/**
 * The judge's timeline: games in playing order, grouped by round, with each round's robot
 * check directly before its games (M5-15). Rows open the score sheet or the guided check.
 */
const props = defineProps<{
  rows: Assignment[]
  checks?: RobotCheckBlock[]
  /** Whether a robot check is done (see `isCheckDone`). */
  checkDone?: (block: RobotCheckBlock) => boolean
  showTable?: boolean
  /** Game id or `check:<block key>` of the next thing to do. */
  highlight?: string
  /** Current page, so the score sheet can link straight back to it (filters included). */
  from?: string
  /** Whether a game leaves this list once its decision was shown. */
  leaves?: (row: Assignment) => boolean
}>()
const entries = computed(() => buildTimeline(props.rows, props.checks ?? []))

/**
 * A head judge's decision lands on the game's row once the sheet has closed into it: a check, or
 * the arrow back to the judge. If the game is done here, the row then leaves: on to the results
 * (right) or back to the judge (left).
 */
const DECISION_MS = 900
const list = ref<HTMLElement>()
const stamped = computed(() => {
  const made = decision.value
  return made && !zoom.value ? props.rows.find((r) => r.id === made.id) && made : undefined
})
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => stamped.value,
  (made) => {
    clearTimeout(timer)
    if (!made) return
    timer = setTimeout(async () => {
      const row = props.rows.find((r) => r.id === made.id)
      const item = list.value?.querySelector<HTMLElement>(`li:has([data-game="${made.id}"])`)
      let undo: (() => void) | undefined
      if (row && item && props.leaves?.(row)) {
        // The last game of a round takes the round's heading with it.
        const group = item.parentElement?.children.length === 1 ? item.closest('section') : null
        undo = await leaveList(group ?? item, made.status === 'finalized' ? 1 : -1)
      }
      endDecision(made)
      await nextTick()
      undo?.()
    }, DECISION_MS)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  clearTimeout(timer)
  if (stamped.value) endDecision(stamped.value)
})
const stampOf = (row: Assignment) =>
  stamped.value?.id === row.id ? stamped.value.status : undefined
const STAMPS = {
  finalized: { row: 'bg-success-surface', tile: 'bg-success text-background', icon: CheckIcon },
  rejected: { row: 'bg-danger-surface', tile: 'bg-danger text-background', icon: Undo2Icon },
}

function result(row: Assignment) {
  // M12: a head-to-head game shows its game points once approved.
  if (row.opponent) {
    const points = row.result?.points
    return points && points.a !== null ? `${points.a} : ${points.b}` : ''
  }
  const sheet = row.sheet
  const status = sheet?.outcome ?? row.status
  if (status === 'absent') return t('scheduling.gameStatus.absent')
  if (status === 'disqualified') return t('judging.dq')
  if (sheet && sheet.status !== 'draft') return `${sheet.points}`
  if (!sheet && row.status === 'completed') return `${row.points}`
  return ''
}
function time(row: Assignment) {
  const ms = row.sheet && row.sheet.status !== 'draft' ? row.sheet.time_ms : row.time_ms
  return ms > 0 ? formatTime(ms, row.event.time_decimals ?? 0, !!row.event.time_seconds_only) : ''
}
</script>

<template>
  <div ref="list" class="flex flex-col gap-6" data-testid="assignment-list">
    <template v-for="entry in entries" :key="entry.key">
      <RobotCheckRow
        v-if="entry.kind === 'check'"
        :block="entry.block"
        :done="checkDone?.(entry.block) ?? false"
        :show-table="showTable"
        :highlight="entry.key === highlight"
        :from="from"
      />
      <section v-else class="flex flex-col gap-2">
        <h2 class="flex flex-wrap items-baseline gap-x-2 px-1">
          <span class="text-lg font-semibold">{{ entry.group.title }}</span>
          <span class="text-sm text-muted-foreground">{{ entry.group.subtitle }}</span>
        </h2>
        <ul class="flex flex-col divide-y overflow-hidden rounded-xl border">
          <li v-for="row in entry.group.rows" :key="row.id">
            <RouterLink
              :to="{ name: 'judging-game', params: { id: row.id }, query: from ? { from } : {} }"
              class="flex min-h-16 items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none"
              :class="
                stampOf(row)
                  ? STAMPS[stampOf(row)!].row
                  : { 'bg-info-surface/70': row.id === highlight }
              "
              :data-game="row.id"
              :data-decided="stampOf(row)"
              data-zoom="row"
              :aria-label="
                t('judging.list.score', {
                  team: row.opponent
                    ? t('headToHead.vs', { a: row.team.name, b: row.opponent.name })
                    : row.team.name,
                })
              "
            >
              <span
                v-if="stampOf(row)"
                class="j-land flex size-11 shrink-0 items-center justify-center rounded-lg"
                :class="STAMPS[stampOf(row)!].tile"
                aria-hidden="true"
              >
                <component :is="STAMPS[stampOf(row)!].icon" class="size-6" :stroke-width="3" />
              </span>
              <span
                v-else
                class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted text-lg font-bold tabular-nums"
                :title="
                  row.table
                    ? t('judging.list.positionOn', {
                        position: row.sequence,
                        table: row.table.name,
                      })
                    : t('judging.list.position', { position: row.sequence })
                "
                :aria-label="
                  row.category.format === 'judged'
                    ? t('judged.words.session', { n: row.sequence })
                    : undefined
                "
              >
                {{ row.sequence || '–' }}
              </span>
              <!-- On phones the result and status move under the name so it keeps the width. -->
              <span class="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                <span class="min-w-0 sm:flex-1">
                  <!-- M10-04: the whole name; it wraps instead of being cut off. -->
                  <span
                    class="block w-fit max-w-full text-base font-semibold break-words hyphens-auto"
                    data-zoom-title
                    >{{
                      row.opponent
                        ? t('headToHead.vs', { a: row.team.name, b: row.opponent.name })
                        : row.team.name
                    }}</span
                  >
                  <span class="block truncate text-sm text-muted-foreground">
                    <template v-if="showTable"
                      >{{ row.table?.name ?? t('judging.noTable') }} · </template
                    >{{ row.round.name
                    }}<template v-if="row.category.format === 'judged'">
                      · {{ t('judged.words.visit', { n: row.attempt || 1 }) }}</template
                    ><template v-else-if="row.attempt > 1">
                      · {{ t('judging.attempt', { attempt: row.attempt }) }}</template
                    >
                  </span>
                </span>
                <span class="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap sm:gap-3">
                  <span
                    v-if="result(row)"
                    class="flex items-baseline gap-2 tabular-nums sm:block sm:text-right"
                  >
                    <span class="block text-lg font-semibold">{{ result(row) }}</span>
                    <span v-if="time(row)" class="block numeral text-xs text-muted-foreground">{{
                      time(row)
                    }}</span>
                  </span>
                  <!-- M10-B: scoring of this game is locked until the check, release or parts check. -->
                  <LockIcon
                    v-if="gateOf(row) && scoreState(row) === 'open'"
                    class="size-5 shrink-0 text-warning"
                    role="img"
                    :aria-label="gateLabel(gateOf(row))"
                    :data-gate="gateOf(row)"
                  />
                  <ScoreStateBadge :state="scoreState(row)" />
                </span>
              </span>
              <ChevronRightIcon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>
