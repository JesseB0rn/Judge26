<script setup lang="ts">
import { t } from '@/i18n'
import { Trash2Icon } from '@lucide/vue'
import { snack } from '@/shared/snack'
import { Button } from '@/components/ui/button'
import { confirmAction } from '@/shared/confirm'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { RoundRecord } from '@/shared/types/records'
import { clearPairing } from '../api'

/** Removes a round's generated games, e.g. of a round that should have none (M15-09). */
const props = defineProps<{ round: RoundRecord }>()
const emit = defineEmits<{ removed: [] }>()

const remove = useSubmit(() => clearPairing(props.round.id))
async function ask() {
  const confirmed = await confirmAction({
    title: t('headToHead.games.removeTitle', { round: props.round.name }),
    description: t('headToHead.games.removeHint'),
    confirmLabel: t('headToHead.games.remove'),
    destructive: true,
  })
  if (!confirmed) return
  if (await remove.run()) emit('removed')
  else if (remove.error.value) snack.error(remove.error.value.message)
}
</script>

<template>
  <Button
    variant="ghost"
    size="sm"
    :disabled="remove.pending.value"
    data-testid="remove-games"
    @click="ask"
    ><Trash2Icon />{{ t('headToHead.games.remove') }}</Button
  >
</template>
