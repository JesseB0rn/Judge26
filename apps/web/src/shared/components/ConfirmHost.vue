<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { buttonVariants } from '@/components/ui/button'
import { cancelLabel, setConfirmHandler, type ConfirmOptions } from '@/shared/confirm'

/**
 * The app's one confirmation dialog (D4-01), above every other dialog (z-60: it can be asked
 * from inside one, e.g. deleting a planner column): an alertdialog with the action's own verb and
 * Cancel focused first, so Return never confirms a destructive action by accident.
 */
const open = ref(false)
const options = ref<ConfirmOptions>({ title: '', confirmLabel: '' })
let resolve: ((value: boolean) => void) | undefined

function settle(value: boolean) {
  resolve?.(value)
  resolve = undefined
  open.value = false
}

onMounted(() =>
  setConfirmHandler(
    (next) =>
      new Promise<boolean>((done) => {
        // A new question answers an open one with "no".
        resolve?.(false)
        resolve = done
        options.value = next
        open.value = true
      }),
  ),
)
onBeforeUnmount(() => {
  setConfirmHandler(undefined)
  settle(false)
})
</script>

<template>
  <AlertDialogRoot :open="open" @update:open="(value) => !value && settle(false)">
    <AlertDialogPortal>
      <AlertDialogOverlay
        class="fixed inset-0 z-[60] bg-black/30 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
      />
      <AlertDialogContent
        class="fixed top-1/2 left-1/2 z-[60] grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-5 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 sm:max-w-md"
        data-testid="confirm-dialog"
        @open-auto-focus.prevent="
          ($event.target as HTMLElement)?.querySelector<HTMLElement>('[data-cancel]')?.focus()
        "
      >
        <AlertDialogTitle class="text-base font-semibold">{{ options.title }}</AlertDialogTitle>
        <AlertDialogDescription v-if="options.description" class="text-muted-foreground">{{
          options.description
        }}</AlertDialogDescription>
        <AlertDialogDescription v-else class="sr-only">{{ options.title }}</AlertDialogDescription>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogCancel
            data-cancel
            :class="buttonVariants({ variant: 'outline', size: 'touch' })"
            @click="settle(false)"
            >{{ cancelLabel() }}</AlertDialogCancel
          >
          <!-- A plain button: the action answers before the dialog closes (a close is a no). -->
          <button
            type="button"
            :class="
              buttonVariants({
                variant: options.destructive ? 'destructive' : 'default',
                size: 'touch',
              })
            "
            :data-variant="options.destructive ? 'destructive' : 'default'"
            data-testid="confirm-action"
            @click="settle(true)"
          >
            {{ options.confirmLabel }}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
