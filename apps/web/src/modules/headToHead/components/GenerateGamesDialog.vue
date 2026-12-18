<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import GenerationProblem from '@/modules/scheduling/components/GenerationProblem.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { RoundRecord } from '@/shared/types/records'
import { generatePairing, type PairingPreview } from '../api'
import { suggestPairing } from '../suggest'

/**
 * Generates a round's round robin (M12-07): preview first, then create the games. Random
 * pairing with a seed (rule 6.3), spread over the category's tables with a rest between a
 * team's games. Regenerating replaces the round's games until one of them is scored.
 */
const props = defineProps<{
  eventId: string
  round: RoundRecord
  teamCount: number
  hasGames: boolean
  /** The category's other rounds: a knock-out round can follow one of them (M12-18). */
  rounds: RoundRecord[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ generated: [] }>()

const kind = ref<'round_robin' | 'knockout' | 'tiebreak' | 'swiss'>('round_robin')
/** Knock-out: the number of places from the standings, or the round whose winners follow. */
const size = ref(4)
const fromRound = ref('')
const knockoutRounds = computed(() =>
  props.rounds.filter((r) => r.id !== props.round.id && r.pairing?.kind === 'knockout'),
)
const sizes = computed(() => {
  const list: number[] = []
  for (let n = 2; n <= props.teamCount; n *= 2) list.push(n)
  return list
})
const gamesPerTeam = ref(0)
const rest = ref(1)
const seed = ref<number | ''>('')
const preview = ref<PairingPreview>()
/** M15-08: the manager accepts that a tied team misses the knock-out. */
const acceptTie = ref(false)
watch([kind, size, fromRound], () => (acceptTie.value = false))

const body = () =>
  kind.value === 'swiss'
    ? // M12-21: one Swiss round from the standings; the seed orders the first round.
      { kind: 'swiss' as const, ...(seed.value === '' ? {} : { seed: Number(seed.value) }) }
    : kind.value === 'tiebreak'
      ? // M12-19: every pair of teams that share a rank in the standings.
        { kind: 'tiebreak' as const }
      : kind.value === 'knockout'
        ? {
            kind: 'knockout' as const,
            ...(fromRound.value ? { from_round: fromRound.value } : { size: size.value }),
            ...(acceptTie.value ? { accept_tie: true } : {}),
          }
        : {
            games_per_team: gamesPerTeam.value,
            rest: rest.value,
            ...(seed.value === '' ? {} : { seed: Number(seed.value) }),
          }

const previewRun = useSubmit(async () => {
  const asked = body()
  const result = await generatePairing(props.round.id, { ...asked, dry_run: true })
  // The form was changed meanwhile: this plan is not what it asks for any more.
  if (JSON.stringify(asked) !== JSON.stringify(body())) return
  preview.value = result
  // The preview's seed is kept, so the games created are the ones shown.
  if (preview.value.seed !== null) seed.value = preview.value.seed
})
const generateRun = useSubmit(
  async () => {
    await generatePairing(props.round.id, body())
    emit('generated')
    open.value = false
  },
  { success: () => t('headToHead.generate.done') },
)

const fieldErrors = computed(() => ({
  ...previewRun.fieldErrors.value,
  ...generateRun.fieldErrors.value,
}))

// The dialog may be mounted already open, so the form is filled right away too.
watch(
  open,
  (isOpen) => {
    if (!isOpen) return
    // M15-06, M15-07: what the rounds before it lead to.
    const suggestion = suggestPairing(props.round, props.rounds, props.teamCount)
    kind.value = suggestion.kind
    size.value = suggestion.size
    fromRound.value = suggestion.from
    acceptTie.value = false
    gamesPerTeam.value = props.round.pairing?.games_per_team ?? Math.max(1, props.teamCount - 1)
    rest.value = props.round.pairing?.rest ?? 1
    seed.value = ''
    preview.value = undefined
    generateRun.reset()
    // Shows the plan, or what is in the way, without asking for it.
    void previewRun.run()
  },
  { immediate: true },
)

const cutoffTie = computed(
  () => (previewRun.error.value ?? generateRun.error.value)?.code === 'cutoff_tie',
)
function continueWithTie() {
  acceptTie.value = true
  generateRun.reset()
  void previewRun.run()
}

/** Games of the preview by time slot. */
const slots = computed(() => {
  const bySlot = new Map<number, PairingPreview['games']>()
  for (const g of preview.value?.games ?? []) {
    bySlot.set(g.sequence, [...(bySlot.get(g.sequence) ?? []), g])
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0])
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t('headToHead.generate.title', { round: round.name }) }}</DialogTitle>
        <DialogDescription>{{ t('headToHead.generate.description') }}</DialogDescription>
      </DialogHeader>
      <form
        id="generate-form"
        class="flex flex-col gap-4"
        @submit.prevent="(generateRun.reset(), previewRun.run())"
      >
        <FieldGroup>
          <label class="flex flex-col gap-1 text-sm font-medium">
            {{ t('headToHead.generate.kind') }}
            <NativeSelect
              v-model="kind"
              data-testid="pairing-kind"
              @update:model-value="preview = undefined"
            >
              <NativeSelectOption value="round_robin">{{
                t('headToHead.generate.roundRobin')
              }}</NativeSelectOption>
              <NativeSelectOption value="knockout">{{
                t('headToHead.generate.knockout')
              }}</NativeSelectOption>
              <NativeSelectOption value="swiss">{{
                t('headToHead.generate.swiss')
              }}</NativeSelectOption>
              <NativeSelectOption value="tiebreak">{{
                t('headToHead.generate.tiebreak')
              }}</NativeSelectOption>
            </NativeSelect>
          </label>
          <div v-if="kind === 'swiss'" class="flex flex-col gap-3" data-testid="swiss-options">
            <p class="text-sm text-muted-foreground">{{ t('headToHead.generate.swissHint') }}</p>
            <FormField
              v-slot="{ id }"
              :label="t('headToHead.generate.seed')"
              name="seed"
              :errors="fieldErrors"
              :description="t('headToHead.generate.swissSeedHint')"
            >
              <Input
                :id="id"
                v-model.number="seed"
                type="number"
                min="0"
                class="w-40"
                @update:model-value="preview = undefined"
              />
            </FormField>
          </div>
          <p
            v-else-if="kind === 'tiebreak'"
            class="text-sm text-muted-foreground"
            data-testid="tiebreak-hint"
          >
            {{ t('headToHead.generate.tiebreakHint') }}
          </p>
          <div v-else-if="kind === 'knockout'" class="grid grid-cols-2 gap-3">
            <label class="flex flex-col gap-1 text-sm font-medium">
              {{ t('headToHead.generate.from') }}
              <NativeSelect v-model="fromRound" @update:model-value="preview = undefined">
                <NativeSelectOption value="">{{
                  t('headToHead.generate.fromStandings')
                }}</NativeSelectOption>
                <NativeSelectOption v-for="r in knockoutRounds" :key="r.id" :value="r.id">{{
                  t('headToHead.generate.winnersOf', { round: r.name })
                }}</NativeSelectOption>
              </NativeSelect>
            </label>
            <FormField
              v-if="!fromRound"
              v-slot="{ id }"
              :label="t('headToHead.generate.size')"
              name="size"
              :errors="fieldErrors"
              :description="t('headToHead.generate.sizeHint')"
            >
              <NativeSelect
                :id="id"
                v-model.number="size"
                @update:model-value="preview = undefined"
              >
                <NativeSelectOption v-for="n in sizes" :key="n" :value="n">{{
                  n
                }}</NativeSelectOption>
              </NativeSelect>
            </FormField>
          </div>
          <div v-else class="grid grid-cols-3 gap-3">
            <FormField
              v-slot="{ id }"
              :label="t('headToHead.generate.gamesPerTeam')"
              name="games_per_team"
              :errors="fieldErrors"
              :description="t('headToHead.generate.full', { games: Math.max(1, teamCount - 1) })"
            >
              <Input
                :id="id"
                v-model.number="gamesPerTeam"
                type="number"
                min="1"
                :max="Math.max(1, teamCount - 1)"
                @update:model-value="preview = undefined"
              />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('headToHead.generate.rest')"
              name="rest"
              :errors="fieldErrors"
              :description="t('headToHead.generate.restHint')"
            >
              <Input
                :id="id"
                v-model.number="rest"
                type="number"
                min="0"
                max="3"
                @update:model-value="preview = undefined"
              />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('headToHead.generate.seed')"
              name="seed"
              :errors="fieldErrors"
              :description="t('headToHead.generate.seedHint')"
            >
              <Input
                :id="id"
                v-model.number="seed"
                type="number"
                min="0"
                @update:model-value="preview = undefined"
              />
            </FormField>
          </div>
        </FieldGroup>
        <GenerationProblem
          :error="previewRun.error.value ?? generateRun.error.value"
          :shown="['games_per_team', 'rest', 'seed', 'size', 'from_round']"
          :event-id="eventId"
          :category-id="round.category"
          @retry="(generateRun.reset(), previewRun.run())"
          @table-added="emit('generated')"
        />
        <Button
          v-if="cutoffTie"
          type="button"
          variant="outline"
          size="sm"
          class="self-start"
          data-testid="accept-tie"
          @click="continueWithTie"
          >{{ t('headToHead.generate.acceptTie') }}</Button
        >
        <Alert v-if="hasGames">
          <AlertDescription>{{ t('headToHead.generate.replaces') }}</AlertDescription>
        </Alert>
      </form>

      <section v-if="preview" class="flex flex-col gap-2" data-testid="pairing-preview">
        <p class="text-sm">
          {{
            t(
              kind !== 'round_robin'
                ? 'headToHead.generate.summaryKnockout'
                : 'headToHead.generate.summary',
              {
                games: preview.games.length,
                slots: preview.slots,
                tables: [...new Set(preview.games.map((g) => g.table.name))].join(', '),
              },
            )
          }}
        </p>
        <p
          v-if="preview.kind === 'swiss' && (preview.bye_teams?.length || preview.rematches)"
          class="text-sm text-muted-foreground"
          data-testid="swiss-notes"
        >
          <template v-if="preview.bye_teams?.length">{{
            t('headToHead.generate.bye', { team: preview.bye_teams[0]!.name })
          }}</template>
          <template v-if="preview.rematches">
            {{ t('headToHead.generate.rematches', preview.rematches) }}</template
          >
        </p>
        <ol class="flex flex-col gap-1 text-sm">
          <li v-for="[slot, games] in slots" :key="slot" class="flex flex-wrap gap-x-4">
            <span class="w-10 font-semibold tabular-nums">#{{ slot }}</span>
            <span v-for="g in games" :key="g.team.id + g.opponent.id" class="flex gap-1">
              <span class="text-muted-foreground">{{ g.table.name }}:</span>
              {{ t('headToHead.vs', { a: g.team.name, b: g.opponent.name }) }}
            </span>
          </li>
        </ol>
      </section>

      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button
          type="submit"
          form="generate-form"
          variant="outline"
          :disabled="previewRun.pending.value"
          >{{ t('headToHead.generate.preview') }}</Button
        >
        <Button
          :disabled="generateRun.pending.value"
          data-testid="generate-games"
          @click="(previewRun.reset(), generateRun.run())"
          >{{
            preview
              ? t('headToHead.generate.create', { count: preview.games.length })
              : t('headToHead.games.generate')
          }}</Button
        >
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
