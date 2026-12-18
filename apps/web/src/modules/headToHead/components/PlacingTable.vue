<script setup lang="ts">
import { t } from '@/i18n'
import type { PlacingEntry } from '@judge26/match-engine'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { reachedLabel } from '../placing'

/** The final placing after the knock-out (M15-02), above the standings it was seeded from. */
defineProps<{
  placing: readonly PlacingEntry[]
  /** E4-02: the team a reader came for; its row is marked. */
  mine?: string
}>()
</script>

<template>
  <Table data-testid="placing">
    <TableHeader>
      <TableRow>
        <TableHead class="w-12">{{ t('headToHead.standings.rank') }}</TableHead>
        <TableHead>{{ t('headToHead.standings.team') }}</TableHead>
        <TableHead>{{ t('headToHead.placing.reached') }}</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      <TableRow
        v-for="entry in placing"
        :key="entry.team"
        :class="entry.team === mine ? 'bg-highlight/40' : ''"
        :data-team="entry.team"
        data-testid="placing-row"
      >
        <TableCell class="font-semibold tabular-nums"
          >{{ entry.shared ? '=' : '' }}{{ entry.rank }}</TableCell
        >
        <TableCell class="font-medium whitespace-normal">
          {{ entry.name }}
          <span
            v-if="entry.provisional"
            class="ml-1 text-xs font-normal text-muted-foreground"
            :title="t('headToHead.standings.provisionalLong')"
            >{{ t('headToHead.standings.provisional') }}</span
          >
        </TableCell>
        <TableCell class="text-sm text-muted-foreground">{{ reachedLabel(entry) }}</TableCell>
      </TableRow>
    </TableBody>
  </Table>
</template>
