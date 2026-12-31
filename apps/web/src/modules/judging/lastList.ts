import type { Assignment, TablePartsCheck } from './types'

/**
 * The judge dashboard as it was last on screen, in memory only. A sheet opened from it shows its
 * header at once, and "back" finds the list in place instead of a placeholder; both then load
 * as usual.
 */
interface LastList {
  user: string
  /** The dashboard's device copy it belongs to: the user, or a table a head judge is at. */
  key: string
  rows: Assignment[]
  parts: TablePartsCheck[]
}
let last: LastList | undefined

export const rememberList = (list: LastList) => {
  last = list
}
export const lastList = (key: string) => (last?.key === key ? last : undefined)
export const lastGame = (user: string, id: string) =>
  last?.user === user ? last.rows.find((r) => r.id === id) : undefined
