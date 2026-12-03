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
    <!--
      E1-02 (ANI-71): pages cross-fade. Keyed by the matched route record, so a change of
      parameters or query (another game, another tab) keeps the page instead of remounting it.
    -->
    <RouterView v-slot="{ Component, route: current }">
      <Transition name="j-page" mode="out-in">
        <div :key="current.matched.at(-1)?.path ?? current.path">
          <component :is="Component" />
        </div>
      </Transition>
    </RouterView>
  </AppShell>
  <!-- D4-01: confirmations of actions that cannot be undone. -->
  <ConfirmHost />
</template>
