<script setup lang="ts">
import { t, type MessageKey } from '@/i18n'
import { computed, onMounted, watch } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import {
  ArrowRightIcon,
  CalendarRangeIcon,
  CircleCheckIcon,
  CircleIcon,
  LayoutGridIcon,
  SendIcon,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useLoader } from '@/shared/composables/useSubmit'
import type { EventRecord } from '@/shared/types/records'
import { getSetupStatus, type SetupStep, type SetupStepKey } from '../api'

/**
 * Setup checklist of an event (M8-20): each step shows whether it is done, what is missing and
 * links to where it is done. Steps only wait for the data they build on (`needs`).
 */
const props = defineProps<{ event: EventRecord; publishing?: boolean }>()
/** M10-30: the publish row publishes like the button in the page header. */
const emit = defineEmits<{ publish: [] }>()
const { data: status, loading, error, load } = useLoader(() => getSetupStatus(props.event.id))
// Publishing (here or in the header) completes the last step.
watch(
  () => props.event.status,
  () => void load(),
)

/** Event tab where each step is done. */
const TAB: Record<SetupStepKey, string> = {
  days: 'setup',
  categories: 'categories',
  rounds: 'categories',
  tables: 'assignments',
  teams: 'teams',
  judges: 'staff',
  schedule: 'assignments',
  publish: 'overview',
}

const doneCount = computed(() => status.value?.steps.filter((s) => s.done).length ?? 0)
const doneKeys = computed(
  () => new Set(status.value?.steps.filter((s) => s.done).map((s) => s.key)),
)

function title(key: SetupStepKey) {
  return t(`templates.setup.steps.${key}.title` as MessageKey)
}

/** Steps this one builds on that are not done yet. */
function waitingFor(step: SetupStep) {
  return step.needs.filter((key) => !doneKeys.value.has(key))
}

function summary(step: SetupStep): string {
  const key = `templates.setup.steps.${step.key}`
  const codes = step.missing?.join(', ') ?? ''
  if (step.key === 'schedule') return t('templates.setup.steps.schedule.todo')
  if (step.key === 'publish') {
    return step.done
      ? t('templates.setup.steps.publish.done')
      : t('templates.setup.steps.publish.todo')
  }
  if (codes) return t(`${key}.missing` as MessageKey, { codes })
  if (step.key === 'tables' && step.count && step.tables_without_judges) {
    const names = step.tables_without_judges_names ?? []
    return names.length
      ? t('templates.setup.steps.tables.withoutJudgesNamed', names.length, {
          names: names.join(', '),
        })
      : t('templates.setup.steps.tables.withoutJudges', step.tables_without_judges)
  }
  if (!step.count) return t(`${key}.todo` as MessageKey)
  return t(`${key}.done` as MessageKey, step.count)
}

function link(step: SetupStep): RouteLocationRaw {
  // D4-03: the days are edited right below the checklist.
  const hash = step.key === 'days' ? '#days' : undefined
  return { name: 'event', params: { id: props.event.id }, query: { tab: TAB[step.key] }, hash }
}

/**
 * M11-06: the schedule step is two jobs on two screens: placing teams (Assignments tab) and
 * timing rounds (planner), each with its own line and link.
 */
function scheduleLines(step: SetupStep) {
  const placed = step.expected ? (step.placed ?? 0) >= step.expected : false
  const timed = step.rounds ? (step.timed ?? 0) >= step.rounds : false
  return [
    {
      key: 'placed',
      done: placed,
      text: t('templates.setup.steps.schedule.placed', {
        placed: step.placed ?? 0,
        expected: step.expected ?? 0,
      }),
      label: t('events.tabs.assignments'),
      icon: LayoutGridIcon,
      to: link(step),
    },
    {
      key: 'timed',
      done: timed,
      text: t('templates.setup.steps.schedule.timed', {
        timed: step.timed ?? 0,
        rounds: step.rounds ?? 0,
      }),
      label: t('templates.setup.openPlanner'),
      icon: CalendarRangeIcon,
      to: {
        name: 'event-planner',
        params: { id: props.event.id },
        query: { from: `/events/${props.event.id}?tab=setup` },
      },
    },
  ]
}

onMounted(load)
defineExpose({ reload: load })
</script>

