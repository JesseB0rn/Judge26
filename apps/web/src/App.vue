<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ConfigProvider } from 'reka-ui'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppShell from '@/shared/components/AppShell.vue'
import ConfirmHost from '@/shared/components/ConfirmHost.vue'
import { useDocumentTitle } from '@/shared/composables/useDocumentTitle'
import { config } from '@/shared/config/env'
import { sharesEventFrame } from '@/shared/navigation'
import { installZoom, zoom } from '@/shared/zoom'
import { useSessionStore } from '@/shared/auth/session'
import { loadAllLocales } from '@/i18n'

const route = useRoute()
// Between pages of an event only the content below its header and navigation fades (main.css).
const framed = ref(false)
const router = useRouter()
// A game or check opens out of its entry in the judge's list or the review queue, and closes back
// into it.
onBeforeUnmount(installZoom(router, ['judging', 'review'], ['judging-game', 'judging-check']))
onBeforeUnmount(
  router.afterEach((to, from) => {
    framed.value = sharesEventFrame(to, from)
  }),
)
// D1-08: the title names the page, e.g. "Planner · WRO Demo Final 2026 · Judge26".
useDocumentTitle(config.appName)

// Judges can switch languages offline (M5). Not for visitors: they rarely switch and are often on
// mobile data. After the page's own requests.
const session = useSessionStore()
let preload: ReturnType<typeof setTimeout> | undefined
watch(
  () => session.isAuthenticated,
  (signedIn) => {
    clearTimeout(preload)
    if (signedIn) preload = setTimeout(() => void loadAllLocales(), 2000)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(preload))
</script>

<template>
  <!-- An open menu or dialog hides the scrollbar; its space stays reserved (main.css). -->
  <ConfigProvider :scroll-body="{ padding: 0, margin: 0 }">
    <!-- TV mode has no navigation or administration controls (M6-T07). -->
    <RouterView v-if="route.meta.layout === 'bare'" />
    <AppShell v-else>
      <!--
      E1-02 (ANI-71): pages cross-fade. Keyed by the matched route record, so a change of
      parameters or query (another game, another tab) keeps the page instead of remounting it.
    -->
      <div :class="framed && 'j-framed'">
        <RouterView v-slot="{ Component, route: current }">
          <!-- While a page zooms, the browser animates; the pages change places at once. -->
          <Transition name="j-page" :mode="zoom ? undefined : 'out-in'" :css="!zoom">
            <div :key="current.matched.at(-1)?.path ?? current.path">
              <component :is="Component" />
            </div>
          </Transition>
        </RouterView>
      </div>
    </AppShell>
    <!-- D4-01: confirmations of actions that cannot be undone. -->
    <ConfirmHost />
  </ConfigProvider>
</template>
