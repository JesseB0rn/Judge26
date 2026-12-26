<script setup lang="ts">
import { t } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, type RouteLocationRaw } from 'vue-router'
import { ArrowUpRightIcon, ChevronDownIcon, ChevronsUpDownIcon } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSessionStore } from '@/shared/auth/session'
import { useSlidingHighlight } from '@/shared/composables/useSlidingHighlight'
import { forgetHighlight, keepScroll, lastScroll } from '@/shared/slidingHighlight'
import type { EventRecord } from '@/shared/types/records'
import { eventAccess, eventSections, type EventGroup, type EventSection } from '../nav'

/**
 * Places of an event (M11-17): one row of links in four groups, the same on every page of the
 * event frame. Sections that are tabs of the event page and sections that are their own page
 * (planner, print center) look and behave alike.
 */
const props = defineProps<{ event: EventRecord; section: EventSection }>()
const session = useSessionStore()

const access = computed(() => eventAccess(session, props.event.id, props.event.status))
const groups = computed(() => eventSections(access.value))

// Leaving for another page of the event, this navigation already points there while its page
// fades out; the next page's navigation takes over.
const route = useRoute()
const home = route.name
const shown = computed<EventSection>(() => {
  if (route.name === home) return props.section
  let next: unknown
  if (route.name === 'event') next = route.query.tab || undefined
  else if (route.name === 'event-planner') next = 'planner'
  else if (route.name === 'event-print') next = 'print'
  else if (route.meta.eventFrame) next = 'categories'
  const known = groups.value.flatMap((g) => g.sections)
  return known.find((key) => key === next) ?? props.section
})

function target(key: EventSection): RouteLocationRaw {
  const params = { id: props.event.id }
  if (key === 'planner') return { name: 'event-planner', params }
  if (key === 'print') return { name: 'event-print', params }
  return { name: 'event', params, query: { tab: key } }
}
/** E3-05: group names, as headings in the phone menu and for screen readers. */
const groupLabel = (name: EventGroup) => t(`events.nav.groups.${name}`)
function label(key: EventSection): string {
  if (key === 'setup') return t('templates.setup.title')
  if (key === 'planner')
    return access.value.canManage && access.value.status !== 'archived'
      ? t('events.detail.planner')
      : t('events.tabs.schedule')
  if (key === 'print') return t('events.nav.print')
  return t(`events.tabs.${key}`)
}

interface Outbound {
  key: string
  to: RouteLocationRaw
  label: string
}
const outbound = computed(() => {
  const a = access.value
  const links: Outbound[] = []
  if (a.canReview && a.status !== 'archived')
    links.push({
      key: 'review',
      to: { name: 'review', query: { event: props.event.id } },
      label: t('events.detail.reviewScores'),
    })
  if (a.status !== 'draft')
    links.push({
      key: 'live',
      to: { name: 'live-event', params: { id: props.event.id } },
      label: t('shell.nav.live'),
    })
  return links
})

