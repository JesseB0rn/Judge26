import { toAppError } from '@/shared/api/errors'
import { saveDraft, setTeamCheck } from './api'
import { IDLE, type StopwatchState } from './lib'
import { mergeInputs, same, sheetInput } from './merge'
import type { Assignment, ScoreSheet, SheetInput, SheetPayload } from './types'

/**
 * Score sheet drafts on this device (M5-09, M5-14).
 *
 * Every change is written to localStorage immediately, so a reload, a crash or a lost connection
 * never loses what the judge entered. The draft is then synchronized with the server; while that
 * fails it stays marked as unsynced and is retried when the browser is back online. The last
 * loaded sheet page is cached as well, so an open game can be reloaded while offline.
 */

export interface LocalDraft {
  gameId: string
  input: SheetInput
  stopwatch: StopwatchState
  /** Epoch ms of the judge's last change; sent as `client_saved_at`. */
  savedAt: number
  /** The server has this version. */
  synced: boolean
  /** Re-runs granted when the draft was started (M9-04); absent in drafts made before M9. */
  mulligans?: number
  /**
   * M15-01: the versions of the stored sheet this device has seen or sent (`client_saved_at`,
   * 0 = no sheet yet). If the stored one is another, somebody else changed the sheet. Absent in
   * drafts made before M15.
   */
  known?: number[]
  /** The last version this device and the server had in common, to combine changes. */
  base?: SheetInput
}

/** Versions kept per draft: more than can be on their way at once. */
const KNOWN_VERSIONS = 20
export const withVersion = (known: readonly number[] | undefined, version: number) => [
  ...(known ?? []).filter((v) => v !== version).slice(1 - KNOWN_VERSIONS),
  version,
]

/** Whether the stored sheet is a version this device has not seen. */
export const isForeign = (known: readonly number[] | undefined, sheet: ScoreSheet | null) =>
  !!known && !!sheet && !known.includes(sheet.client_saved_at)

/**
 * M15-01: the draft combined with the version another device stored, ready to be sent again
 * (nothing to send if it adds nothing to that version).
 */
export function combineDraft(draft: LocalDraft, sheet: ScoreSheet) {
  const manual = !sheet.ruleset && draft.input.points !== null
  const stored = sheetInput(sheet, manual)
  const { input, clashes } = mergeInputs(draft.base ?? stored, draft.input, stored)
  const combined: LocalDraft = {
    ...draft,
    input,
    base: stored,
    known: withVersion(draft.known, sheet.client_saved_at),
    savedAt: Math.max(draft.savedAt, sheet.client_saved_at) + 1,
    synced: false,
  }
  if (same(input, stored)) {
    combined.synced = true
    combined.savedAt = sheet.client_saved_at
  }
  return { draft: combined, clashes }
}

const PREFIX = 'judge26:judging:'
const draftKey = (gameId: string) => `${PREFIX}draft:${gameId}`
const pageKey = (gameId: string) => `${PREFIX}page:${gameId}`

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or unavailable: the server copy still works while online.
  }
}

function remove(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

export function readDraft(gameId: string): LocalDraft | null {
  const draft = read<LocalDraft>(draftKey(gameId))
  return draft ? { ...draft, stopwatch: draft.stopwatch ?? IDLE } : null
}

export function writeDraft(draft: LocalDraft) {
  write(draftKey(draft.gameId), draft)
}

export function removeDraft(gameId: string) {
  remove(draftKey(gameId))
}

export function cachePage(payload: SheetPayload) {
  write(pageKey(payload.game.id), payload)
}

export function cachedPage(gameId: string): SheetPayload | null {
  return read<SheetPayload>(pageKey(gameId))
}

/** The judge's game list, per user, for opening the dashboard offline. */
export function cacheAssignments(userId: string, rows: Assignment[]) {
  write(`${PREFIX}assignments:${userId}`, rows)
}

export function cachedAssignments(userId: string): Assignment[] | null {
  return read<Assignment[]>(`${PREFIX}assignments:${userId}`)
}

/** Ids of games with changes that have not reached the server yet. */
export function pendingDraftIds(): string[] {
  const ids: string[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(`${PREFIX}draft:`)) continue
      const draft = read<LocalDraft>(key)
      if (draft && !draft.synced) ids.push(draft.gameId)
    }
  } catch {
    // ignore
  }
  return ids
}

export type SyncResult =
  /** `combined`: another device's changes were added (M15-01), with or without clashes. */
  | { status: 'synced'; sheet: ScoreSheet; combined?: 'merged' | 'clashes' }
  /** A newer version from another device was already stored; it is returned. */
  | { status: 'stale'; sheet: ScoreSheet }
  /** Not reachable; the draft stays on this device. */
  | { status: 'offline' }
  /**
   * The sheet was submitted or finalized meanwhile (M5-T15). The outdated local draft is
   * discarded; the server's score is kept.
   */
  | { status: 'conflict'; message: string }
  | { status: 'error'; message: string }
  | { status: 'nothing' }