<template>
  <Card data-testid="setup-checklist">
    <CardHeader>
      <CardTitle>{{ t('templates.setup.title') }}</CardTitle>
      <CardDescription>{{ t('templates.setup.description') }}</CardDescription>
      <p v-if="status" class="text-sm font-medium" data-testid="setup-progress">
        {{
          status.complete
            ? t('templates.setup.complete')
            : t('templates.setup.progress', { done: doneCount, total: status.steps.length })
        }}
      </p>
    </CardHeader>
    <CardContent>
      <ErrorAlert :error="error" />
      <Skeleton v-if="loading && !status" class="h-40 w-full" />
      <ol v-if="status" class="divide-y">
        <li
          v-for="step in status.steps"
          :key="step.key"
          class="flex flex-wrap items-center gap-3 py-3"
          :data-step="step.key"
          :data-done="step.done"
        >
          <CircleCheckIcon
            v-if="step.done"
            class="size-5 shrink-0 text-success"
            aria-hidden="true"
          />
          <CircleIcon v-else class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="font-medium">
              {{ title(step.key) }}
              <span class="sr-only">
                ({{
                  step.done ? t('templates.setup.doneLabel') : t('templates.setup.todoLabel')
                }})</span
              >
            </p>
            <ul
              v-if="step.key === 'schedule' && (step.expected || step.rounds)"
              class="mt-1 flex flex-col gap-1 text-sm"
              data-testid="schedule-lines"
            >
              <li
                v-for="line in scheduleLines(step)"
                :key="line.key"
                class="flex flex-wrap items-center gap-2"
                :data-line="line.key"
                :data-done="line.done"
              >
                <CircleCheckIcon
                  v-if="line.done"
                  class="size-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                <CircleIcon
                  v-else
                  class="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                <span class="text-muted-foreground">{{ line.text }}</span>
                <Button as-child size="sm" :variant="line.done ? 'ghost' : 'outline'">
                  <RouterLink :to="line.to" :data-testid="`schedule-${line.key}-link`">
                    <component :is="line.icon" /> {{ line.label }}
                  </RouterLink>
                </Button>
              </li>
            </ul>
            <p v-else class="text-sm text-muted-foreground">{{ summary(step) }}</p>
            <!-- M15-14: the step is done, but its results would rank nobody. -->
            <p
              v-if="step.missing_ranking?.length"
              class="text-sm text-amber-700 dark:text-amber-400"
              data-testid="setup-missing-ranking"
            >
              {{
                t('templates.setup.steps.rounds.missingRanking', {
                  codes: step.missing_ranking.join(', '),
                })
              }}
            </p>
            <p
              v-if="!step.done && waitingFor(step).length"
              class="text-sm text-amber-700 dark:text-amber-400"
              data-testid="setup-needs"
            >
              {{ t('templates.setup.needs', { steps: waitingFor(step).map(title).join(', ') }) }}
            </p>
          </div>
          <div class="flex gap-2">
            <template v-if="step.key === 'schedule' && !(step.expected || step.rounds)">
              <Button
                v-for="line in scheduleLines(step)"
                :key="line.key"
                as-child
                size="sm"
                variant="outline"
              >
                <RouterLink :to="line.to" :data-testid="`schedule-${line.key}-link`">
                  <component :is="line.icon" /> {{ line.label }}
                </RouterLink>
              </Button>
            </template>
            <!-- Same state and rules as the header button: shown while the event is a draft. -->
            <Button
              v-if="step.key === 'publish' && event.status === 'draft'"
              size="sm"
              :disabled="publishing"
              data-testid="setup-publish"
              @click="emit('publish')"
            >
              <SendIcon /> {{ t('events.detail.publish') }}
            </Button>
            <Button
              v-if="step.key !== 'publish' && step.key !== 'schedule'"
              as-child
              size="sm"
              :variant="step.done ? 'ghost' : 'outline'"
            >
              <RouterLink
                :to="link(step)"
                :aria-label="`${t('templates.setup.open')}: ${title(step.key)}`"
              >
                {{ t('templates.setup.open') }} <ArrowRightIcon />
              </RouterLink>
            </Button>
          </div>
        </li>
      </ol>
    </CardContent>
  </Card>
</template>