// On narrow screens the row scrolls; keep the current place in view.
const row = ref<HTMLElement>()
async function revealCurrent() {
  await nextTick()
  const el = row.value?.querySelector<HTMLElement>('[aria-current="page"]')
  el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

// The line under the current place slides there from the previous one, across pages.
const sliver = ref<HTMLElement>()
const highlightName = () => `event-${props.event.id}`
onMounted(() => {
  if (row.value) row.value.scrollLeft = lastScroll(highlightName())
})
useSlidingHighlight({
  name: highlightName,
  row: () => row.value,
  highlight: () => sliver.value,
  current: () => shown.value,
})
watch(shown, revealCurrent, { flush: 'post' })

// D2-05 (ANI-13): when the row scrolls, its edges fade so the hidden places are not a secret.
const fade = ref({ start: false, end: false })
function measure() {
  const el = row.value
  if (!el) return
  keepScroll(highlightName(), el.scrollLeft)
  fade.value = {
    start: el.scrollLeft > 1,
    end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
  }
}
let observer: ResizeObserver | undefined
onMounted(() => {
  void revealCurrent().then(measure)
  if (typeof ResizeObserver !== 'undefined' && row.value) {
    observer = new ResizeObserver(measure)
    observer.observe(row.value)
  }
})
onBeforeUnmount(() => {
  observer?.disconnect()
  // Leaving the event: coming back later is not a move from place to place.
  if (!route.meta.eventFrame) forgetHighlight(highlightName())
})
const mask = computed(() => {
  const { start, end } = fade.value
  if (!start && !end) return undefined
  const from = start ? 'transparent, black 2rem' : 'black, black'
  const to = end ? 'black calc(100% - 3rem), transparent' : 'black'
  return `linear-gradient(to right, ${from}, ${to})`
})
const currentLabel = computed(() => label(shown.value))

const linkClass =
  'inline-flex h-10 pointer-coarse:h-11 shrink-0 items-center gap-1 border-b-2 border-transparent px-2.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
// D2-03: the current place is Field Blue, as in the main navigation. The line is the sliver.
const currentClass = 'font-medium !text-primary'
</script>

<template>
  <nav
    :aria-label="t('events.nav.label')"
    data-testid="event-nav"
    data-event-frame
    class="mb-6 print:hidden sm:border-b"
  >
    <!-- Phones (D2-05): one button names the current section and opens the list of all. -->
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <Button
          variant="outline"
          class="mb-3 w-full justify-between sm:hidden"
          data-testid="event-section-picker"
        >
          <span class="truncate"
            ><span class="text-muted-foreground">{{ t('events.nav.section') }}:</span>
            {{ currentLabel }}</span
          >
          <ChevronsUpDownIcon class="text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" class="w-[var(--reka-dropdown-menu-trigger-width)]">
        <template v-for="(group, gi) in groups" :key="group.name">
          <DropdownMenuSeparator v-if="gi" />
          <DropdownMenuLabel
            v-if="group.name !== 'overview'"
            class="text-xs text-muted-foreground"
            >{{ groupLabel(group.name) }}</DropdownMenuLabel
          >
          <DropdownMenuItem v-for="key in group.sections" :key="key" as-child>
            <RouterLink
              :to="target(key)"
              :aria-current="key === shown ? 'page' : undefined"
              :class="key === shown && 'font-medium text-primary'"
              >{{ label(key) }}</RouterLink
            >
          </DropdownMenuItem>
        </template>
        <template v-if="outbound.length">
          <DropdownMenuSeparator />
          <DropdownMenuItem v-for="link in outbound" :key="link.key" as-child>
            <RouterLink :to="link.to"
              >{{ link.label }}
              <ArrowUpRightIcon class="ml-auto text-muted-foreground" aria-hidden="true"
            /></RouterLink>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenu>
    <div
      ref="row"
      class="relative -mb-px hidden items-center overflow-x-auto sm:flex"
      :style="mask && { maskImage: mask, WebkitMaskImage: mask }"
      @scroll.passive="measure"
    >
      <template v-for="(group, gi) in groups" :key="group.name">
        <span v-if="gi" class="mx-1.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <span role="group" :aria-label="groupLabel(group.name)" class="contents">
          <RouterLink
            v-for="key in group.sections"
            :key="key"
            :to="target(key)"
            :data-section="key"
            :data-current="key === shown ? '' : undefined"
            :aria-current="key === shown ? 'page' : undefined"
            :class="[linkClass, key === shown && currentClass]"
            ><span class="j-steady-label" :data-label="label(key)">{{
              label(key)
            }}</span></RouterLink
          >
        </span>
      </template>
      <span
        ref="sliver"
        class="pointer-events-none absolute bottom-0 h-0.5 w-0 bg-primary forced-colors:bg-[Highlight]"
        data-testid="event-nav-sliver"
        aria-hidden="true"
      />
      <span class="min-w-4 flex-1" aria-hidden="true" />
      <!-- E3-05 (ANI-83): the places outside the event are one action, so the row fits. -->
      <DropdownMenu v-if="outbound.length">
        <DropdownMenuTrigger :class="linkClass" data-testid="event-outbound">
          {{ t('events.nav.open') }} <ChevronDownIcon class="size-3.5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem v-for="link in outbound" :key="link.key" as-child>
            <RouterLink :to="link.to" :data-outbound="link.key"
              >{{ link.label }}
              <ArrowUpRightIcon class="ml-auto text-muted-foreground" aria-hidden="true"
            /></RouterLink>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </nav>
</template>
