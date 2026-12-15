<script setup lang="ts">
import { t } from '@/i18n'
import { reactive, ref, watch } from 'vue'
import { PlusIcon, XIcon } from '@lucide/vue'
import { awardsToSave, DEFAULT_CERTIFICATES } from '@/modules/judged/lib'
import { fromDateTimeLocal, toDateTimeLocal } from '@/shared/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { CategoryRecord } from '@/shared/types/records'
import { createCategory, updateCategory, type CategoryInput } from '../api'

/** `eventId` is '' for templates. */
const props = defineProps<{ category?: CategoryRecord; eventId: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [category: CategoryRecord] }>()

const empty = (): CategoryInput => ({
  name: '',
  code: '',
  description: '',
  min_age: 0,
  max_age: 0,
  min_team_size: 2,
  max_team_size: 3,
  max_teams: 0,
  format: 'runs',
  documents_due: '',
})
// M12-04: how the category plays; RoboSports is head to head, Future Innovators judged.
const FORMATS = ['runs', 'head_to_head', 'judged'] as const
const form = reactive<CategoryInput>(empty())
const dueLocal = ref('')
/** M13-16: the special awards being edited; new rows have no key yet. */
const awardRows = ref<{ key: string; name: string }[]>([])
/** M13-14: % of ranked teams that get a gold, then a silver certificate. */
const certificates = reactive({ ...DEFAULT_CERTIFICATES })
const storedSettings = (): Record<string, unknown> => {
  const s = props.category?.settings
  return s && typeof s === 'object' && !Array.isArray(s) ? (s as Record<string, unknown>) : {}
}

const { run, pending, error, fieldErrors, reset } = useSubmit(async () => {
  // M13-10: the due date of the report and video, entered in local time.
  const data = {
    ...form,
    documents_due: dueLocal.value ? fromDateTimeLocal(dueLocal.value) : '',
    // M13-16: only judged categories have special awards.
    awards: form.format === 'judged' ? awardsToSave(awardRows.value) : [],
    ...(form.format === 'judged'
      ? { settings: { ...storedSettings(), certificates: { ...certificates } } }
      : {}),
  }
  const saved = props.category
    ? await updateCategory(props.category.id, data)
    : await createCategory(props.eventId, data)
  emit('saved', saved)
  open.value = false
})

