<script setup lang="ts">
import { haptic } from '@/shared/device'
import { timing } from '@/shared/motion'
import { nextTick, onBeforeUnmount, ref } from 'vue'

/**
 * The shell of a signature moment (E2-04, ANI-82 in docs/design-review/polish-review.md): a
 * full-screen Scoreboard Yellow card, one of the few places the app spends effort. A short
 * haptic tick on show; it says `done` by itself after `holdMs`, or at once on a tap or a key.
 * `done` says whether the person acted (a tap or Enter) or let it pass (time out or Escape).
 */
const props = withDefaults(defineProps<{ holdMs?: number; testid?: string }>(), {
  holdMs: 1600,
  testid: 'signature-moment',
})
const emit = defineEmits<{ done: [acted: boolean] }>()

const el = ref<HTMLElement>()
let finished = false
const timer = setTimeout(() => finish(false), props.holdMs)

// A tick, where the device has one (most phones; not iOS Safari). Silent otherwise.
haptic()

function finish(byAction: boolean) {
  if (finished) return
  finished = true
  clearTimeout(timer)
  emit('done', byAction)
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
  clearTimeout(timer)
  fadeOut()
})

/**
 * The moment stays until its owner removes it, usually by moving on to the next page. Only then
 * does it fade, as a picture of itself, so it uncovers that page and never the one it covered:
 * while a page is leaving, the picture waits for it.
 */
async function fadeOut() {
  const picture = el.value?.cloneNode(true)
  if (!(picture instanceof HTMLElement) || !picture.animate) return
  for (const node of [picture, ...picture.querySelectorAll('[data-testid], [role]')]) {
    node.removeAttribute('data-testid')
    node.removeAttribute('role')
  }
  picture.setAttribute('aria-hidden', 'true')
  picture.style.pointerEvents = 'none'
  document.body.append(picture)
  await nextTick()
  const pageLeaves = document.querySelector('.j-page-leave-active') !== null
  const fade = picture.animate([{ opacity: 1 }, { opacity: 0 }], {
    ...timing('slow'),
    delay: pageLeaves ? timing('fast').duration : 0,
  })
  fade.onfinish = fade.oncancel = () => picture.remove()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="j-moment" appear>
      <div
        ref="el"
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
