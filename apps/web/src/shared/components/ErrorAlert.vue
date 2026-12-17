<script setup lang="ts">
import { CircleAlertIcon } from '@lucide/vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { errorDetails, type AppError } from '@/shared/api/errors'

defineProps<{
  error: AppError | null | undefined
  /** Fields that show their own message; with this set, the messages of all others are listed. */
  shown?: string[]
}>()
</script>

<template>
  <Alert v-if="error" variant="destructive" role="alert">
    <CircleAlertIcon />
    <AlertDescription>
      {{ error.message }}
      <ul v-if="shown && errorDetails(error, shown).length" class="list-disc pl-5">
        <li v-for="detail in errorDetails(error, shown)" :key="detail">{{ detail }}</li>
      </ul>
    </AlertDescription>
  </Alert>
</template>
