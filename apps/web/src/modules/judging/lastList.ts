import { ref } from 'vue'
import { haptic } from '@/shared/device'
import type { Assignment, SheetStatus, TablePartsCheck } from './types'

/**
 * The judge dashboard or review queue as it was last on screen, in memory only. A sheet opened
 * from it shows its header at once, and "back" finds the list in place instead of a placeholder;
 * both then load as usual.
 */
interface LastList {
  user: string
  /** Whose games they are: a dashboard's device copy, or `reviewKey` of an event. */
  key: string
  rows: Assignment[]
  parts?: TablePartsCheck[]
}
let last: LastList | undefined

export const rememberList = (list: LastList) => {
  last = list
}
export const lastList = (user: string, key: string) =>
  last?.user === user && last.key === key ? last : undefined
export const lastGame = (user: string, id: string) =>
  last?.user === user ? last.rows.find((r) => r.id === id) : undefined

const REVIEW = 'review:'
export const reviewKey = (event: string) => REVIEW + event
/** The event whose review queue was last on screen, if the last list was one. */
export const lastReviewEvent = (user: string) =>
  last?.user === user && last.key.startsWith(REVIEW) ? last.key.slice(REVIEW.length) : undefined

/** A head judge's decision, while the list shows it on the game's row (AssignmentList). */
export interface Decision {
  id: string
  status: Extract<SheetStatus, 'finalized' | 'rejected'>
}
export const decision = ref<Decision>()

/** If no list shows the decision (the game is not in it), it is not kept for a later one. */
const EXPIRES_MS = 5000

export function decided(id: string, status: Decision['status']) {
  const made = { id, status }
  decision.value = made
  setTimeout(() => endDecision(made), EXPIRES_MS)
  haptic()
  if (last)
    last = {
      ...last,
      rows: last.rows.map((r) =>
        r.id === id && r.sheet ? { ...r, sheet: { ...r.sheet, status } } : r,
      ),
    }
}
export function endDecision(made: Decision) {
  if (decision.value?.id === made.id && decision.value.status === made.status)
    decision.value = undefined
}
