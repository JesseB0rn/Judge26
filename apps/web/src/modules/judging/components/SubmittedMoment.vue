<script setup lang="ts">
import { t } from '@/i18n'
import { onBeforeUnmount, ref, watch } from 'vue'
import { CheckIcon } from '@lucide/vue'

/**
 * "Submitted" (E2-04, ANI-82 in docs/design-review/POLISH-ROADMAP.md): one of the few moments
 * the app spends effort on. The score total, in Scoreboard Yellow, fills the screen with the
 * team's name; a short haptic tick confirms it in the hand. It hands over by itself after
 * HOLD_MS (the next game is then marked on the list), or at once on a tap or a key.
 */
const props = defineProps<{ team: string; total: number | null }>()
const emit = defineEmits<{ done: [] }>()

const HOLD_MS = 1600
/** The fade out takes --motion-base (200 ms); after this the hand-over happens regardless. */
const LEAVE_MAX_MS = 400
const shown = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let finished = false
let handedOver = false

function done() {
  if (finished) return
  finished = true
  if (timer) clearTimeout(timer)
  shown.value = false
  // A background tab may never fire transitionend; the hand-over must not wait for it.
  timer = setTimeout(handOver, LEAVE_MAX_MS)
}
function handOver() {
  if (handedOver) return
  handedOver = true
  if (timer) clearTimeout(timer)
  emit('done')
}

watch(
  () => props.team,
  () => {
    shown.value = true
    finished = false
    handedOver = false
    // A tick, where the device has one (most phones; not iOS Safari). Silent otherwise.
    navigator.vibrate?.(18)
    timer = setTimeout(done, HOLD_MS)
  },
  { immediate: true },
)

function onKey(e: KeyboardEvent) {
  if (['Enter', ' ', 'Escape'].includes(e.key)) {
    e.preventDefault()
    done()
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
        data-testid="submitted-moment"
        @click="done"
      >
        <div class="j-moment-card flex flex-col items-center gap-4">
          <span
            class="flex size-16 items-center justify-center rounded-full bg-highlight-foreground text-highlight"
            aria-hidden="true"
          >
            <CheckIcon class="size-9" :stroke-width="3" />
          </span>
          <p class="text-sm font-semibold tracking-wider uppercase">
            {{ t('judging.sheet.total') }}
          </p>
          <p
            class="display-number text-[clamp(5rem,28vw,10rem)] font-bold"
            data-testid="moment-total"
          >
            {{ total ?? '–' }}
          </p>
          <p class="max-w-full text-2xl font-semibold break-words" data-testid="moment-team">
            {{ team }}
          </p>
          <p class="text-lg font-medium">{{ t('judging.state.submitted') }}</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
