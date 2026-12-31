<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { ChevronRightIcon, LockIcon } from '@lucide/vue'
import {
  buildTimeline,
  formatTime,
  gateLabel,
  gateOf,
  scoreState,
  type RobotCheckBlock,
} from '../lib'
import type { Assignment } from '../types'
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
}>()
const entries = computed(() => buildTimeline(props.rows, props.checks ?? []))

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
  <div class="flex flex-col gap-6" data-testid="assignment-list">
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
              class="flex min-h-16 items-center gap-3 px-3 py-2 hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none"
              :class="{ 'bg-info-surface/70': row.id === highlight }"
              :data-game="row.id"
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
