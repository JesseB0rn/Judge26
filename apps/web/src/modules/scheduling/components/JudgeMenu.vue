<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { TriangleAlertIcon, UserPlusIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { GameRecord, TableRecord } from '@/shared/types/records'
import { judgeChoices, type JudgeChoice } from '../matchTree'

/**
 * Chooses the judges of one game, or of every game of a table, round or category at once (M14).
 * The menu stays open, so several judges can be ticked one after the other. A judge who has the
 * games through their table is ticked and fixed: that is changed on the board.
 */
const props = defineProps<{
  /** What the judges are chosen for, for screen readers. */
  label: string
  games: GameRecord[]
  all: GameRecord[]
  tables: Map<string, TableRecord>
  judges: { id: string; name: string }[]
  /** Icon only, for the rows of single games. */
  compact?: boolean
}>()
const emit = defineEmits<{ change: [games: GameRecord[], judge: string, assign: boolean] }>()

const choices = computed(() => judgeChoices(props.judges, props.games, props.all, props.tables))

function toggle(choice: JudgeChoice) {
  emit('change', props.games, choice.id, choice.state !== 'all')
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <Button
        :variant="compact ? 'ghost' : 'outline'"
        :size="compact ? 'icon-sm' : 'sm'"
        :disabled="!games.length"
        :aria-label="t('scheduling.tree.assignTo', { target: label })"
        :title="compact ? t('scheduling.tree.assign') : undefined"
        data-testid="judge-menu"
      >
        <UserPlusIcon /><template v-if="!compact">{{ t('scheduling.tree.judges') }}</template>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="max-h-80 w-72 overflow-y-auto">
      <DropdownMenuLabel>{{
        games.length === 1
          ? t('scheduling.tree.menuOne')
          : t('scheduling.tree.menuMany', { count: games.length })
      }}</DropdownMenuLabel>
      <DropdownMenuItem v-if="!judges.length" disabled>{{
        t('scheduling.tree.noJudges')
      }}</DropdownMenuItem>
      <DropdownMenuCheckboxItem
        v-for="choice in choices"
        :key="choice.id"
        :model-value="
          choice.state === 'all' ? true : choice.state === 'some' ? 'indeterminate' : false
        "
        :disabled="choice.viaTable"
        :data-judge="choice.name"
        @select.prevent="toggle(choice)"
      >
        <span class="flex min-w-0 flex-col">
          <span class="truncate">{{ choice.name }}</span>
          <span class="flex items-center gap-1 text-xs text-muted-foreground">
            <template v-if="choice.viaTable">{{ t('scheduling.tree.viaTable') }}</template>
            <template v-else>
              {{ t('scheduling.tree.load', choice.load) }}
              <template v-if="choice.busy">
                <TriangleAlertIcon class="size-3! text-warning" aria-hidden="true" />
                {{ t('scheduling.tree.busy') }}
              </template>
            </template>
          </span>
        </span>
        <template v-if="choice.state === 'some'" #indicator-icon>
          <span class="block h-0.5 w-3 rounded bg-current" aria-hidden="true" />
        </template>
      </DropdownMenuCheckboxItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
