<script setup lang="ts">
import type { TabsListProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import type { TabsListVariants } from '.'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import { injectTabsRootContext, TabsList } from 'reka-ui'
import SegmentThumb from '@/shared/components/SegmentThumb.vue'
import { tabsListVariants } from '.'

const props = withDefaults(
  defineProps<
    TabsListProps & {
      class?: HTMLAttributes['class']
      variant?: TabsListVariants['variant']
    }
  >(),
  {
    variant: 'default',
  },
)

const delegatedProps = reactiveOmit(props, 'class', 'variant')
const root = injectTabsRootContext()
</script>

<template>
  <TabsList
    data-slot="tabs-list"
    :data-variant="variant"
    v-bind="delegatedProps"
    :class="cn('relative isolate', tabsListVariants({ variant }), props.class)"
  >
    <SegmentThumb
      v-if="variant === 'default'"
      :current="root.modelValue.value"
      class="inset-y-0.75 rounded-md border border-transparent bg-background shadow-sm dark:border-input dark:bg-input/30"
    />
    <slot />
  </TabsList>
</template>
