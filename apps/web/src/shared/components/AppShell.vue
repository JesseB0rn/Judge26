<script setup lang="ts">
import { devMailboxEnabled } from '@/modules/communication/devMailbox'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import { ChevronDownIcon, EyeIcon, LogOutIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Toaster } from '@/components/ui/sonner'
import { useSessionStore } from '@/shared/auth/session'
import { config } from '@/shared/config/env'
import { t } from '@/i18n'
import { isViewAsHotkey } from '@/shared/auth/viewAs'
import LanguageSwitcher from './LanguageSwitcher.vue'
import ViewAsBanner from './ViewAsBanner.vue'
import ViewAsDialog from './ViewAsDialog.vue'
import { useRouteFocus } from '@/shared/composables/useRouteFocus'

const session = useSessionStore()
const router = useRouter()
const route = useRoute()

// Admin "view as" (M8-13, M8-15): the header button or Alt+Shift+V opens the switch; while
// switched, the same keys return to admin.
const viewAsOpen = ref(false)
// D1-07: after navigating, focus goes to the new page's heading.
const main = ref<HTMLElement>()
useRouteFocus(() => main.value)
const banner = ref<InstanceType<typeof ViewAsBanner>>()
const currentEvent = computed(() =>
  route.name === 'event' && typeof route.params.id === 'string' ? route.params.id : undefined,
)
function onKey(e: KeyboardEvent) {
  if (!isViewAsHotkey(e)) return
  if (session.viewAs) {
    e.preventDefault()
    void banner.value?.exit()
  } else if (session.canViewAs) {
    e.preventDefault()
    viewAsOpen.value = true
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

async function logout() {
  session.logout()
  await router.push({ name: 'login' })
}

/**
 * Main navigation, ordered by what is urgent on competition day: the work queues of the
 * signed-in role first, then browsing, then the admin setup pages, set apart so they are not
 * hit by accident.
 */
const work = computed(() => {
  if (!session.isAuthenticated || !session.isVerified) return []
  return [
    session.isJudge && { to: '/judging', label: t('shell.nav.judging') },
    session.canReview && { to: '/review', label: t('shell.nav.review') },
  ].filter((l): l is { to: string; label: string } => !!l)
})
const browse = computed(() => {
  const signedIn = session.isAuthenticated && session.isVerified
  return [
    ...(signedIn ? [{ to: '/events', label: t('shell.nav.events') }] : []),
    { to: '/live', label: t('shell.nav.live') },
  ]
})
const admin = computed(() =>
  session.isAuthenticated && session.isVerified && session.isAdmin
    ? [
        { to: '/admin/templates', label: t('shell.nav.templates') },
        { to: '/admin/categories', label: t('shell.nav.categories') },
        { to: '/admin/users', label: t('shell.nav.users') },
        { to: '/admin/emails', label: t('shell.nav.emails') },
        { to: '/admin/audit', label: t('shell.nav.audit') },
        { to: '/admin/monitoring', label: t('shell.nav.monitoring') },
        ...(devMailboxEnabled ? [{ to: '/dev/mailbox', label: t('shell.nav.mailbox') }] : []),
      ]
    : [],
)

// M11-19: the pages of an event are not children of /events in the router, but they are in
// the user's mind; Events stays current on all of them.
const EVENT_PAGES = new Set([
  'event',
  'event-planner',
  'event-print',
  'category-ranking',
  'category-ranking-report',
  'category-scoring',
  'team',
  'team-new',
])
const inEvent = computed(() => EVENT_PAGES.has(String(route.name)))
// M11-20: the admin pages share one menu; its button is current on any of them.
const inAdmin = computed(() => admin.value.some((l) => route.path.startsWith(l.to)))

const linkClass =
  'inline-flex shrink-0 items-center rounded-md px-2.5 py-1.5 pointer-coarse:min-h-11 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground'
const workClass = 'font-semibold text-foreground'
const activeClass = '!bg-foreground !text-background font-medium'
</script>

<template>
  <div class="flex min-h-svh flex-col">
    <!-- D1-07: the first Tab offers a way past the navigation. -->
    <a
      href="#main"
      class="sr-only z-50 rounded-md bg-background text-sm font-medium shadow-md ring-2 ring-ring focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
      >{{ t('shell.skipToContent') }}</a
    >
    <ViewAsBanner ref="banner" />
    <header class="border-b print:hidden">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-4 sm:flex-nowrap">
        <RouterLink to="/" class="flex h-14 items-center font-semibold">{{
          config.appName
        }}</RouterLink>
        <!-- On phones the navigation gets its own scrollable row instead of overflowing. -->
        <nav
          class="order-last -mx-4 flex w-[calc(100%+2rem)] min-w-0 items-center gap-1 overflow-x-auto border-t px-4 py-2 sm:order-none sm:mx-0 sm:w-auto sm:border-t-0 sm:px-0"
          :aria-label="t('shell.mainNavigation')"
        >
          <RouterLink
            v-for="link in work"
            :key="link.to"
            :to="link.to"
            :class="[linkClass, workClass]"
            :active-class="activeClass"
            >{{ link.label }}</RouterLink
          >
          <span v-if="work.length" class="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
          <RouterLink
            v-for="link in browse"
            :key="link.to"
            :to="link.to"
            :class="[linkClass, link.to === '/events' && inEvent && activeClass]"
            :active-class="activeClass"
            >{{ link.label }}</RouterLink
          >
          <template v-if="admin.length">
            <span class="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
            <DropdownMenu>
              <DropdownMenuTrigger
                :class="[linkClass, 'inline-flex items-center gap-1', inAdmin && activeClass]"
                data-testid="admin-menu"
                >{{ t('shell.nav.admin') }} <ChevronDownIcon class="size-3.5" aria-hidden="true"
              /></DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem v-for="link in admin" :key="link.to" as-child>
                  <RouterLink :to="link.to">{{ link.label }}</RouterLink>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </template>
        </nav>
        <div class="ml-auto flex h-14 items-center gap-2">
          <LanguageSwitcher />
          <span
            v-if="config.environment !== 'production'"
            class="rounded bg-warning-surface px-2 py-0.5 text-xs font-medium text-warning-ink"
          >
            {{ config.environment }}
          </span>
          <template v-if="session.isAuthenticated">
            <Button
              v-if="session.canViewAs"
              variant="ghost"
              size="sm"
              data-testid="view-as-open"
              :title="t('shell.viewAs.hotkey')"
              @click="viewAsOpen = true"
              ><EyeIcon />
              <span class="hidden md:inline">{{ t('shell.viewAs.open') }}</span></Button
            >
            <span class="hidden text-sm text-muted-foreground lg:inline" data-testid="current-user">
              {{ session.user?.name || session.user?.email }}
            </span>
            <Button variant="ghost" size="sm" @click="logout"
              ><LogOutIcon /> {{ t('shell.signOut') }}</Button
            >
          </template>
          <template v-else>
            <Button as-child variant="ghost" size="sm"
              ><RouterLink to="/login">{{ t('shell.signIn') }}</RouterLink></Button
            >
            <Button as-child size="sm"
              ><RouterLink to="/register">{{ t('shell.register') }}</RouterLink></Button
            >
          </template>
        </div>
      </div>
    </header>
    <main
      id="main"
      ref="main"
      tabindex="-1"
      class="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none print:max-w-none print:p-0"
    >
      <slot />
    </main>
    <ViewAsDialog v-if="session.canViewAs" v-model:open="viewAsOpen" :event-id="currentEvent" />
    <Toaster rich-colors />
  </div>
</template>
