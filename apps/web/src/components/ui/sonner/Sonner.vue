<script lang="ts" setup>
import type { ToasterProps } from 'vue-sonner'

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from '@lucide/vue'
import { Toaster as Sonner } from 'vue-sonner'
// Placing, stacking and swiping; the look is `j-snack` in main.css.
import 'vue-sonner/style.css'

const props = defineProps<ToasterProps>()
</script>

<template>
  <Sonner v-bind="props" class="j-snacks" :toast-options="{ class: 'j-snack', ...toastOptions }">
    <template #success-icon><CircleCheckIcon /></template>
    <template #info-icon><InfoIcon /></template>
    <template #warning-icon><TriangleAlertIcon /></template>
    <template #error-icon><OctagonXIcon /></template>
    <template #loading-icon><Loader2Icon class="animate-spin" /></template>
    <template #close-icon><XIcon /></template>
  </Sonner>
</template>
