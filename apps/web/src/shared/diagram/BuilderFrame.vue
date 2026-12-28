<script setup lang="ts">
import { t } from '@/i18n'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ExpandIcon,
  LayoutGridIcon,
  LightbulbIcon,
  PlusIcon,
  Redo2Icon,
  ShrinkIcon,
  Undo2Icon,
} from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import EditorModeToggle from './EditorModeToggle.vue'
import type { BuilderHint, EditorMode } from './types'

/**
 * Common frame of the visual builders. One toolbar: what can be added, undo and redo and the
 * state on the left, how the definition is shown on the right. Below it the diagram or the list
 * with the inspector beside it, or the JSON text.
 */
defineProps<{
  issueCount: number
  canUndo: boolean
  canRedo: boolean
  readonly?: boolean
  /** The definition cannot be shown as blocks; only its JSON can be edited. */
  blocked?: boolean
  /** Nothing is defined yet, so there is nothing to call valid or not. */
  empty?: boolean
  /** Something is selected: the inspector opens beside (or below) the blocks. */
  inspecting?: boolean
  hints?: BuilderHint[]
}>()
const emit = defineEmits<{ undo: []; redo: []; tidy: []; resize: []; select: [id: string] }>()
const mode = defineModel<EditorMode>('mode', { required: true })

const root = ref<HTMLElement>()
const full = ref(false)
/** Room for the inspector beside the blocks. */
const wide = useMediaQuery('(min-width: 1024px)')
/** On narrow screens the list opens the selected block in place instead. */
const inline = computed(() => mode.value === 'list' && !wide.value)

// Full screen: the rest of the page can neither be reached nor scrolled meanwhile.
let covered: Element[] = []
function uncover() {
  for (const el of covered) el.removeAttribute('inert')
  covered = []
  document.documentElement.style.overflow = ''
}
watch(
  full,
  (on) => {
    uncover()
    if (on) {
      for (let el = root.value; el && el !== document.body; el = el.parentElement ?? undefined)
        for (const other of el.parentElement?.children ?? [])
          if (other !== el && !other.hasAttribute('inert')) covered.push(other)
      for (const el of covered) el.setAttribute('inert', '')
      document.documentElement.style.overflow = 'hidden'
    }
    emit('resize')
  },
  { flush: 'post' },
)
onBeforeUnmount(uncover)

function onEscape(e: KeyboardEvent) {
  if (!full.value || e.defaultPrevented) return
  full.value = false
}
defineExpose({ inline })
</script>

<template>
  <div
    ref="root"
    class="flex flex-col gap-3"
    :class="{ 'fixed inset-0 z-50 bg-background p-3 outline-none sm:p-4': full }"
    :data-full="full || undefined"
    :tabindex="full ? -1 : undefined"
    @keydown.esc="onEscape"
  >
    <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div
        v-if="!readonly"
        class="flex items-center gap-1"
        role="toolbar"
        :aria-label="t('diagram.edit')"
      >
        <DropdownMenu v-if="mode !== 'json' && !blocked">
          <DropdownMenuTrigger as-child>
            <Button variant="outline" class="mr-1"><PlusIcon /> {{ t('diagram.addBlock') }}</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent class="w-80 max-w-[calc(100vw-2rem)]">
            <slot name="palette" />
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon"
          :disabled="!canUndo"
          :aria-label="t('diagram.undo')"
          :title="t('diagram.undo')"
          @click="emit('undo')"
          ><Undo2Icon
        /></Button>
        <Button
          variant="ghost"
          size="icon"
          :disabled="!canRedo"
          :aria-label="t('diagram.redo')"
          :title="t('diagram.redo')"
          @click="emit('redo')"
          ><Redo2Icon
        /></Button>
      </div>
      <span
        v-if="!empty && (blocked || issueCount)"
        class="flex items-center gap-1.5 text-sm font-medium text-danger"
        role="status"
        data-testid="builder-status"
        ><CircleAlertIcon class="size-4" /> {{ t('diagram.errors', issueCount || 1) }}</span
      >
      <span
        v-else-if="!empty"
        class="flex items-center gap-1.5 text-sm text-success"
        role="status"
        data-testid="builder-status"
        ><CircleCheckIcon class="size-4" /> {{ t('diagram.valid') }}</span
      >
      <div class="ml-auto flex items-center gap-1">
        <Button
          v-if="mode === 'visual' && !blocked"
          variant="ghost"
          size="icon"
          :aria-label="t('diagram.tidy')"
          :title="t('diagram.tidy')"
          @click="emit('tidy')"
          ><LayoutGridIcon
        /></Button>
        <Button
          variant="ghost"
          size="icon"
          :aria-label="full ? t('diagram.exitFull') : t('diagram.full')"
          :title="full ? t('diagram.exitFull') : t('diagram.full')"
          @click="full = !full"
          ><ShrinkIcon v-if="full" /><ExpandIcon v-else
        /></Button>
        <EditorModeToggle v-model="mode" class="ml-1" />
      </div>
    </div>

    <div v-if="mode === 'json'" class="min-h-0 flex-1 overflow-y-auto">
      <slot name="json" />
    </div>
    <slot v-else-if="blocked" name="blocked" />
    <template v-else>
      <slot name="context" />
      <div
        class="grid min-h-0 gap-3"
        :class="{
          'lg:grid-cols-[minmax(0,1fr)_20rem]': inspecting,
          'flex-1 overflow-y-auto lg:grid-rows-[minmax(0,1fr)]': full,
        }"
      >
        <div
          class="min-w-0"
          :class="{ 'min-h-96': full, 'overflow-y-auto': full && mode === 'list' }"
        >
          <slot v-if="mode === 'visual'" name="diagram" />
          <slot v-else name="list" :inline="inline" />
        </div>
        <aside
          v-if="inspecting && !inline"
          class="overflow-y-auto rounded-xl border bg-card p-4"
          :class="full ? 'lg:h-full' : 'lg:max-h-[clamp(26rem,66vh,48rem)]'"
          :aria-label="t('diagram.inspector')"
        >
          <slot name="inspector" />
        </aside>
      </div>
      <ul v-if="hints?.length" class="flex flex-col gap-1 text-sm" data-testid="builder-hints">
        <li v-for="hint in hints" :key="hint.text" class="flex items-start gap-1.5">
          <LightbulbIcon class="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <button
            v-if="hint.block"
            type="button"
            class="text-left underline underline-offset-2 pointer-coarse:min-h-11"
            @click="emit('select', hint.block)"
          >
            {{ hint.text }}
          </button>
          <span v-else>{{ hint.text }}</span>
        </li>
      </ul>
      <slot name="footer" />
      <slot v-if="!inspecting && !readonly && mode === 'visual'" name="tips" />
    </template>
  </div>
</template>
