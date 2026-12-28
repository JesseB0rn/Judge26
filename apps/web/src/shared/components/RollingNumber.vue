<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/**
 * A number that rolls when it changes: up when it grows, down when it shrinks, and only the
 * digits that changed. The outgoing digits are drawn by CSS (`j-roll` in main.css), so the text
 * is the new value at once, for screen readers and tests. Reduce Motion: the digits fade.
 */
const props = defineProps<{ value: string | number }>()

const text = computed(() => String(props.value))
const old = ref('')
const kept = ref(0)
const direction = ref<'up' | 'down'>('up')
/** Counts changes: a new key restarts the animation, also in the middle of one. */
const change = ref(0)

watch(text, (to, from) => {
  // Digits keep their place only between numbers of the same length: 10 → 15, not 5 → 10.
  let same = 0
  if (to.length === from.length) while (same < to.length && to[same] === from[same]) same++
  kept.value = same
  old.value = from.slice(same)
  direction.value = Number(to) < Number(from) ? 'down' : 'up'
  change.value++
})
</script>

<template>
  <span class="inline-flex whitespace-pre"
    ><span v-if="kept">{{ text.slice(0, kept) }}</span
    ><span
      :key="change"
      :class="change ? ['j-roll', `j-roll-${direction}`] : undefined"
      :data-old="old"
      ><span>{{ text.slice(kept) }}</span></span
    ></span
  >
</template>
