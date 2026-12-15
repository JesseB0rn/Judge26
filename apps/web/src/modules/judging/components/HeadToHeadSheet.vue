<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { CheckIcon, XIcon } from '@lucide/vue'
import type {
  DecisiveCase,
  GameInput,
  GameResult,
  HeadToHeadConfig,
  MatchInput,
  Side,
} from '@judge26/match-engine'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { SIDES, asGame, withCheck, withMatch } from '../headToHead'
import { caseLabel } from '../headToHeadLabels'
import MatchPanel from './MatchPanel.vue'

/**
 * The score sheet of a head-to-head game (M12-09 – M12-11): both robot checks, a decisive case
 * for the whole game, and one panel per match. The values are the match engine's game input.
 */
const props = defineProps<{
  config: HeadToHeadConfig
  cases: readonly DecisiveCase[]
  teams: { a: string; b: string }
  result: GameResult | null
  disabled?: boolean
  /** Parts with problems: "checks", "forfeit", "match-<n>". */
  missing?: string[]
}>()
const values = defineModel<Record<string, unknown>>({ required: true })

const game = computed(() => asGame(values.value))
const set = (next: GameInput) => (values.value = next as unknown as Record<string, unknown>)

const gameCases = computed(() =>
  props.cases.filter((c) => c.levels.includes('game') && c.id !== 'robot_check'),
)
const forfeit = computed(() => game.value.forfeit ?? null)
const checkForfeit = computed(() => forfeit.value?.case === 'robot_check')

function setCheck(side: Side, passed: boolean) {
  const current = game.value.checks?.[side]
  set(withCheck(game.value, side, current === passed ? null : passed))
}

function setForfeitCase(id: string) {
  const next = { ...game.value }
  if (!id) delete next.forfeit
  else next.forfeit = { case: id, team: forfeit.value?.team ?? 'a' }
  set(next)
}
function setForfeitTeam(team: Side) {
  if (forfeit.value) set({ ...game.value, forfeit: { ...forfeit.value, team } })
}

function setMatch(index: number, match: MatchInput | null) {
  set(withMatch(game.value, index, match))
}
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="head-to-head-sheet">
    <!-- M12-11: both robots are checked before every game (rule 6.1.2). -->
    <section
      class="flex flex-col gap-2 rounded-lg border-2 p-3"
      :class="missing?.includes('checks') ? 'border-destructive' : 'border-border'"
      data-node="checks"
    >
      <h2 class="text-lg font-semibold">{{ t('headToHead.sheet.checks') }}</h2>
      <p class="text-sm text-muted-foreground">{{ t('headToHead.sheet.checksHint') }}</p>
      <div v-for="side in SIDES" :key="side" class="flex flex-wrap items-center gap-2">
        <span class="min-w-0 flex-1 font-medium break-words">{{ teams[side] }}</span>
        <Button
          size="touch"
          :variant="game.checks?.[side] === true ? 'default' : 'outline'"
          :aria-pressed="game.checks?.[side] === true"
          :disabled="disabled"
          :data-testid="`check-${side}-passed`"
          @click="setCheck(side, true)"
          ><CheckIcon /> {{ t('headToHead.sheet.passed') }}</Button
        >
        <Button
          size="touch"
          :variant="game.checks?.[side] === false ? 'destructive' : 'outline'"
          :aria-pressed="game.checks?.[side] === false"
          :disabled="disabled"
          :data-testid="`check-${side}-failed`"
          @click="setCheck(side, false)"
          ><XIcon /> {{ t('headToHead.sheet.failed') }}</Button
        >
      </div>
      <p v-if="checkForfeit" class="text-sm font-medium text-destructive">
        {{ t('headToHead.sheet.failedHint', { team: teams[forfeit!.team] }) }}
      </p>
    </section>

    <!-- A decisive case for the whole game (rows 1, 3, 4). -->
    <section
      v-if="!checkForfeit"
      class="flex flex-col gap-2 rounded-lg border p-3"
      :class="missing?.includes('forfeit') ? 'border-destructive' : ''"
      data-node="forfeit"
    >
      <label class="flex flex-col gap-1 text-sm font-medium">
        {{ t('headToHead.sheet.forfeit') }}
        <NativeSelect
          :model-value="forfeit?.case ?? ''"
          :disabled="disabled"
          data-testid="forfeit-case"
          @update:model-value="setForfeitCase(String($event ?? ''))"
        >
          <NativeSelectOption value="">{{ t('headToHead.sheet.noForfeit') }}</NativeSelectOption>
          <NativeSelectOption v-for="c in gameCases" :key="c.id" :value="c.id"
            >{{ c.row }}. {{ caseLabel(c) }}</NativeSelectOption
          >
        </NativeSelect>
      </label>
      <div v-if="forfeit" class="flex flex-wrap items-center gap-2 text-sm font-medium">
        {{ t('headToHead.sheet.loser') }}
        <Button
          v-for="side in SIDES"
          :key="side"
          size="touch"
          :variant="forfeit.team === side ? 'default' : 'outline'"
          :aria-pressed="forfeit.team === side"
          :disabled="disabled"
          @click="setForfeitTeam(side)"
          >{{ teams[side] }}</Button
        >
      </div>
      <p v-if="forfeit" class="text-sm text-muted-foreground">
        {{ t('headToHead.sheet.forfeitHint') }}
      </p>
    </section>

    <MatchPanel
      v-for="index in config.matchesPerGame"
      :key="index"
      :index="index - 1"
      :config="config"
      :cases="cases"
      :teams="teams"
      :match="game.matches[index - 1]"
      :result="result?.matches[index - 1]"
      :disabled="disabled"
      :missing="missing?.includes(`match-${index}`)"
      :forfeited="!!forfeit"
      @update="setMatch(index - 1, $event)"
    />
  </div>
</template>