const inFlight = new Map<string, Promise<SyncResult>>()

/** Sends the local draft of a game to the server. Concurrent calls for a game are merged. */
export function syncDraft(gameId: string): Promise<SyncResult> {
  const running = inFlight.get(gameId)
  if (running) return running.then(() => syncDraft(gameId))
  const promise = doSync(gameId).finally(() => inFlight.delete(gameId))
  inFlight.set(gameId, promise)
  return promise
}

async function doSync(gameId: string, combined?: 'merged' | 'clashes'): Promise<SyncResult> {
  const draft = readDraft(gameId)
  if (!draft || draft.synced) return { status: 'nothing' }
  try {
    // Known before it is sent: if the answer gets lost, the stored version is still our own.
    if (draft.known) writeDraft({ ...draft, known: withVersion(draft.known, draft.savedAt) })
    const { sheet, stale } = await saveDraft(
      gameId,
      draft.input,
      draft.savedAt,
      draft.mulligans,
      draft.known,
    )
    const latest = readDraft(gameId)
    const rerun = (draft.mulligans ?? 0) < (sheet.mulligans ?? 0)
    if (stale && latest?.known && !rerun) {
      const result = combineDraft(latest, sheet)
      writeDraft(result.draft)
      const now = result.clashes || combined === 'clashes' ? 'clashes' : 'merged'
      if (result.draft.synced) return { status: 'synced', sheet, combined: now }
      return await doSync(gameId, now)
    }
    if (latest) {
      writeDraft({
        ...latest,
        // Only mark as synced if nothing changed while the request was running.
        synced: latest.savedAt === draft.savedAt || latest.synced,
        ...(stale ? {} : { base: draft.input }),
      })
    }
    return stale
      ? { status: 'stale', sheet }
      : { status: 'synced', sheet, ...(combined ? { combined } : {}) }
  } catch (e) {
    const error = toAppError(e)
    if (error.kind === 'network') return { status: 'offline' }
    if (error.kind === 'conflict') {
      removeDraft(gameId)
      return { status: 'conflict', message: error.message }
    }
    return { status: 'error', message: error.message }
  }
}

/** Synchronizes every pending draft (on reconnect and when the dashboard opens). */
export async function syncPendingDrafts() {
  const results = await Promise.all(pendingDraftIds().map((id) => syncDraft(id)))
  return results
}

let installed = false

/** Retries pending drafts and robot checks whenever the browser comes back online. */
export function installAutoSync() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('online', () => {
    void syncPendingDrafts()
    void syncPendingChecks()
  })
}

// ---------------------------------------------------------------------------
// Robot checks entered offline (M10-10)
// ---------------------------------------------------------------------------

/** A team's check (or reopening) that has not reached the server yet. */
export interface PendingCheck {
  roundId: string
  teamId: string
  checked: boolean
  /** Epoch ms of the judge's change; an older change never overwrites a newer one. */
  savedAt: number
}

const checkKey = (roundId: string, teamId: string) => `${PREFIX}checkq:${roundId}:${teamId}`

export function queueCheck(change: PendingCheck) {
  write(checkKey(change.roundId, change.teamId), change)
}

/** Checks waiting for the connection, optionally of one round. */
export function pendingChecks(roundId?: string): PendingCheck[] {
  const list: PendingCheck[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(`${PREFIX}checkq:`)) continue
      const change = read<PendingCheck>(key)
      if (change && (!roundId || change.roundId === roundId)) list.push(change)
    }
  } catch {
    // ignore
  }
  return list
}

/**
 * Sends the queued checks. A change the server refuses (e.g. scoring started meanwhile) is
 * dropped, like an outdated draft; unreachable ones stay queued.
 */
export async function syncPendingChecks() {
  let failed = 0
  for (const change of pendingChecks()) {
    try {
      await setTeamCheck(change.roundId, change.teamId, change.checked, change.savedAt)
      remove(checkKey(change.roundId, change.teamId))
    } catch (e) {
      if (toAppError(e).kind === 'network') failed++
      else remove(checkKey(change.roundId, change.teamId))
    }
  }
  return failed
}

/** Robot checks (block keys) the judge finished on this device (M5-15). */
export function finishedChecks(userId: string): string[] {
  return read<string[]>(`${PREFIX}checks:${userId}`) ?? []
}

export function setCheckFinished(userId: string, key: string, finished: boolean) {
  const keys = finishedChecks(userId).filter((k) => k !== key)
  if (finished) keys.push(key)
  write(`${PREFIX}checks:${userId}`, keys)
}
