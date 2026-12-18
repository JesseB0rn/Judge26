import { withStandings } from './lib'
import { pb } from '@/shared/api/pocketbase'
import type { CategoryRecord, RankingSnapshotRecord } from '@/shared/types/records'
import type { PublicEvent, PublicEventSummary, PublicPreview, PublicRanking } from './types'

// --- Public API (no sign-in required) ---

export function listPublicEvents() {
  return pb.send<PublicEventSummary[]>('/api/public/events', { method: 'GET' })
}

export function getPublicEvent(id: string) {
  return pb.send<PublicEvent>(`/api/public/events/${id}`, { method: 'GET' })
}

export async function getPublicRanking(categoryId: string) {
  const ranking = await pb.send<PublicRanking>(`/api/public/categories/${categoryId}/ranking`, {
    method: 'GET',
  })
  return withStandings(ranking)
}

/** The active score sheet of a game rule with a public preview (nothing is saved). */
export function getPublicPreview(gameRuleId: string) {
  return pb.send<PublicPreview>(`/api/public/game-rules/${gameRuleId}/preview`, { method: 'GET' })
}

/** Current revision of an event's public data (0 if nothing was recorded yet). */
export async function getRevision(eventId: string): Promise<number> {
  const page = await pb.collection('live_revisions').getList(1, 1, {
    filter: pb.filter('event = {:event}', { event: eventId }),
  })
  return (page.items[0]?.revision as number | undefined) ?? 0
}

/** Realtime notification whenever the event's revision changes. Resolves to an unsubscribe. */
export async function subscribeRevision(eventId: string, callback: (revision: number) => void) {
  // Without server-sent events the caller falls back to polling.
  if (typeof EventSource === 'undefined') throw new Error('Realtime is not supported.')
  return pb.collection('live_revisions').subscribe(
    '*',
    (e) => {
      if (e.record.event === eventId) callback(e.record.revision as number)
    },
    { filter: pb.filter('event = {:event}', { event: eventId }) },
  )
}

// --- Publication (event managers, M6-10) ---

export function listEventSnapshots(eventId: string) {
  return pb.collection<RankingSnapshotRecord>('ranking_snapshots').getFullList({
    filter: pb.filter('category.event = {:event}', { event: eventId }),
    sort: '-created',
    fields: 'id,category,title,created,fingerprint',
  })
}

export function updatePublication(
  categoryId: string,
  data: { public_live?: boolean; published_snapshot?: string },
) {
  return pb.collection<CategoryRecord>('categories').update(categoryId, data)
}

/** Games of approved teams without a final result (M15-13, M15-21). */
export async function countOpenGames(scope: { category: string } | { event: string }) {
  const filter =
    'category' in scope
      ? pb.filter('round.category = {:id}', { id: scope.category })
      : pb.filter('round.category.event = {:id}', { id: scope.event })
  const page = await pb.collection('games').getList(1, 1, {
    filter: `${filter} && team.status = "approved" && status = "scheduled"`,
    fields: 'id',
  })
  return page.totalItems
}

// --- Share cards (E4-03) ---------------------------------------------------------

export interface ShareCardRecord {
  id: string
  collectionId: string
  collectionName: string
  event: string
  category: string
  image: string
  updated: string
}

/** The event's stored share cards; none while the event is not public. */
export function listShareCards(eventId: string) {
  return pb
    .collection('share_cards')
    .getFullList<ShareCardRecord>({ filter: pb.filter('event = {:e}', { e: eventId }) })
}

export function shareCardUrl(card: ShareCardRecord) {
  return pb.files.getURL(card, card.image)
}

export function uploadShareCard(eventId: string, category: string, image: Blob) {
  const form = new FormData()
  form.append('image', image, `${category || 'event'}.png`)
  if (category) form.append('category', category)
  return pb.send<{ id: string; category: string; image: string }>(
    `/api/events/${eventId}/share-cards`,
    { method: 'POST', body: form },
  )
}
