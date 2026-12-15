<script setup lang="ts">
import { t } from '@/i18n'
import { computed, reactive } from 'vue'
import { TrophyIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import { clearAward, decideAward, type DeliberationAward, type DeliberationPayload } from '../api'

// M13-16: the special awards of a judged category (Future Innovators 9.2). The judging groups
// nominate teams on their sheets; head judges and managers decide each award's winner here,
// independently of the ranking.

const props = defineProps<{ data: DeliberationPayload; editable: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const awards = computed(() => props.data.awards ?? [])
const teamName = computed(() => new Map(props.data.teams.map((x) => [x.id, x.name])))
/** The team chosen in each award's select, by award key. */
const chosen = reactive<Record<string, string>>({})

const decide = useSubmit(async (award: DeliberationAward, team: string) => {
  if (!team) return
  await decideAward(props.data.category.id, award, team)
  emit('changed')
})

const clear = useSubmit(async (award: DeliberationAward) => {
  await clearAward(award)
  emit('changed')
})
</script>

<template>
  <section v-if="awards.length" class="flex flex-col gap-3" data-testid="awards">
    <h2 class="text-lg font-semibold">{{ t('judged.awards.title') }}</h2>
    <p class="text-sm text-muted-foreground">{{ t('judged.awards.hint') }}</p>
    <ErrorAlert :error="decide.error.value ?? clear.error.value" />
    <ul class="grid gap-3 md:grid-cols-2">
      <li
        v-for="award in awards"
        :key="award.key"
        class="flex flex-col gap-3 rounded-xl border p-4"
        :data-award="award.key"
      >
        <div class="flex items-start gap-2">
          <TrophyIcon class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <h3 class="font-medium">{{ award.name }}</h3>
            <p v-if="award.winner" class="text-sm" data-testid="award-winner">
              <span class="font-semibold">{{ teamName.get(award.winner.team) ?? '?' }}</span>
              <span v-if="award.winner.decided_by" class="text-muted-foreground">
                · {{ t('judged.awards.decidedBy', { name: award.winner.decided_by }) }}</span
              >
            </p>
            <p v-else class="text-sm text-muted-foreground">{{ t('judged.awards.open') }}</p>
          </div>
          <Button
            v-if="editable && award.winner"
            variant="ghost"
            size="sm"
            :disabled="clear.pending.value"
            @click="clear.run(award)"
          >
            {{ t('judged.awards.clear') }}
          </Button>
        </div>

        <div class="flex flex-col gap-1">
          <p class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {{ t('judged.awards.nominations') }}
          </p>
          <p v-if="!award.nominations.length" class="text-sm text-muted-foreground">
            {{ t('judged.awards.noNominations') }}
          </p>
          <ul v-else class="flex flex-col gap-1">
            <li
              v-for="n in award.nominations"
              :key="n.team"
              class="flex min-h-11 items-center gap-2"
              data-testid="nomination"
            >
              <span class="flex-1">{{ teamName.get(n.team) ?? '?' }}</span>
              <span class="text-sm text-muted-foreground tabular-nums">{{
                t('judged.awards.count', n.count)
              }}</span>
              <Button
                v-if="editable && award.winner?.team !== n.team"
                variant="outline"
                size="sm"
                :disabled="decide.pending.value"
                @click="decide.run(award, n.team)"
              >
                {{ t('judged.awards.choose') }}
              </Button>
            </li>
          </ul>
        </div>

        <!-- Any team, e.g. for the Team Award the teams vote on. -->
        <form
          v-if="editable"
          class="flex flex-wrap items-center gap-2"
          @submit.prevent="decide.run(award, chosen[award.key] ?? '')"
        >
          <NativeSelect
            v-model="chosen[award.key]"
            class="min-w-48 flex-1"
            :aria-label="t('judged.awards.otherTeam')"
            data-testid="award-team"
          >
            <NativeSelectOption value="">{{ t('judged.awards.otherTeam') }}</NativeSelectOption>
            <NativeSelectOption v-for="team in data.teams" :key="team.id" :value="team.id">
              {{ team.name }}
            </NativeSelectOption>
          </NativeSelect>
          <Button
            type="submit"
            variant="outline"
            :disabled="!chosen[award.key] || decide.pending.value"
          >
            {{ t('judged.awards.choose') }}
          </Button>
        </form>
      </li>
    </ul>
  </section>
</template>
