import type { Component } from 'vue'
import type { RouteLocationNormalized, RouteLocationNormalizedLoaded } from 'vue-router'
import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ListChecksIcon,
  Settings2Icon,
  TrophyIcon,
} from '@lucide/vue'
import { devMailboxEnabled } from '@/modules/communication/devMailbox'
import { t } from '@/i18n'

/**
 * The app's top-level places (D2, docs/design-review/design-review.md): the work queues of the
 * signed-in role, then browsing, then administration. The header navigation and the phone tab
 * bar show the same places with the same current one, so they cannot disagree.
 */
export interface Place {
  key: 'judging' | 'review' | 'events' | 'live' | 'admin'
  to: string
  /** Label in the header navigation. */
  label: string
  /** Single-word label in the tab bar (HIG tab-bars.md: "Use single words whenever possible"). */
  tab: string
  icon: Component
  group: 'work' | 'browse' | 'admin'
}

export interface NavigationAccess {
  signedIn: boolean
  isJudge: boolean
  canReview: boolean
  isAdmin: boolean
}

export function places(a: NavigationAccess): Place[] {
  const list: (Place | false)[] = [
    a.signedIn &&
      a.isJudge && {
        key: 'judging',
        to: '/judging',
        label: t('shell.nav.judging'),
        tab: t('shell.tabs.judging'),
        icon: ClipboardCheckIcon,
        group: 'work',
      },
    a.signedIn &&
      a.canReview && {
        key: 'review',
        to: '/review',
        label: t('shell.nav.review'),
        tab: t('shell.tabs.review'),
        icon: ListChecksIcon,
        group: 'work',
      },
    a.signedIn && {
      key: 'events',
      to: '/events',
      label: t('shell.nav.events'),
      tab: t('shell.tabs.events'),
      icon: CalendarDaysIcon,
      group: 'browse',
    },
    {
      key: 'live',
      to: '/live',
      label: t('shell.nav.live'),
      tab: t('shell.tabs.live'),
      icon: TrophyIcon,
      group: 'browse',
    },
    a.signedIn &&
      a.isAdmin && {
        key: 'admin',
        to: '/admin',
        label: t('shell.nav.admin'),
        tab: t('shell.tabs.admin'),
        icon: Settings2Icon,
        group: 'admin',
      },
  ]
  return list.filter((p): p is Place => !!p)
}

/** The admin pages, in the Admin menu and on the Admin page. */
export function adminPages(): { to: string; label: string }[] {
  return [
    { to: '/admin/templates', label: t('shell.nav.templates') },
    { to: '/admin/categories', label: t('shell.nav.categories') },
    { to: '/admin/users', label: t('shell.nav.users') },
    { to: '/admin/emails', label: t('shell.nav.emails') },
    { to: '/admin/audit', label: t('shell.nav.audit') },
    { to: '/admin/monitoring', label: t('shell.nav.monitoring') },
    ...(devMailboxEnabled ? [{ to: '/dev/mailbox', label: t('shell.nav.mailbox') }] : []),
  ]
}

/**
 * The pages of an event are not children of /events in the router, but they are in the user's
 * mind (M11-19); the same for a game or robot check under Judging (D2-04).
 */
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

/** The place the route belongs to, by route prefix (D2-04, ANI-12). */
export function currentPlace(route: Pick<RouteLocationNormalizedLoaded, 'name' | 'path'>) {
  const path = route.path
  if (path === '/judging' || path.startsWith('/judging/')) return 'judging'
  if (path === '/review' || path.startsWith('/review/')) return 'review'
  if (path === '/events' || EVENT_PAGES.has(String(route.name))) return 'events'
  if (path === '/live' || path.startsWith('/live/')) return 'live'
  if (path === '/admin' || path.startsWith('/admin/') || path.startsWith('/dev/')) return 'admin'
  return undefined
}

/** Both pages show the event's header and navigation, which then stay in place. */
export function sharesEventFrame(to: RouteLocationNormalized, from: RouteLocationNormalized) {
  return !!to.meta.eventFrame && !!from.meta.eventFrame
}
