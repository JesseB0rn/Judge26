import { mount, flushPromises, type ComponentMountingOptions } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router'
import type { Component } from 'vue'
import { useSessionStore } from '@/shared/auth/session'
import type {
  CategoryRecord,
  TableRecord,
  EventRecord,
  GameRecord,
  RoundRecord,
  Role,
  RoleAssignmentRecord,
  TeamRecord,
  UserRecord,
} from '@/shared/types/records'

export function makeUser(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    id: 'user1',
    collectionId: '_pb_users_auth_',
    collectionName: 'users',
    created: '',
    updated: '',
    email: 'user@example.com',
    name: 'Test User',
    verified: true,
    avatar: '',
    ...overrides,
  }
}

export function makeRole(role: Role, event = ''): RoleAssignmentRecord {
  return {
    id: `${role}-${event}`,
    collectionId: 'ra',
    collectionName: 'role_assignments',
    created: '',
    updated: '',
    user: 'user1',
    role,
    event,
  }
}

/**
 * Mounts a component with a fresh Pinia store and an in-memory router.
 * `session` pre-populates the session store without touching PocketBase.
 */
export async function mountView<C extends Component>(
  component: C,
  options: {
    props?: ComponentMountingOptions<C>['props']
    session?: { user?: UserRecord | null; roles?: RoleAssignmentRecord[] }
    routes?: RouteRecordRaw[]
    path?: string
    /** Runs before mounting, e.g. to spy on session actions used in onMounted. */
    setup?: (session: ReturnType<typeof useSessionStore>) => void
  } = {},
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const session = useSessionStore()
  session.user = options.session?.user === undefined ? makeUser() : options.session.user
  session.roles = options.session?.roles ?? []
  options.setup?.(session)

  const stub = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: options.routes ?? [{ path: '/:any(.*)*', name: 'any', component: stub }],
  })
  // Named routes used by RouterLinks in views.
  for (const name of [
    'dashboard',
    'login',
    'event',
    'event-planner',
    'event-board',
    'event-print',
    'team',
    'team-new',
    'verify-email',
    'events',
    'category-scoring',
    'category-ranking',
    'category-ranking-report',
    'category-library',
    'judging',
    'judging-game',
    'judging-check',
    'judging-tables',
    'judging-checks',
    'review',
    'live',
    'live-event',
    'live-tv',
  ]) {
    if (!router.hasRoute(name))
      router.addRoute({ path: `/__${name}/:id?/:eventId?`, name, component: stub })
  }
  if (!router.hasRoute('score-preview'))
    router.addRoute({ path: '/__score-preview/:rule', name: 'score-preview', component: stub })
  await router.push(options.path ?? '/')
  await router.isReady()

  const wrapper = mount(component, {
    props: options.props as never,
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router, session }
}

/** Opens a dropdown menu by its button and chooses the item whose text starts with `item`. */
export async function chooseFromMenu(button: HTMLElement, item: string) {
  button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await flushPromises()
  const found = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((el) =>
    el.textContent?.trim().startsWith(item),
  )
  if (!found) throw new Error(`No menu item "${item}"`)
  found.click()
  await flushPromises()
}

const base = (id: string, collectionName: string) => ({
  id,
  collectionId: collectionName,
  collectionName,
  created: '2026-01-01 00:00:00.000Z',
  updated: '2026-01-01 00:00:00.000Z',
})

export function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    ...base('event1', 'events'),
    name: 'WRO Final',
    season: 2026,
    venue: 'Bern',
    description: '',
    status: 'published',
    registration_opens_at: '',
    registration_closes_at: '',
    ...overrides,
  }
}

export function makeCategory(overrides: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    ...base('cat1', 'categories'),
    event: 'event1',
    name: 'RoboMission Junior',
    code: 'RM-J',
    description: '',
    min_age: 11,
    max_age: 15,
    min_team_size: 2,
    max_team_size: 3,
    max_teams: 0,
    settings: null,
    ranking: null,
    source: '',
    ...overrides,
  }
}

export function makeTeam(overrides: Partial<TeamRecord> = {}): TeamRecord {
  return {
    ...base('team1', 'teams'),
    event: 'event1',
    category: 'cat1',
    name: 'Robo Rangers',
    organization: 'School',
    country: 'CH',
    coach: '',
    coach_name: 'Jane Doe',
    coach_email: 'contact@example.com',
    members: [
      { first_name: 'Ada', last_name: 'Lovelace', birth_year: 2013 },
      { first_name: 'Alan', last_name: 'Turing', birth_year: 2013 },
    ],
    status: 'approved',
    review_note: '',
    submitted_at: '',
    reviewed_at: '',
    reviewed_by: '',
    ...overrides,
  }
}

/** Dialogs render into a portal on document.body. */
export function body() {
  return document.body
}

export async function fill(selector: string, value: string) {
  const el = document.querySelector<HTMLInputElement>(selector)
  if (!el) throw new Error(`No element ${selector}`)
  el.value = value
  el.dispatchEvent(new Event('input'))
  el.dispatchEvent(new Event('change'))
  await flushPromises()
}

export function buttonByText(text: string, root: ParentNode = document.body) {
  const button = [...root.querySelectorAll('button')].find((b) =>
    b.textContent?.trim().includes(text),
  )
  if (!button) throw new Error(`No button "${text}"`)
  return button
}

export async function click(el: HTMLElement) {
  el.click()
  await flushPromises()
}

/** Opens a dropdown menu from its trigger, as the keyboard does. */
export async function openMenu(trigger: Element) {
  trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  await flushPromises()
}

export function menuItem(text: string) {
  const item = [...document.querySelectorAll<HTMLElement>('[role=menuitem]')].find((el) =>
    el.textContent?.includes(text),
  )
  if (!item) throw new Error(`No menu item "${text}"`)
  return item
}

/** The places in an event's navigation (M11-17), and the current one. */
export function eventNav(root: ParentNode = document.body) {
  const links = [...root.querySelectorAll<HTMLElement>('[data-testid=event-nav] [data-section]')]
  return {
    sections: links.map((l) => l.textContent!.trim()),
    current: links.find((l) => l.getAttribute('aria-current') === 'page')?.textContent?.trim(),
  }
}

export function makeRound(key: string, position = 1): RoundRecord {
  return {
    ...base(`round-${key}`, 'rounds'),
    category: 'cat1',
    key,
    name: `Round ${key.slice(1)}`,
    position,
    testing_minutes: 0,
    scoring_minutes: 15,
  }
}

export function makeGame(overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    ...base(`game-${Math.random().toString(36).slice(2)}`, 'games'),
    round: 'round-R1',
    team: 'team1',
    attempt: 1,
    status: 'completed',
    points: 0,
    time_ms: 0,
    ruleset: '',
    values: null,
    notes: '',
    table: '',
    sequence: 0,
    ...overrides,
  }
}

export function makeTable(overrides: Partial<TableRecord> = {}): TableRecord {
  return {
    ...base('table1', 'tables'),
    event: 'event1',
    name: 'Table 1',
    position: 0,
    active: true,
    categories: [],
    judges: [],
    ...overrides,
  }
}
