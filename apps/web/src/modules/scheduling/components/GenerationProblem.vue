<script setup lang="ts">
import { t } from '@/i18n'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { CircleAlertIcon, PlusIcon, RotateCwIcon } from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { createTable } from '@/modules/board/api'
import { errorDetails, type AppError } from '@/shared/api/errors'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'

/**
 * Why a round's games could not be created, and the step that solves it (M14-06): a table is
 * added on the spot, other causes link to the place where they are solved, and everything else
 * can be tried again.
 */
const props = defineProps<{
  error: AppError | null
  /** Fields the form shows its own message for. */
  shown?: string[]
  eventId: string
  categoryId: string
}>()
const emit = defineEmits<{ retry: []; tableAdded: [] }>()

const NEEDS_TABLE = new Set(['no_tables', 'not_enough_groups'])
const NEEDS_TEAMS = new Set(['too_few_teams', 'not_enough_teams'])

const code = computed(() => props.error?.code ?? '')
const details = computed(() => (props.error ? errorDetails(props.error, props.shown) : []))
/** A wrong value in the form is corrected there; nothing to offer. */
const onlyInForm = computed(
  () => !!props.error && !code.value && !details.value.length && hasFields.value,
)
const hasFields = computed(() => Object.keys(props.error?.fieldErrors ?? {}).length > 0)

const link = computed(() => {
  const tab = (name: string) => ({
    name: 'event',
    params: { id: props.eventId },
    query: { tab: name },
  })
  if (NEEDS_TEAMS.has(code.value)) return { to: tab('teams'), label: t('scheduling.fix.teams') }
  if (code.value === 'cutoff_tie')
    return { to: tab('categories'), label: t('scheduling.fix.tiebreak') }
  if (code.value === 'games_scored')
    return { to: tab('categories'), label: t('scheduling.fix.round') }
  if (code.value === 'not_final')
    return { to: { name: 'review' }, label: t('scheduling.fix.review') }
  return undefined
})

const adding = useSubmit(async () => {
  await createTable(props.eventId, props.categoryId)
  emit('tableAdded')
  emit('retry')
})
</script>

<template>
  <div v-if="error" class="flex flex-col gap-2" data-testid="generation-problem">
    <Alert variant="destructive" role="alert">
      <CircleAlertIcon />
      <AlertDescription class="flex flex-col items-start gap-2">
        <p>{{ error.message }}</p>
        <ul v-if="details.length" class="list-disc pl-5">
          <li v-for="detail in details" :key="detail">{{ detail }}</li>
        </ul>
        <Button
          v-if="NEEDS_TABLE.has(code)"
          type="button"
          size="sm"
          :disabled="adding.pending.value"
          data-testid="fix-add-table"
          @click="adding.run()"
          ><PlusIcon />{{ t('scheduling.fix.table') }}</Button
        >
        <Button v-else-if="link" as-child size="sm" data-testid="fix-link">
          <RouterLink :to="link.to">{{ link.label }}</RouterLink>
        </Button>
        <Button
          v-else-if="!onlyInForm && code !== 'event_archived'"
          type="button"
          size="sm"
          variant="outline"
          data-testid="fix-retry"
          @click="emit('retry')"
          ><RotateCwIcon />{{ t('common.retry') }}</Button
        >
      </AlertDescription>
    </Alert>
    <ErrorAlert :error="adding.error.value" :shown="[]" />
  </div>
</template>
