<script setup lang="ts">
import { computed } from 'vue'
import { CircleAlertIcon } from '@lucide/vue'
import BlockIcon from './BlockIcon.vue'
import type { DiagramNode, OutlineRow } from './types'

/**
 * The same blocks as an indented list: readable on a phone, by keyboard and with a screen
 * reader. The `details` slot opens the selected block in place, where there is no room for an
 * inspector beside the list.
 */
const props = defineProps<{
  nodes: DiagramNode[]
  rows: OutlineRow[]
  selected?: string | null
  readonly?: boolean
}>()
const emit = defineEmits<{ select: [id: string | null]; delete: [id: string] }>()

const items = computed(() => {
  const byId = new Map(props.nodes.map((n) => [n.id, n]))
  return props.rows.flatMap((row) => {
    const node = byId.get(row.id)
    return node ? [{ row, node }] : []
  })
})

function onDelete(id: string) {
  if (!props.readonly) emit('delete', id)
}
</script>

<template>
  <ul class="overflow-hidden rounded-xl border bg-card" data-testid="block-list">
    <template v-for="({ row, node }, i) in items" :key="row.id">
      <li
        v-if="row.section"
        class="bg-muted px-3 py-1.5 text-sm font-semibold text-muted-foreground"
        :class="{ 'border-t': i }"
      >
        {{ row.section }}
      </li>
      <li :class="{ 'border-t': i || row.section }">
        <button
          type="button"
          class="flex min-h-14 w-full items-center gap-3 py-2 pr-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/70 focus-visible:ring-inset"
          :class="{
            'bg-primary/10 hover:bg-primary/10': selected === row.id,
            'opacity-60': node.inactive,
          }"
          :style="{ paddingLeft: `${0.75 + row.depth * 1.25}rem` }"
          :aria-pressed="selected === row.id"
          :data-row="row.id"
          @click="emit('select', selected === row.id ? null : row.id)"
          @keydown.delete.prevent="onDelete(row.id)"
        >
          <BlockIcon :icon="node.icon" :tone="node.tone" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="font-medium">{{ node.title }}</span>
            <span class="text-sm text-muted-foreground">{{
              [node.subtitle, ...(node.badges ?? [])].filter(Boolean).join(' · ')
            }}</span>
            <span v-for="line in row.details" :key="line" class="text-sm">{{ line }}</span>
            <span v-for="e in node.errors" :key="e" class="text-sm text-danger">{{ e }}</span>
          </span>
          <span
            v-if="node.probe"
            class="shrink-0 rounded-full bg-highlight px-2 py-0.5 text-sm font-semibold text-highlight-foreground tabular-nums"
            >{{ node.probe }}</span
          >
          <CircleAlertIcon
            v-if="node.errors?.length"
            class="size-5 shrink-0 text-danger"
            aria-hidden="true"
          />
        </button>
        <div v-if="selected === row.id && $slots.details" class="border-t p-4">
          <slot name="details" />
        </div>
      </li>
    </template>
  </ul>
</template>
