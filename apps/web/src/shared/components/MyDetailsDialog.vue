<script setup lang="ts">
import { t } from '@/i18n'
import { ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FieldGroup } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { pb } from '@/shared/api/pocketbase'
import { useSessionStore } from '@/shared/auth/session'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import FormField from '@/shared/components/FormField.vue'
import { useSubmit } from '@/shared/composables/useSubmit'

/**
 * The signed-in user's organization and country (M13-08): judging groups do not visit teams of
 * their judges' organization or country (Future Innovators 7.9).
 */
const open = defineModel<boolean>('open', { required: true })
const session = useSessionStore()
const organization = ref('')
const country = ref('')

watch(open, (isOpen) => {
  if (!isOpen) return
  organization.value = session.user?.organization ?? ''
  country.value = session.user?.country ?? ''
  save.reset()
})

const save = useSubmit(
  async () => {
    await pb.collection('users').update(session.user!.id, {
      organization: organization.value.trim(),
      country: country.value.trim(),
    })
    await session.refresh()
    open.value = false
  },
  { success: () => t('shell.details.saved') },
)
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t('shell.details.title') }}</DialogTitle>
        <DialogDescription>{{ t('judged.profile.hint') }}</DialogDescription>
      </DialogHeader>
      <form id="details-form" @submit.prevent="save.run()">
        <FieldGroup>
          <FormField
            v-slot="{ id }"
            :label="t('judged.profile.organization')"
            name="organization"
            :errors="save.fieldErrors.value"
          >
            <Input :id="id" v-model="organization" maxlength="200" autocomplete="organization" />
          </FormField>
          <FormField
            v-slot="{ id }"
            :label="t('judged.profile.country')"
            name="country"
            :errors="save.fieldErrors.value"
          >
            <Input :id="id" v-model="country" maxlength="100" autocomplete="country-name" />
          </FormField>
        </FieldGroup>
        <ErrorAlert :error="save.error.value" />
      </form>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t('common.cancel') }}</Button>
        <Button type="submit" form="details-form" :disabled="save.pending.value">{{
          t('common.save')
        }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
