<script setup lang="ts">
import { t } from '@/i18n'
import { onMounted, ref } from 'vue'
import { Trash2Icon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useLoader, useSubmit } from '@/shared/composables/useSubmit'
import { formatDay } from '@/shared/format'
import type { CompetitionDayRecord } from '@/shared/types/records'
import { createDay, deleteDay, listDays, updateDayWindow } from '../api'
import { confirmAction } from '@/shared/confirm'

const DEFAULT_START = '08:00'
const DEFAULT_END = '18:00'

const props = defineProps<{ eventId: string; editable: boolean }>()

const { data: days, error: loadError, load } = useLoader(() => listDays(props.eventId))
const date = ref('')
const label = ref('')
const startsAt = ref(DEFAULT_START)
const endsAt = ref(DEFAULT_END)

const add = useSubmit(async () => {
  await createDay(props.eventId, date.value, label.value, {
    starts_at: startsAt.value,
    ends_at: endsAt.value,
  })
  date.value = ''
  label.value = ''
  await load()
})
// D4-01 (ANI-30): deleting a day also deletes its schedule blocks and unplaces its rounds,
// and cannot be undone, so it is confirmed.
const remove = useSubmit(async (day: CompetitionDayRecord) => {
  const name = day.label ? `${formatDay(day.date)} (${day.label})` : formatDay(day.date)
  const confirmed = await confirmAction({
    title: t('events.days.confirmDelete', { day: name }),
    description: t('events.days.confirmDeleteDetail'),
    confirmLabel: t('events.days.delete'),
    destructive: true,
  })
  if (!confirmed) return
  await deleteDay(day.id)
  await load()
})
// Hours of a day (M4-14-01): the planner's time axis covers them.
const saveWindow = useSubmit(
  async (day: CompetitionDayRecord, field: 'starts_at' | 'ends_at', value: string) => {
    if (!value) return
    const window = {
      starts_at: day.starts_at || DEFAULT_START,
      ends_at: day.ends_at || DEFAULT_END,
      [field]: value,
    }
    try {
      await updateDayWindow(day.id, window)
    } finally {
      await load()
    }
  },
  { success: () => t('events.days.hoursSaved') },
)

onMounted(load)
</script>

<template>
  <Card>
    <CardHeader
      ><CardTitle>{{ t('events.days.title') }}</CardTitle></CardHeader
    >
    <CardContent class="flex flex-col gap-4">
      <ErrorAlert :error="loadError ?? remove.error.value ?? saveWindow.error.value" />
      <ul v-if="days?.length" class="divide-y" data-testid="competition-days">
        <li
          v-for="day in days"
          :key="day.id"
          class="grid grid-cols-[1fr_auto] items-center gap-2 py-2 sm:flex sm:justify-between"
        >
          <span>
            <span class="font-medium">{{ formatDay(day.date) }}</span>
            <span v-if="day.label" class="text-muted-foreground"> · {{ day.label }}</span>
          </span>
          <!--
            D4-02 (ANI-31): the times fit their fields, also as "08:00 AM". On phones they take
            the row below the day, and Delete sits next to the day's name.
          -->
          <Button
            v-if="editable"
            variant="ghost"
            size="icon-sm"
            class="sm:order-last"
            :aria-label="t('common.removeItem', { item: day.date })"
            @click="remove.run(day)"
          >
            <Trash2Icon />
          </Button>
          <span class="col-span-2 flex items-center gap-1 text-sm sm:ml-auto">
            <template v-if="editable">
              <Input
                type="time"
                step="300"
                class="h-8 min-w-0 flex-1 sm:w-[8.5rem] sm:flex-none pointer-coarse:sm:w-[9.75rem]"
                :model-value="day.starts_at || DEFAULT_START"
                :aria-label="t('events.days.startOf', { day: day.date })"
                @change="
                  saveWindow.run(day, 'starts_at', ($event.target as HTMLInputElement).value)
                "
              />
              –
              <Input
                type="time"
                step="300"
                class="h-8 min-w-0 flex-1 sm:w-[8.5rem] sm:flex-none pointer-coarse:sm:w-[9.75rem]"
                :model-value="day.ends_at || DEFAULT_END"
                :aria-label="t('events.days.endOf', { day: day.date })"
                @change="saveWindow.run(day, 'ends_at', ($event.target as HTMLInputElement).value)"
              />
            </template>
            <span v-else class="tabular-nums text-muted-foreground"
              >{{ day.starts_at || DEFAULT_START }}–{{ day.ends_at || DEFAULT_END }}</span
            >
          </span>
        </li>
      </ul>
      <p v-else class="text-sm text-muted-foreground">{{ t('events.days.empty') }}</p>
      <form v-if="editable" class="flex flex-col gap-3" @submit.prevent="add.run()">
        <ErrorAlert :error="add.error.value" />
        <div class="grid gap-3 sm:grid-cols-2">
          <FormField
            v-slot="{ id }"
            :label="t('common.date')"
            name="date"
            :errors="add.fieldErrors.value"
          >
            <Input :id="id" v-model="date" type="date" required />
          </FormField>
          <FormField
            v-slot="{ id }"
            :label="t('common.label')"
            name="label"
            :errors="add.fieldErrors.value"
          >
            <Input :id="id" v-model="label" :placeholder="t('events.days.labelPlaceholder')" />
          </FormField>
          <FormField
            v-slot="{ id }"
            :label="t('common.starts')"
            name="starts_at"
            :errors="add.fieldErrors.value"
          >
            <Input :id="id" v-model="startsAt" type="time" step="300" required />
          </FormField>
          <FormField
            v-slot="{ id }"
            :label="t('common.ends')"
            name="ends_at"
            :errors="add.fieldErrors.value"
          >
            <Input :id="id" v-model="endsAt" type="time" step="300" required />
          </FormField>
        </div>
        <Button type="submit" class="self-start" :disabled="add.pending.value">{{
          t('events.days.add')
        }}</Button>
      </form>
    </CardContent>
  </Card>
</template>
