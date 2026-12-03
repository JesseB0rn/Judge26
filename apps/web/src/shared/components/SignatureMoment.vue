<script setup lang="ts">
import { haptic } from '@/shared/device'
import { onBeforeUnmount, ref } from 'vue'

/**
 * The shell of a signature moment (E2-04, ANI-82 in docs/design-review/POLISH-ROADMAP.md): a
 * full-screen Scoreboard Yellow card, one of the few places the app spends effort. A short
 * haptic tick on show; it hands over by itself after `holdMs`, or at once on a tap or a key.
 * `done` says whether the person acted (a tap or Enter) or let it pass (time out or Escape).
 */
const props = withDefaults(defineProps<{ holdMs?: number; testid?: string }>(), {
  holdMs: 1600,
  testid: 'signature-moment',
})
const emit = defineEmits<{ done: [acted: boolean] }>()

/** The fade out takes --motion-base (200 ms); after this the hand-over happens regardless. */
const LEAVE_MAX_MS = 400
const shown = ref(true)
let acted = false
let finished = false
let handedOver = false
let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => finish(false), props.holdMs)

// A tick, where the device has one (most phones; not iOS Safari). Silent otherwise.
haptic()

function finish(byAction: boolean) {
  if (finished) return
  finished = true
  acted = byAction
  if (timer) clearTimeout(timer)
  shown.value = false
  // A background tab may never fire transitionend; the hand-over must not wait for it.
  timer = setTimeout(handOver, LEAVE_MAX_MS)
}
function handOver() {
  if (handedOver) return
  handedOver = true
  if (timer) clearTimeout(timer)
  emit('done', acted)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
    e.preventDefault()
    finish(e.key !== 'Escape')
  }
}
window.addEventListener('keydown', onKey)
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  if (timer) clearTimeout(timer)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="j-moment" appear @after-leave="handOver">
      <div
        v-if="shown"
        class="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-6 bg-highlight p-8 text-center text-highlight-foreground select-none"
        role="status"
        :data-testid="testid"
        @click="finish(true)"
      >
        <div class="j-moment-card flex max-w-full flex-col items-center gap-4">
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
