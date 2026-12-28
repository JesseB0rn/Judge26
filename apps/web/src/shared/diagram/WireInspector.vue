<script setup lang="ts">
import { t } from '@/i18n'
import { ArrowDownIcon, UnlinkIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import type { DiagramNode, DiagramWire } from './types'

/** The selected connection: what it joins and, by button too, how to remove it. */
defineProps<{ wire: DiagramWire; nodes: DiagramNode[]; removable?: boolean; note?: string }>()
const emit = defineEmits<{ remove: []; select: [id: string] }>()
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="wire-inspector">
    <div>
      <p class="text-sm text-muted-foreground">
        {{ wire.port === 'enable' ? t('diagram.condition') : t('diagram.connection') }}
      </p>
      <template v-for="(id, i) in [wire.from, wire.to]" :key="i">
        <ArrowDownIcon
          v-if="i"
          class="my-0.5 ml-2 size-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Button variant="ghost" class="-ml-1 px-2 font-semibold" @click="emit('select', id)">{{
          nodes.find((n) => n.id === id)?.title
        }}</Button>
      </template>
    </div>
    <p v-if="note" class="text-sm text-muted-foreground">{{ note }}</p>
    <Button v-if="removable" variant="outline" class="self-start" @click="emit('remove')"
      ><UnlinkIcon /> {{ t('diagram.removeConnection') }}</Button
    >
  </div>
</template>
