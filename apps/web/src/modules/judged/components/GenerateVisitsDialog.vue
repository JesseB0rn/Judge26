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
import GenerationProblem from '@/modules/scheduling/components/GenerationProblem.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { RoundRecord } from '@/shared/types/records'
import { generateVisits, type VisitsPreview } from '../api'

/**
 * Generates the visits of a judged round (M13-07): each team is seen by N different judging
 * groups (default 2), never twice in a session, never by a group with a judge of its
 * organization or country. Preview first; regenerating replaces the visits until one is scored.
 */
const props = defineProps<{ eventId: string; round: RoundRecord; hasGames: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ generated: [] }>()

const visitsPerTeam = ref(2)
const seed = ref<number | ''>('')
const preview = ref<VisitsPreview>()

const body = () => ({
  visits_per_team: visitsPerTeam.value,
  ...(seed.value === '' ? {} : { seed: Number(seed.value) }),
})
const previewRun = useSubmit(async () => {
  const asked = body()
  const result = await generateVisits(props.round.id, { ...asked, dry_run: true })
  // The form was changed meanwhile: this plan is not what it asks for any more.
  if (JSON.stringify(asked) !== JSON.stringify(body())) return
  preview.value = result
  seed.value = preview.value.seed
})
const generateRun = useSubmit(
  async () => {
    await generateVisits(props.round.id, body())
    emit('generated')
    open.value = false
  },
  { success: () => t('judged.generate.done') },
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
    visitsPerTeam.value = props.round.pairing?.visits_per_team ?? 2
    seed.value = ''
    preview.value = undefined
    generateRun.reset()
    // Shows the plan, or what is in the way, without asking for it.
    void previewRun.run()
  },
  { immediate: true },
)

/** Visits of the preview by session. */
const sessions = computed(() => {
  const bySession = new Map<number, VisitsPreview['games']>()
  for (const g of preview.value?.games ?? []) {
    bySession.set(g.sequence, [...(bySession.get(g.sequence) ?? []), g])
  }
  return [...bySession.entries()].sort((a, b) => a[0] - b[0])
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t('judged.generate.title', { round: round.name }) }}</DialogTitle>
        <DialogDescription>{{ t('judged.generate.description') }}</DialogDescription>
      </DialogHeader>
      <form
        id="visits-form"
        class="flex flex-col gap-4"
        @submit.prevent="(generateRun.reset(), previewRun.run())"
      >
        <FieldGroup>
          <div class="grid grid-cols-2 gap-3">
            <FormField
              v-slot="{ id }"
              :label="t('judged.generate.visitsPerTeam')"
              name="visits_per_team"
              :errors="fieldErrors"
              :description="t('judged.generate.visitsHint')"
            >
              <Input
                :id="id"
                v-model.number="visitsPerTeam"
                type="number"
                min="1"
                max="20"
                data-testid="visits-per-team"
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
          :shown="['visits_per_team', 'seed']"
          :event-id="eventId"
          :category-id="round.category"
          @retry="(generateRun.reset(), previewRun.run())"
          @table-added="emit('generated')"
        />
        <Alert v-if="hasGames">
          <AlertDescription>{{ t('judged.generate.replaces') }}</AlertDescription>
        </Alert>
      </form>

      <section v-if="preview" class="flex flex-col gap-2" data-testid="visits-preview">
        <p class="text-sm">
          {{
            t('judged.generate.summary', {
              visits: preview.games.length,
              sessions: preview.slots,
              teams: preview.teams,
            })
          }}
        </p>
        <p v-if="preview.gaps.length" class="text-sm text-muted-foreground">
          {{
            t('judged.generate.gaps', {
              gaps: preview.gaps.map((g) => `${g.name} (${g.session})`).join(', '),
            })
          }}
        </p>
        <ol class="flex flex-col gap-1 text-sm">
          <li v-for="[session, visits] in sessions" :key="session" class="flex flex-wrap gap-x-4">
            <span class="w-24 font-semibold">{{ t('judged.words.session', { n: session }) }}</span>
            <span v-for="v in visits" :key="v.team.id + v.table.id" class="flex gap-1">
              <span class="text-muted-foreground">{{ v.table.name }}:</span>
              {{ v.team.name }}
            </span>
          </li>
        </ol>
      </section>

      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button
          type="submit"
          form="visits-form"
          variant="outline"
          :disabled="previewRun.pending.value"
          >{{ t('headToHead.generate.preview') }}</Button
        >
        <Button
          :disabled="generateRun.pending.value"
          data-testid="generate-visits"
          @click="(previewRun.reset(), generateRun.run())"
          >{{
            preview
              ? t('judged.generate.create', { count: preview.games.length })
              : t('judged.visits.generate')
          }}</Button
        >
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
