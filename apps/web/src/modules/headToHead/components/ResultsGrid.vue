<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'

/**
 * Results grid of a round robin (M12-14): one row and one column per team; a cell shows the
 * game points of the row's team against the column's team ("3 : 0"), or "·" while open.
 */
const props = defineProps<{
  teams: { id: string; name: string }[]
  games: {
    id: string
    round?: { knockout?: boolean; tiebreak?: boolean }
    team: string
    opponent: string
    result: { points: { a: number | null; b: number | null } } | null
  }[]
}>()

const cells = computed(() => {
  const map = new Map<string, string>()
  // Knock-out games (M12-18) are not part of the round robin.
  // Knock-out (M12-18) and tie-break games (M12-19) are not part of the round robin.
  for (const g of props.games.filter((x) => !x.round?.knockout && !x.round?.tiebreak)) {
    const p = g.result?.points
    const done = p && p.a !== null && p.b !== null
    // Several games of the same pair (e.g. a knock-out): the last one is shown.
    map.set(`${g.team}|${g.opponent}`, done ? `${p.a} : ${p.b}` : '·')
    map.set(`${g.opponent}|${g.team}`, done ? `${p.b} : ${p.a}` : '·')
  }
  return map
})
const cell = (row: string, column: string) => cells.value.get(`${row}|${column}`) ?? ''
const outcome = (value: string) => {
  const [a, b] = value.split(' : ').map(Number)
  if (a === undefined || b === undefined || Number.isNaN(a)) return ''
  return a > b ? 'bg-success-surface text-success-ink' : a < b ? 'text-muted-foreground' : ''
}
</script>

<template>
  <div class="overflow-x-auto" data-testid="results-grid">
    <table class="border-collapse text-sm">
      <caption class="sr-only">
        {{
          t('headToHead.grid.caption')
        }}
      </caption>
      <thead>
        <tr>
          <th class="p-2" />
          <th
            v-for="(column, i) in teams"
            :key="column.id"
            class="p-2 text-center font-medium tabular-nums"
            :title="column.name"
            scope="col"
          >
            {{ i + 1 }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in teams" :key="row.id" class="border-t">
          <th class="p-2 text-left font-medium whitespace-nowrap" scope="row">
            <span class="mr-2 text-muted-foreground tabular-nums">{{ i + 1 }}</span
            >{{ row.name }}
          </th>
          <td
            v-for="column in teams"
            :key="column.id"
            class="min-w-14 border-l p-2 text-center tabular-nums"
            :class="column.id === row.id ? 'bg-muted' : outcome(cell(row.id, column.id))"
          >
            {{ column.id === row.id ? '' : cell(row.id, column.id) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
