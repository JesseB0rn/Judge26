import { toRaw } from 'vue'
import { useSessionStore } from '@/shared/auth/session'
import type { EventRecord } from '@/shared/types/records'

/**
 * What the event frame showed last. Each page of an event renders its own frame; knowing the
 * event from the first moment, the next page shows the same header and navigation in the same
 * place instead of dropping them while it loads. Only for display: pages still load the event.
 */
let shown: { user: string; event: EventRecord } | undefined
/** The event of each category listed so far: a category's address does not name its event. */
const categoryEvents = new Map<string, string>()

const viewer = () => useSessionStore().user?.id ?? ''

export function rememberEvent(event: EventRecord) {
  shown = { user: viewer(), event: toRaw(event) }
}

export function recallEvent(id: string | undefined): EventRecord | undefined {
  return id && shown?.event.id === id && shown.user === viewer() ? shown.event : undefined
}

export function rememberCategories(categories: { id: string; event: string }[]) {
  for (const c of categories) if (c.event) categoryEvents.set(c.id, c.event)
}

export function recallCategoryEvent(categoryId: string): EventRecord | undefined {
  return recallEvent(categoryEvents.get(categoryId))
}