watch(open, (isOpen) => {
  if (!isOpen) return
  reset()
  const c = props.category
  Object.assign(
    form,
    c
      ? {
          name: c.name,
          code: c.code,
          description: c.description,
          min_age: c.min_age,
          max_age: c.max_age,
          min_team_size: c.min_team_size,
          max_team_size: c.max_team_size,
          max_teams: c.max_teams,
          format: c.format || 'runs',
          documents_due: c.documents_due ?? '',
        }
      : empty(),
  )
  dueLocal.value = toDateTimeLocal(form.documents_due)
  awardRows.value = (c?.awards ?? []).map((a) => ({ ...a }))
  const stored = storedSettings().certificates as { gold?: number; silver?: number } | undefined
  Object.assign(certificates, DEFAULT_CERTIFICATES, stored ?? {})
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="flex max-h-[90dvh] flex-col sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>
          {{
            category
              ? t('categories.form.editTitle')
              : eventId
                ? t('categories.form.newCategory')
                : t('categories.form.newTemplate')
          }}
        </DialogTitle>
      </DialogHeader>
      <ErrorAlert :error="error" />
      <!-- Only the fields scroll: the title, errors and buttons stay visible. The negative margin
           keeps the fields' focus rings from being cut off. -->
      <form
        id="category-form"
        class="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 py-1"
        @submit.prevent="run()"
      >
        <FieldGroup>
          <div class="grid grid-cols-[2fr_1fr] gap-4">
            <FormField v-slot="{ id }" :label="t('common.name')" name="name" :errors="fieldErrors">
              <Input :id="id" v-model="form.name" required />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('categories.code')"
              name="code"
              :errors="fieldErrors"
            >
              <Input :id="id" v-model="form.code" required pattern="[A-Za-z0-9_\-]+" />
            </FormField>
          </div>
          <FormField
            v-slot="{ id }"
            :label="t('headToHead.format.label')"
            name="format"
            :errors="fieldErrors"
            :description="t(`headToHead.format.hint.${form.format ?? 'runs'}`)"
          >
            <NativeSelect :id="id" v-model="form.format" data-testid="category-format">
              <NativeSelectOption v-for="f in FORMATS" :key="f" :value="f">{{
                t(`headToHead.format.${f}`)
              }}</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField
            v-if="form.format === 'judged'"
            v-slot="{ id }"
            :label="t('judged.documents.dueLabel')"
            name="documents_due"
            :errors="fieldErrors"
            :description="t('judged.documents.dueHint')"
          >
            <Input :id="id" v-model="dueLocal" type="datetime-local" data-testid="documents-due" />
          </FormField>
          <div v-if="form.format === 'judged'" class="grid grid-cols-2 gap-3">
            <FormField
              v-slot="{ id }"
              :label="t('judged.certificates.gold')"
              name="settings"
              :errors="fieldErrors"
              :description="t('judged.certificates.goldHint')"
            >
              <Input
                :id="id"
                v-model.number="certificates.gold"
                type="number"
                min="1"
                max="99"
                data-testid="certificate-gold"
              />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('judged.certificates.silver')"
              name="settings_silver"
              :description="t('judged.certificates.silverHint')"
            >
              <Input
                :id="id"
                v-model.number="certificates.silver"
                type="number"
                min="2"
                max="100"
                data-testid="certificate-silver"
              />
            </FormField>
          </div>
          <FormField
            v-if="form.format === 'judged'"
            :label="t('judged.awards.list')"
            name="awards"
            :errors="fieldErrors"
            :description="t('judged.awards.hint')"
          >
            <ul class="flex flex-col gap-2" data-testid="award-rows">
              <li v-for="(row, i) in awardRows" :key="i" class="flex items-center gap-2">
                <Input
                  v-model="row.name"
                  maxlength="100"
                  :placeholder="t('judged.awards.namePlaceholder')"
                  :aria-label="t('judged.awards.namePlaceholder')"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  :aria-label="t('judged.awards.remove', { name: row.name })"
                  @click="awardRows.splice(i, 1)"
                >
                  <XIcon />
                </Button>
              </li>
            </ul>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="self-start"
              data-testid="add-award"
              @click="awardRows.push({ key: '', name: '' })"
            >
              <PlusIcon /> {{ t('judged.awards.add') }}
            </Button>
          </FormField>
          <FormField
            v-slot="{ id }"
            :label="t('common.description')"
            name="description"
            :errors="fieldErrors"
          >
            <Textarea :id="id" v-model="form.description" rows="2" />
          </FormField>
          <div class="grid grid-cols-2 gap-4">
            <FormField
              v-slot="{ id }"
              :label="t('categories.form.minTeamSize')"
              name="min_team_size"
              :errors="fieldErrors"
            >
              <Input :id="id" v-model.number="form.min_team_size" type="number" min="1" max="20" />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('categories.form.maxTeamSize')"
              name="max_team_size"
              :errors="fieldErrors"
            >
              <Input :id="id" v-model.number="form.max_team_size" type="number" min="1" max="20" />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('categories.form.minAge')"
              name="min_age"
              :errors="fieldErrors"
              :description="t('categories.form.minAgeHint')"
            >
              <Input :id="id" v-model.number="form.min_age" type="number" min="0" max="100" />
            </FormField>
            <FormField
              v-slot="{ id }"
              :label="t('categories.form.maxAge')"
              name="max_age"
              :errors="fieldErrors"
              :description="t('categories.form.noLimit')"
            >
              <Input :id="id" v-model.number="form.max_age" type="number" min="0" max="100" />
            </FormField>
          </div>
          <FormField
            v-slot="{ id }"
            :label="t('categories.form.maxTeams')"
            name="max_teams"
            :errors="fieldErrors"
            :description="t('categories.form.unlimited')"
          >
            <Input :id="id" v-model.number="form.max_teams" type="number" min="0" />
          </FormField>
        </FieldGroup>
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="category-form" :disabled="pending">{{
          t('common.save')
        }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
