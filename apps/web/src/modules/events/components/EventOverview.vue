<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ChevronRightIcon, ClipboardListIcon, ListChecksIcon, PencilIcon } from '@lucide/vue'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { t } from '@/i18n'
import { getReviewCount } from '@/modules/judging/api'
import { getSetupStatus } from '@/modules/templates/api'
import type { EventRecord } from '@/shared/types/records'
import CompetitionDays from './CompetitionDays.vue'

/**
 * The Overview (D4-03, ANI-32): where the event stands, read-only. Each line leads to the
 * place where its work is done; editing (days included) happens there, not here.
 */
const props = defineProps<{ event: EventRecord; canManage: boolean; canReview: boolean }>()

const setup = ref<{ done: number; total: number }>()
const waiting = ref<number>()

onMounted(async () => {
  const [status, count] = await Promise.all([
    props.canManage ? getSetupStatus(props.event.id).catch(() => undefined) : undefined,
    props.canReview && props.event.status !== 'archived'
      ? getReviewCount().catch(() => undefined)
      : undefined,
  ])
  if (status)
    setup.value = { done: status.steps.filter((s) => s.done).length, total: status.steps.length }
  if (count) waiting.value = count.events.find((e) => e.id === props.event.id)?.waiting ?? 0
})

const hasStatus = computed(() => setup.value || waiting.value !== undefined)
const row =
  'flex min-h-12 items-center gap-3 rounded-lg px-3 -mx-3 hover:bg-muted pointer-coarse:min-h-12'
</script>

<template>
  <div class="grid gap-4 md:grid-cols-2" data-testid="event-overview">
    <Card>
      <CardHeader
        ><CardTitle>{{ t('events.detail.details') }}</CardTitle></CardHeader
      >
      <CardContent class="flex flex-col gap-2 text-sm">
        <p v-if="event.description" class="whitespace-pre-line">{{ event.description }}</p>
        <p>
          <span class="text-muted-foreground">{{ t('events.season') }}</span>
          {{ event.season }}
        </p>
        <p v-if="event.venue">
          <span class="text-muted-foreground">{{ t('events.venue') }}</span>
          {{ event.venue }}
        </p>
      </CardContent>
    </Card>

    <Card v-if="hasStatus" data-testid="event-status">
      <CardHeader
        ><CardTitle>{{ t('events.overview.status') }}</CardTitle></CardHeader
      >
      <CardContent class="flex flex-col text-sm">
        <RouterLink
          v-if="setup"
          :to="{ name: 'event', params: { id: event.id }, query: { tab: 'setup' } }"
          :class="row"
          data-testid="overview-setup"
        >
          <ListChecksIcon class="size-5 text-muted-foreground" aria-hidden="true" />
          <span class="flex-1">{{
            t('templates.setup.progress', { done: setup.done, total: setup.total })
          }}</span>
          <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
        <RouterLink
          v-if="waiting !== undefined"
          :to="{ name: 'review', query: { event: event.id } }"
          :class="row"
          data-testid="overview-review"
        >
          <ClipboardListIcon class="size-5 text-muted-foreground" aria-hidden="true" />
          <span class="flex-1">{{ t('events.overview.waiting', waiting) }}</span>
          <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
        </RouterLink>
      </CardContent>
    </Card>

    <div class="flex flex-col gap-2 md:col-span-2">
      <CompetitionDays :event-id="event.id" :editable="false" />
      <RouterLink
        v-if="canManage && event.status !== 'archived'"
        :to="{ name: 'event', params: { id: event.id }, query: { tab: 'setup' }, hash: '#days' }"
        class="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-primary underline-offset-4 hover:underline"
        data-testid="edit-days"
      >
        <PencilIcon class="size-4" aria-hidden="true" /> {{ t('events.overview.editDays') }}
      </RouterLink>
    </div>
  </div>
</template>
