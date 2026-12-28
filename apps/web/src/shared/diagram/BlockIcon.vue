<script setup lang="ts">
import type { Component } from 'vue'
import type { Tone } from './types'
import './tones.css'

/** The icon of a kind of block: the same tile in the diagram, the list, menus and inspector. */
defineProps<{ icon: Component; tone: Tone }>()
</script>

<template>
  <span
    class="bd-tile inline-flex size-6 shrink-0 items-center justify-center rounded-md"
    :class="`bd-tone-${tone}`"
    aria-hidden="true"
    ><component :is="icon" class="size-4"
  /></span>
</template>

<style scoped>
.bd-tile {
  background: var(--tone);
}
/* `!important`: a focused menu item recolors everything inside it. */
.bd-tile :deep(svg) {
  color: var(--bd-on-tone) !important;
}
</style>
