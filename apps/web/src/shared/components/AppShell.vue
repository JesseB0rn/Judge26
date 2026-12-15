<script setup lang="ts">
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
import AccountMenu from './AccountMenu.vue'
import MyDetailsDialog from './MyDetailsDialog.vue'
import AppTabBar from './AppTabBar.vue'
import { useRouteFocus } from '@/shared/composables/useRouteFocus'
import { adminPages, currentPlace, places } from '@/shared/navigation'
import { useReviewCount } from '@/shared/composables/useReviewCount'

const session = useSessionStore()
const router = useRouter()
const route = useRoute()

// Admin "view as" (M8-13, M8-15): the header button or Alt+Shift+V opens the switch; while
// switched, the same keys return to admin.
const viewAsOpen = ref(false)
/** M13-08: organization and country of the signed-in user. */
const detailsOpen = ref(false)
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
 * hit by accident. The same places as the phone tab bar (shared/navigation.ts).
 */
const signedIn = computed(() => session.isAuthenticated && session.isVerified)
const nav = computed(() =>
  places({
    signedIn: signedIn.value,
    isJudge: session.isJudge,
    canReview: session.canReview,
    isAdmin: session.isAdmin,
  }),
)
const work = computed(() => nav.value.filter((p) => p.group === 'work'))
const browse = computed(() => nav.value.filter((p) => p.group === 'browse'))
const admin = computed(() => (nav.value.some((p) => p.group === 'admin') ? adminPages() : []))
const current = computed(() => currentPlace(route))
// D2-04: the Review place carries the number of sheets waiting.
const { waiting } = useReviewCount(() => signedIn.value && session.canReview)
const badges = computed(() => ({ review: waiting.value }))

// D2-01: phones get a tab bar when signed in; a focused task (score sheet, robot check) has its
// own bottom bar and hides it, as a pushed detail view hides the tab bar on iOS.
const phoneTabs = computed(() => signedIn.value && nav.value.length > 1)
const tabBar = computed(() => phoneTabs.value && !route.meta.hideTabBar)

const linkClass =
  'inline-flex shrink-0 items-center rounded-md px-2.5 py-1.5 pointer-coarse:min-h-11 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground'
// D2-03 (ANI-11): the current place is Field Blue, the same in every navigation.
const currentClass = 'bg-primary/10 font-medium !text-primary hover:bg-primary/15'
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
      <div class="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-4 px-4">
        <!-- D5-01: for visitors the app's home is the live results. -->
        <RouterLink :to="signedIn ? '/' : '/live'" class="flex h-14 items-center font-semibold">{{
          config.appName
        }}</RouterLink>
        <!-- Phones, signed in: the places are in the tab bar instead (or a focused task's back). -->
        <nav
          class="min-w-0 items-center gap-1 overflow-x-auto"
          :class="phoneTabs || !signedIn ? 'hidden sm:flex' : 'flex'"
          :aria-label="t('shell.mainNavigation')"
          data-testid="main-nav"
        >
          <RouterLink
            v-for="place in work"
            :key="place.to"
            :to="place.to"
            :class="[linkClass, 'gap-1.5', current === place.key && currentClass]"
            :aria-current="current === place.key ? 'page' : undefined"
            >{{ place.label
            }}<span
              v-if="badges[place.key as 'review']"
              class="min-w-5 rounded-full bg-highlight px-1.5 text-center text-xs leading-5 font-semibold text-highlight-foreground tabular-nums"
              :data-badge="place.key"
              ><span aria-hidden="true">{{ badges[place.key as 'review'] }}</span
              ><span class="sr-only"
                >, {{ t('shell.reviewWaiting', badges[place.key as 'review']) }}</span
              ></span
            ></RouterLink
          >
          <span v-if="work.length" class="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
          <RouterLink
            v-for="place in browse"
            :key="place.to"
            :to="place.to"
            :class="[linkClass, current === place.key && currentClass]"
            :aria-current="current === place.key ? 'page' : undefined"
            >{{ place.label }}</RouterLink
          >
          <template v-if="admin.length">
            <span class="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
            <DropdownMenu>
              <DropdownMenuTrigger
                :class="[linkClass, 'gap-1', current === 'admin' && currentClass]"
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
          <span
            v-if="config.environment !== 'production'"
            class="rounded bg-warning-surface px-2 py-0.5 text-xs font-medium text-warning-ink"
          >
            {{ config.environment }}
          </span>
          <template v-if="session.isAuthenticated">
            <!-- D2-02: wide screens show these as buttons, narrower ones in the account menu. -->
            <div class="hidden items-center gap-2 lg:flex">
              <LanguageSwitcher />
              <Button
                v-if="session.canViewAs"
                variant="ghost"
                size="sm"
                data-testid="view-as-open"
                :title="t('shell.viewAs.hotkey')"
                @click="viewAsOpen = true"
                ><EyeIcon /> {{ t('shell.viewAs.open') }}</Button
              >
              <Button
                variant="ghost"
                size="sm"
                class="text-muted-foreground"
                data-testid="current-user"
                :title="t('shell.details.title')"
                @click="detailsOpen = true"
              >
                {{ session.user?.name || session.user?.email }}
              </Button>
              <Button variant="ghost" size="sm" @click="logout"
                ><LogOutIcon /> {{ t('shell.signOut') }}</Button
              >
            </div>
            <div class="lg:hidden">
              <AccountMenu
                @view-as="viewAsOpen = true"
                @sign-out="logout"
                @details="detailsOpen = true"
              />
            </div>
          </template>
          <template v-else>
            <LanguageSwitcher />
            <Button as-child variant="ghost" size="sm"
              ><RouterLink to="/login">{{ t('shell.signIn') }}</RouterLink></Button
            >
            <!-- Phones: registering starts from the sign-in page ("Create one"). -->
            <Button as-child size="sm" class="hidden sm:inline-flex"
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
      :class="tabBar && 'pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-8'"
    >
      <slot />
    </main>
    <ViewAsDialog v-if="session.canViewAs" v-model:open="viewAsOpen" :event-id="currentEvent" />
    <MyDetailsDialog v-if="session.isAuthenticated" v-model:open="detailsOpen" />
    <AppTabBar v-if="tabBar" :places="nav" :current="current" :badges="badges" />
    <!-- Toasts stay above the tab bar on phones. -->
    <Toaster
      rich-colors
      :mobile-offset="tabBar ? { bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' } : undefined"
    />
  </div>
</template>
