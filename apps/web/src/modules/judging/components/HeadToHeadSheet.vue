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
  /** Parts with problems: "checks", "forfeit", "match-<n>", "extra-<n>". */
  missing?: string[]
  /** M12-18: a knock-out game needs a winner (rule 7.10). */
  knockout?: boolean
  /** M12-19: a tie-break game: additional matches until one team has two more wins (7.9.3). */
  tiebreak?: boolean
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

function setMatch(index: number, match: MatchInput | null, list: 'matches' | 'extra' = 'matches') {
  set(withMatch(game.value, index, match, list))
}

// M12-18: equal after matches, violations and ball scores, additional matches decide.
const extraPanels = computed(() => {
  const r = props.result
  if (!props.knockout || !r?.complete) return 0
  const played = r.extra ?? []
  if (r.knockout) return r.knockout.decidedBy === 'extra' ? played.length : 0
  const last = played[played.length - 1]
  return last && !last.complete ? played.length : played.length + 1
})
// M12-19: a tie-break game plays additional matches until it is decided; one more panel while
// the last one is complete.
const tiebreakPanels = computed(() => {
  const r = props.result
  const played = r?.extra ?? []
  if (r?.tiebreak || r?.forfeit) return played.length
  const last = played[played.length - 1]
  return last && !last.complete ? played.length : played.length + 1
})
const tiebreakStatus = computed(() => {
  const r = props.result
  if (!r) return ''
  return r.tiebreak
    ? t('headToHead.tiebreak.decided', { team: props.teams[r.tiebreak.winner] })
    : t('headToHead.tiebreak.undecided', { a: r.wins.a, b: r.wins.b })
})
const decision = computed(() => {
  const k = props.result?.knockout
  return k ? t(`headToHead.knockout.decided.${k.decidedBy}`, { team: props.teams[k.winner] }) : ''
})
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="head-to-head-sheet">
    <!-- M12-11: both robots are checked before every game (rule 6.1.2); not before a tie-break. -->
    <section
      v-if="!tiebreak"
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

    <!-- M12-19: tie-break, additional matches only. -->
    <template v-if="tiebreak">
      <p class="text-sm text-muted-foreground">{{ t('headToHead.tiebreak.title') }}</p>
      <p
        class="rounded-lg border-2 p-3 font-semibold"
        :class="
          result?.tiebreak
            ? 'border-success-edge bg-success-surface text-success-ink'
            : 'border-border'
        "
        data-testid="tiebreak-status"
      >
        {{ tiebreakStatus }}
      </p>
      <MatchPanel
        v-for="index in tiebreakPanels"
        :key="`tiebreak-${index}`"
        :index="index - 1"
        :title="t('headToHead.tiebreak.match', { n: index })"
        :node="`extra-${index}`"
        :config="config"
        :cases="cases"
        :teams="teams"
        :match="game.extra?.[index - 1]"
        :result="result?.extra?.[index - 1]"
        :disabled="disabled"
        :missing="missing?.includes(`extra-${index}`)"
        @update="setMatch(index - 1, $event, 'extra')"
      />
    </template>

    <MatchPanel
      v-for="index in tiebreak ? 0 : config.matchesPerGame"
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

    <template v-if="knockout && result?.complete">
      <p
        v-if="decision"
        class="rounded-lg border-2 border-success-edge bg-success-surface p-3 font-semibold text-success-ink"
        data-testid="knockout-decision"
      >
        {{ decision }}
      </p>
      <p v-else class="text-sm font-medium text-warning" data-testid="knockout-undecided">
        {{ t('headToHead.knockout.undecided') }}
      </p>
      <MatchPanel
        v-for="index in extraPanels"
        :key="`extra-${index}`"
        :index="index - 1"
        :title="t('headToHead.knockout.extra', { n: index })"
        :node="`extra-${index}`"
        :config="config"
        :cases="cases"
        :teams="teams"
        :match="game.extra?.[index - 1]"
        :result="result?.extra?.[index - 1]"
        :disabled="disabled"
        :missing="missing?.includes(`extra-${index}`)"
        @update="setMatch(index - 1, $event, 'extra')"
      />
    </template>
  </div>
</template>
