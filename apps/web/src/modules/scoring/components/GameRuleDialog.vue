<script setup lang="ts">
import { t } from '@/i18n'
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { snack } from '@/shared/snack'
import { CheckIcon, CopyIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSubmit } from '@/shared/composables/useSubmit'
import type { GameRuleRecord } from '@/shared/types/records'
import type { GameRuleInput } from '../api'

/** Creates or renames a game rule (one game of a category with its own ruleset). */
const props = defineProps<{
  /** The game rule to edit; omitted to create one. */
  rule?: GameRuleRecord
  save: (data: GameRuleInput) => Promise<unknown>
}>()
const open = defineModel<boolean>('open', { required: true })

const form = reactive<GameRuleInput>({
  key: '',
  name: '',
  description: '',
  public_preview: false,
})
watch(open, (isOpen) => {
  if (!isOpen) return
  form.key = props.rule?.key ?? ''
  form.name = props.rule?.name ?? ''
  form.description = props.rule?.description ?? ''
  form.public_preview = props.rule?.public_preview ?? false
  copied.value = false
  submit.reset()
})

const router = useRouter()
/** Address of the public score sheet preview, to copy and share. */
const previewUrl = computed(() => {
  if (!props.rule) return ''
  const href = router.resolve({ name: 'score-preview', params: { rule: props.rule.id } }).href
  return new URL(href, window.location.origin).href
})
/** The switch changed in the form but is not saved yet. */
const unsaved = computed(() => form.public_preview !== (props.rule?.public_preview ?? false))
const copied = ref(false)

async function copyLink() {
  try {
    await navigator.clipboard.writeText(previewUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
    snack.success(t('scoring.game.previewCopied'))
  } catch {
    snack.error(t('scoring.game.previewCopyFailed'))
  }
}

const submit = useSubmit(async () => {
  await props.save({ ...form })
  open.value = false
})
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ rule ? t('scoring.game.edit') : t('scoring.game.new') }}</DialogTitle>
        <DialogDescription>
          {{ t('scoring.game.description') }}
        </DialogDescription>
      </DialogHeader>
      <form class="flex flex-col gap-3" @submit.prevent="submit.run()">
        <ErrorAlert :error="submit.error.value" />
        <FormField
          v-slot="{ id }"
          :label="t('common.name')"
          name="name"
          :errors="submit.fieldErrors.value"
        >
          <Input
            :id="id"
            v-model="form.name"
            required
            :placeholder="t('scoring.game.namePlaceholder')"
          />
        </FormField>
        <FormField
          v-slot="{ id }"
          :label="t('rankings.rounds.key')"
          name="key"
          :errors="submit.fieldErrors.value"
          :description="t('scoring.game.keyHint')"
        >
          <Input :id="id" v-model="form.key" required pattern="[A-Za-z][A-Za-z0-9_\-]*" />
        </FormField>
        <FormField
          v-slot="{ id }"
          :label="t('common.description')"
          name="description"
          :errors="submit.fieldErrors.value"
        >
          <Textarea :id="id" v-model="form.description" rows="3" />
        </FormField>
        <label class="flex items-start gap-2 text-sm" data-testid="public-preview">
          <input
            v-model="form.public_preview"
            type="checkbox"
            class="mt-0.5 size-4 accent-primary"
          />
          <span>
            {{ t('scoring.game.publicPreview') }}
            <span class="block text-xs text-muted-foreground">{{
              t('scoring.game.publicPreviewHint')
            }}</span>
          </span>
        </label>
        <div
          v-if="form.public_preview"
          class="flex flex-col gap-1.5 rounded-md border bg-muted/40 p-3"
          data-testid="preview-link"
        >
          <template v-if="previewUrl">
            <span class="text-xs font-medium text-muted-foreground">{{
              t('scoring.game.previewLink')
            }}</span>
            <div class="flex gap-2">
              <Input
                :model-value="previewUrl"
                readonly
                class="text-xs"
                :aria-label="t('scoring.game.previewLink')"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                :aria-label="t('scoring.game.copyPreviewLink')"
                data-testid="copy-preview-link"
                @click="copyLink"
              >
                <CheckIcon v-if="copied" />
                <CopyIcon v-else />
              </Button>
            </div>
            <p v-if="unsaved" class="text-xs text-muted-foreground">
              {{ t('scoring.game.previewAfterSave') }}
            </p>
          </template>
          <p v-else class="text-xs text-muted-foreground">
            {{ t('scoring.game.previewLinkAfterCreate') }}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" @click="open = false">{{
            t('common.cancel')
          }}</Button>
          <Button type="submit" :disabled="submit.pending.value">
            {{ rule ? t('common.save') : t('scoring.game.create') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
