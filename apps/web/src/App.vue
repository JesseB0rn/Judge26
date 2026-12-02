<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router'
import AppShell from '@/shared/components/AppShell.vue'
import ConfirmHost from '@/shared/components/ConfirmHost.vue'
import { useDocumentTitle } from '@/shared/composables/useDocumentTitle'
import { config } from '@/shared/config/env'

const route = useRoute()
// D1-08: the title names the page, e.g. "Planner · WRO Demo Final 2026 · Judge26".
useDocumentTitle(config.appName)
</script>

<template>
  <!-- TV mode has no navigation or administration controls (M6-T07). -->
  <RouterView v-if="route.meta.layout === 'bare'" />
  <AppShell v-else>
    <RouterView />
  </AppShell>
  <!-- D4-01: confirmations of actions that cannot be undone. -->
  <ConfirmHost />
</template>
