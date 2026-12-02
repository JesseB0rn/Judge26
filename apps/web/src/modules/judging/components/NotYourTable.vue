<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { MapPinOffIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { t } from '@/i18n'

/**
 * A game or robot check of another table (D3-01, ANI-20): not an error the judge made, so no
 * red, and a way on instead of a dead end (HIG feedback.md: "Show people when a command can't
 * be carried out and help them understand why"). The server does not say which table it is.
 */
defineProps<{ kind: 'game' | 'check'; to: RouteLocationRaw }>()
</script>

<template>
  <section
    class="flex flex-col items-start gap-3 rounded-xl border bg-muted/40 p-5"
    data-testid="not-your-table"
  >
    <MapPinOffIcon class="size-6 text-muted-foreground" aria-hidden="true" />
    <h1 class="text-lg font-semibold">{{ t('judging.notYours.title') }}</h1>
    <p class="text-muted-foreground">
      {{ kind === 'game' ? t('judging.notYours.game') : t('judging.notYours.check') }}
    </p>
    <Button as-child size="touch">
      <RouterLink :to="to">{{ t('judging.notYours.open') }}</RouterLink>
    </Button>
  </section>
</template>
