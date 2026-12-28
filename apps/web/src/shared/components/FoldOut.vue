<script setup lang="ts">
/**
 * Content that opens in place: its space unfolds and pushes what follows, instead of appearing
 * over it. Interactive from the first frame. Reduce Motion: it is there at once and fades in
 * (`j-fold` in main.css).
 */
defineProps<{ open: boolean }>()
</script>

<template>
  <Transition name="j-fold">
    <div v-if="open" class="j-fold">
      <div><slot /></div>
    </div>
  </Transition>
</template>
