<script setup lang="ts">
import { t } from '@/i18n'
import type { EditorMode } from './types'

/** Segmented control: three views of the same definition. */
const mode = defineModel<EditorMode>({ required: true })
const modes: EditorMode[] = ['visual', 'list', 'json']
const label = (m: EditorMode) => (m === 'json' ? 'JSON' : t(`diagram.${m}`))

/** Radio group keys: the arrows choose, Tab enters and leaves. */
function onArrow(e: KeyboardEvent, step: number) {
  const next = modes[(modes.indexOf(mode.value) + step + modes.length) % modes.length]!
  mode.value = next
  const group = (e.currentTarget as HTMLElement).parentElement
  group?.querySelector<HTMLElement>(`[data-mode="${next}"]`)?.focus()
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-label="t('diagram.editor')"
    class="inline-flex shrink-0 rounded-lg bg-muted p-0.5"
  >
    <button
      v-for="m in modes"
      :key="m"
      type="button"
      role="radio"
      :data-mode="m"
      :aria-checked="mode === m"
      :tabindex="mode === m ? 0 : -1"
      class="h-7 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/70 pointer-coarse:h-10"
      :class="
        mode === m
          ? 'bg-background text-foreground shadow-sm dark:bg-input'
          : 'text-muted-foreground hover:text-foreground'
      "
      @click="mode = m"
      @keydown.right.prevent="onArrow($event, 1)"
      @keydown.left.prevent="onArrow($event, -1)"
    >
      {{ label(m) }}
    </button>
  </div>
</template>
