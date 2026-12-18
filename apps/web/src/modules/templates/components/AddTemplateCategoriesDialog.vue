<script setup lang="ts">
import { t } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useLoader, useSubmit } from '@/shared/composables/useSubmit'
import { addTemplateCategories, listTemplateCategories } from '../api'

/**
 * Adds categories of an event template to an existing event (M15-16), so one event can combine
 * several templates, e.g. RoboSports and Future Innovators.
 */
const props = defineProps<{ eventId: string; codes: string[] }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ added: [] }>()

const templates = useLoader(() => listTemplateCategories(props.eventId))
const templateId = ref('')
const chosen = ref<string[]>([])
const template = computed(() => templates.data.value?.find((x) => x.id === templateId.value))
const used = computed(() => new Set(props.codes.map((c) => c.toLowerCase())))
const exists = (code: string) => used.value.has(code.toLowerCase())

const add = useSubmit(
  async () => {
    await addTemplateCategories(props.eventId, templateId.value, chosen.value)
    emit('added')
    open.value = false
  },
  { success: () => t('templates.addCategories.done') },
)

watch(open, async (isOpen) => {
  if (!isOpen) return
  add.reset()
  await templates.load()
  templateId.value = templates.data.value?.[0]?.id ?? ''
})
// Everything the event does not have yet is ticked.
watch(template, (value) => {
  chosen.value = (value?.categories ?? []).map((c) => c.code).filter((code) => !exists(code))
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{{ t('templates.addCategories.title') }}</DialogTitle>
        <DialogDescription>{{ t('templates.addCategories.description') }}</DialogDescription>
      </DialogHeader>
      <ErrorAlert :error="templates.error.value ?? add.error.value" :shown="[]" />
      <p
        v-if="templates.data.value && !templates.data.value.length"
        class="text-sm text-muted-foreground"
      >
        {{ t('templates.addCategories.none') }}
      </p>
      <form
        v-else
        id="add-template-categories"
        class="flex flex-col gap-4"
        @submit.prevent="add.run()"
      >
        <FormField v-slot="{ id }" :label="t('templates.addCategories.template')" name="template">
          <NativeSelect :id="id" v-model="templateId" class="w-full" required>
            <NativeSelectOption v-for="x in templates.data.value" :key="x.id" :value="x.id">{{
              x.name
            }}</NativeSelectOption>
          </NativeSelect>
        </FormField>
        <fieldset class="flex flex-col gap-1">
          <legend class="mb-1 text-sm font-medium">
            {{ t('templates.addCategories.categories') }}
          </legend>
          <label
            v-for="c in template?.categories"
            :key="c.code"
            class="flex min-h-10 items-center gap-2 text-sm"
          >
            <input
              v-model="chosen"
              type="checkbox"
              class="size-5 accent-foreground"
              :value="c.code"
              :disabled="exists(c.code)"
            />
            {{ c.code }} – {{ c.name }}
            <span v-if="exists(c.code)" class="text-muted-foreground"
              >({{ t('templates.addCategories.exists') }})</span
            >
          </label>
        </fieldset>
      </form>
      <DialogFooter>
        <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button
          type="submit"
          form="add-template-categories"
          :disabled="!template || !chosen.length || add.pending.value"
          data-testid="add-template-categories"
          >{{ t('templates.addCategories.submit', chosen.length) }}</Button
        >
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
