<script setup lang="ts">
import { t } from '@/i18n'
import { CheckIcon } from '@lucide/vue'
import SignatureMoment from '@/shared/components/SignatureMoment.vue'

/**
 * "Submitted" (E2-04, ANI-82): the score total fills the screen with the team's name, then the
 * sheet hands over to the list, where the next game is marked.
 */
defineProps<{ team: string; total: number | null }>()
const emit = defineEmits<{ done: [] }>()
</script>

<template>
  <SignatureMoment testid="submitted-moment" @done="emit('done')">
    <span
      class="flex size-16 items-center justify-center rounded-full bg-highlight-foreground text-highlight"
      aria-hidden="true"
    >
      <CheckIcon class="size-9" :stroke-width="3" />
    </span>
    <p class="text-sm font-semibold tracking-wider uppercase">
      {{ t('judging.sheet.total') }}
    </p>
    <p class="display-number text-[clamp(5rem,28vw,10rem)] font-bold" data-testid="moment-total">
      {{ total ?? '–' }}
    </p>
    <p class="max-w-full text-2xl font-semibold break-words" data-testid="moment-team">
      {{ team }}
    </p>
    <p class="text-lg font-medium">{{ t('judging.state.submitted') }}</p>
  </SignatureMoment>
</template>
