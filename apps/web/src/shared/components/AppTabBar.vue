<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { t } from '@/i18n'
import type { Place } from '@/shared/navigation'

/**
 * The phone tab bar (D2-01, ANI-10): the role's top-level places at the bottom, in reach of a
 * thumb, each with an icon and a one-word label (HIG tab-bars.md: "Prefer a tab bar for
 * navigation"). Tabs only navigate; the current one is marked in Field Blue and with
 * aria-current. Shown below 640 px; wider screens keep the header navigation.
 */
defineProps<{ places: Place[]; current?: Place['key'] }>()
</script>

<template>
  <nav
    class="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:hidden print:hidden"
    :aria-label="t('shell.mainNavigation')"
    data-testid="tab-bar"
  >
    <ul class="mx-auto flex max-w-lg">
      <li v-for="place in places" :key="place.key" class="flex-1">
        <RouterLink
          :to="place.to"
          class="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium outline-none focus-visible:bg-muted"
          :class="place.key === current ? 'text-primary' : 'text-muted-foreground'"
          :aria-current="place.key === current ? 'page' : undefined"
          :data-tab="place.key"
        >
          <component
            :is="place.icon"
            class="size-6"
            :stroke-width="place.key === current ? 2.5 : 2"
            aria-hidden="true"
          />
          <span class="max-w-full truncate">{{ place.tab }}</span>
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>
