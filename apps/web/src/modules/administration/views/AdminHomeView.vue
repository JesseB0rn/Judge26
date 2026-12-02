<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ChevronRightIcon } from '@lucide/vue'
import { t } from '@/i18n'
import PageHeader from '@/shared/components/PageHeader.vue'
import { adminPages } from '@/shared/navigation'

/** The Admin tab's page (D2-01): the admin areas as a list, the same as the header's Admin menu. */
const pages = adminPages()
</script>

<template>
  <PageHeader :title="t('shell.adminHome.title')" :description="t('shell.adminHome.description')" />
  <ul class="divide-y rounded-xl border" data-testid="admin-pages">
    <li v-for="page in pages" :key="page.to">
      <RouterLink
        :to="page.to"
        class="flex min-h-12 items-center justify-between gap-4 px-4 text-sm font-medium hover:bg-muted"
      >
        {{ page.label }}
        <ChevronRightIcon class="size-4 text-muted-foreground" aria-hidden="true" />
      </RouterLink>
    </li>
  </ul>
</template>
