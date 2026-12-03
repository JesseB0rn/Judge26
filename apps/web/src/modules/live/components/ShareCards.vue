<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { ImageIcon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import { formatDateTime } from '@/shared/format'
import type { CategoryRecord, EventRecord } from '@/shared/types/records'
import {
  getPublicRanking,
  listShareCards,
  shareCardUrl,
  uploadShareCard,
  type ShareCardRecord,
} from '../api'
import { isPublicEvent } from '../lib'
import { renderCard, type CardSpec } from '../shareCard'

/**
 * Share cards (E4-03, ANI-81): the picture a live link shows in chat apps and social networks,
 * one for the event and one per category with its official podium once published. Drawn here
 * and stored on the server, which puts them in the link preview of /live/{id}.
 */
const props = defineProps<{
  event: EventRecord
  categories: CategoryRecord[]
  editable: boolean
}>()

const cards = ref<ShareCardRecord[]>([])
const isPublic = computed(() => isPublicEvent(props.event.status))
async function load() {
  cards.value = isPublic.value ? await listShareCards(props.event.id).catch(() => []) : []
}
onMounted(load)

const targets = computed(() => [
  { id: '', label: t('live.share.eventCard') },
  ...props.categories.map((c) => ({ id: c.id, label: c.name })),
])
const cardOf = (category: string) => cards.value.find((c) => c.category === category)

async function specFor(category: string): Promise<CardSpec> {
  const e = props.event
  const base = {
    event: e.name,
    subtitle: [e.venue, t('events.detail.seasonLine', { season: e.season })]
      .filter(Boolean)
      .join(' · '),
    host: window.location.host,
    labels: {
      live: t('live.share.live'),
      podium: t('live.share.podium'),
      follow: t('live.share.follow'),
    },
  }
  const c = props.categories.find((x) => x.id === category)
  if (!c) return base
  const ranking = await getPublicRanking(c.id).catch(() => null)
  const podium = (ranking?.official?.result.entries ?? [])
    .filter((x) => x.rank !== null && x.rank <= 3)
    .map((x) => ({ rank: x.rank!, name: x.name }))
  return { ...base, category: { code: c.code, name: c.name }, podium }
}

/** Draws and stores the cards of `only`, or all of them. */
const update = useSubmit(
  async (only?: string[]) => {
    for (const target of targets.value) {
      if (only && !only.includes(target.id)) continue
      await uploadShareCard(props.event.id, target.id, await renderCard(await specFor(target.id)))
    }
    await load()
  },
  { success: () => t('live.share.updated') },
)
defineExpose({ update: (only?: string[]) => (isPublic.value ? update.run(only) : undefined) })
</script>

<template>
  <section class="flex flex-col gap-3" data-testid="share-cards">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 class="font-medium">{{ t('live.share.title') }}</h3>
        <p class="max-w-2xl text-sm text-muted-foreground">
          {{ isPublic ? t('live.share.description') : t('live.share.notPublic') }}
        </p>
      </div>
      <Button
        v-if="editable && isPublic"
        variant="outline"
        :disabled="update.pending.value"
        data-testid="share-cards-update"
        @click="update.run()"
      >
        <RefreshCwIcon :class="update.pending.value && 'animate-spin'" />
        {{ t('live.share.update') }}
      </Button>
    </div>
    <ErrorAlert :error="update.error.value" />
    <ul v-if="isPublic" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="target in targets" :key="target.id" :data-card="target.id || 'event'">
        <figure class="flex flex-col gap-1">
          <img
            v-if="cardOf(target.id)"
            :src="shareCardUrl(cardOf(target.id)!)"
            :alt="t('live.share.alt', { name: target.label })"
            class="aspect-[1200/630] w-full rounded-lg border object-cover"
          />
          <span
            v-else
            class="flex aspect-[1200/630] w-full items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground"
            ><ImageIcon class="size-4" aria-hidden="true" /> {{ t('live.share.none') }}</span
          >
          <figcaption class="text-sm">
            <span class="font-medium">{{ target.label }}</span>
            <span v-if="cardOf(target.id)" class="text-muted-foreground">
              · {{ formatDateTime(cardOf(target.id)!.updated) }}</span
            >
          </figcaption>
        </figure>
      </li>
    </ul>
  </section>
</template>
