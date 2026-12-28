<script setup lang="ts">
import { onBeforeUnmount, ref, useId } from 'vue'
import { useSlidingHighlight } from '@/shared/composables/useSlidingHighlight'
import { forgetHighlight } from '@/shared/slidingHighlight'

/**
 * The thumb of a segmented control: it slides behind the chosen segment, which carries
 * `data-current`. The control is the parent element, positioned (`relative isolate`).
 */
const props = defineProps<{ current: unknown }>()
const id = useId()
const el = ref<HTMLElement>()

useSlidingHighlight({
  name: () => `segments-${id}`,
  row: () => el.value?.parentElement ?? undefined,
  highlight: () => el.value,
  current: () => props.current,
})
onBeforeUnmount(() => forgetHighlight(`segments-${id}`))
</script>

<template>
  <span ref="el" class="pointer-events-none absolute -z-10" aria-hidden="true" />
</template>
