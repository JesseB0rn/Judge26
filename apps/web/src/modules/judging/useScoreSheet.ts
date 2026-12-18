import { t } from '@/i18n'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  compileRuleset,
  evaluate,
  type CompiledRuleset,
  type ScoreValues,
} from '@judge26/scoring-engine'
import {
  evaluateGame,
  evaluateTiebreak,
  type GameInput,
  type GameResult,
} from '@judge26/match-engine'
import { AppError, toAppError } from '@/shared/api/errors'
import * as api from './api'
import {
  cachePage,
  cachedPage,
  combineDraft,
  isForeign,
  readDraft,
  removeDraft,
  syncDraft,
  writeDraft,
  type LocalDraft,
} from './drafts'
import { sheetInput } from './merge'
import * as sw from './lib'
import { haptic } from '@/shared/device'
import type {
  Outcome,
  ScoreSheet,
  ScoringGate,
  SheetInput,
  SheetPayload,
  TeamSignOff,
} from './types'

/** Where the judge's latest change is. */
export type SaveState =
  /** Nothing to save (read-only, or unchanged). */
  | 'idle'
  | 'saving'
  /** The server has the latest change. */
  | 'saved'
  /** Stored on this device only; synchronized when the connection is back. */
  | 'offline'
  | 'error'

const AUTOSAVE_MS = 700
const RETRY_MS = 10_000

function emptyInput(): SheetInput {
  return { outcome: 'completed', values: {}, time_ms: 0, points: null }
}

/**
 * State of the score sheet page: loads the game (from the server or, offline, from the cache),
 * restores the local draft, evaluates the score live (M5-06) and autosaves (M5-09, M5-14).
 */
export function useScoreSheet(gameId: string, options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now
  const payload = shallowRef<SheetPayload | null>(null)
  const loading = ref(true)
  const loadError = ref<AppError | null>(null)
  /** Page shown from the device cache because the server was unreachable. */
  const fromCache = ref(false)
  /** Message after an outdated local draft was discarded (M5-T15). */
  const notice = ref('')

  const input = ref<SheetInput>(emptyInput())
  const stopwatch = ref<sw.StopwatchState>(sw.IDLE)
  const saveState = ref<SaveState>('idle')
  const saveError = ref('')
  /** A correction is being entered by a reviewer. */
  const correcting = ref(false)

  let savedAt = 0
  /** M15-01: for a draft without a stored copy yet, the version it starts from. */
  let known: number[] = []
  let base: SheetInput = emptyInput()
  let timer: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setInterval> | undefined

  const ruleset = computed<CompiledRuleset | null>(() => {
    const definition = payload.value?.ruleset?.definition
    if (!definition) return null
    try {
      return compileRuleset(definition)
    } catch {
      return null
    }
  })

  /** M12: the head-to-head rules, when the sheet is a game of two teams. */
  const headToHead = computed(() => payload.value?.head_to_head ?? null)
  /** Live result of a head-to-head game (draft mode). */
  /** By the round: a regular or knock-out game, or a tie-break game (M12-19). */
  function evaluateHeadToHead(mode: 'draft' | 'final'): GameResult | null {
    const h = headToHead.value
    if (!h) return null
    const values = input.value.values as unknown as GameInput
    if (h.tiebreak) return evaluateTiebreak(h.config, values, mode)
    return evaluateGame(h.config, values, mode, {
      requireChecks: mode === 'final',
      knockout: !!h.knockout,
    })
  }
  const game = computed<GameResult | null>(() => evaluateHeadToHead('draft'))
  /** What the server checks on submission: every match, and both robot checks (M12-11). */
  const finalGame = computed<GameResult | null>(() => evaluateHeadToHead('final'))

  const status = computed(() => payload.value?.sheet?.status ?? null)
  /** Why scoring is locked (M10-B): until the release, the team's check or the parts check. */
  const gate = computed<ScoringGate>(() => payload.value?.gate ?? '')
  /**
   * The sheet cannot be started or submitted while scoring is locked. In asynchronous mode an
   * unchecked team can still be recorded as absent (it never comes to the check).
   */
  const locked = computed(
    () =>
      !!gate.value &&
      !correcting.value &&
      !(gate.value === 'not_confirmed' && input.value.outcome === 'absent'),
  )
  const editable = computed(
    () => (!!payload.value?.permissions.canEdit && !locked.value) || correcting.value,
  )

  /** Live result for display (draft mode: no "required" noise while scoring). */
  const result = computed(() =>
    ruleset.value ? evaluate(ruleset.value, input.value.values, { mode: 'draft' }) : null,
  )
  /** What the server will check on submission (M5-T09). */
  const finalResult = computed(() =>
    ruleset.value
      ? evaluate(ruleset.value, input.value.values, {
          mode: 'final',
          // M15-03: a visit counts only with every grade.
          requireGrades: payload.value?.category.format === 'judged',
        })
      : null,
  )

  const total = computed<number | null>(() => {
    if (input.value.outcome !== 'completed' || headToHead.value) return null
    if (ruleset.value) return result.value?.total ?? 0
    return input.value.points
  })

  /** Criteria still missing or invalid, in sheet order. */
  const problems = computed(() => {
    if (input.value.outcome !== 'completed') return []
    if (finalGame.value) {
      // Issues of the same match or check are one item for the judge.
      const seen = new Set<string>()
      return finalGame.value.issues
        .map((i) => ({ nodeId: issueGroup(i.path), message: i.message, code: i.code }))
        .filter((i) => !seen.has(i.nodeId) && !!seen.add(i.nodeId))
    }
    if (!ruleset.value) {
      return input.value.points === null
        ? [{ nodeId: 'points', message: t('judging.sheet.enterPoints'), code: 'required' }]
        : []
    }
    const order = [...ruleset.value.nodes.keys()]
    return [...(finalResult.value?.issues ?? [])]
      .filter((i) => i.nodeId)
      .sort((a, b) => order.indexOf(a.nodeId!) - order.indexOf(b.nodeId!))
  })
  const complete = computed(() => problems.value.length === 0)

  function fromServer(p: SheetPayload) {
    const sheet = p.sheet
    if (sheet) return sheetInput(sheet, !p.ruleset && !p.head_to_head)
    if (p.game.status !== 'scheduled') {
      // Result recorded directly (M3 result form): start from it.
      return {
        outcome: p.game.status as Outcome,
        values: {},
        time_ms: p.game.time_ms,
        points: p.ruleset || p.head_to_head ? null : p.game.points,
      } satisfies SheetInput
    }
    return emptyInput()
  }

  const combinedNotice = (clashes: boolean) =>
    t(clashes ? 'judging.sheet.combinedClashes' : 'judging.sheet.combined')

  /** Re-runs granted on the server copy (M9-A). */
  const mulligans = () => payload.value?.sheet?.mulligans ?? 0

  function apply(p: SheetPayload) {
    payload.value = p
    correcting.value = false
    let local = readDraft(gameId)
    const serverSavedAt = p.sheet?.client_saved_at ?? 0
    known = [serverSavedAt]
    base = fromServer(p)
    if (local && (local.mulligans ?? 0) < (p.sheet?.mulligans ?? 0)) {
      // The device draft and stopwatch belong to a run discarded by a mulligan (M9-04).
      if (!local.synced) notice.value = t('judging.sheet.mulliganMeanwhile')
      removeDraft(gameId)
      local = null
    }
    let foreign = !!local && p.permissions.canEdit && isForeign(local.known, p.sheet)
    if (local && foreign && !local.synced) {
      // M15-01: both devices changed the sheet: combine them.
      const combined = combineDraft(local, p.sheet!)
      local = combined.draft
      writeDraft(local)
      notice.value = combinedNotice(combined.clashes)
      foreign = false
    }
    if (
      local &&
      p.permissions.canEdit &&
      !foreign &&
      (local.known || local.savedAt >= serverSavedAt)
    ) {
      // The device has the same or a newer version (e.g. entered offline): keep it.
      input.value = local.input
      stopwatch.value = local.stopwatch
      savedAt = local.savedAt
      saveState.value = local.synced ? 'saved' : 'offline'
      if (!local.synced) void sync()
      return
    }
    if (local && !p.permissions.canEdit && !local.synced) {
      notice.value =
        p.sheet?.status === 'finalized'
          ? t('judging.sheet.finalizedMeanwhile')
          : t('judging.sheet.submittedMeanwhile')
    }
    removeDraft(gameId)
    input.value = fromServer(p)
    stopwatch.value = local && p.permissions.canEdit ? local.stopwatch : sw.IDLE
    savedAt = serverSavedAt
    saveState.value = p.sheet ? 'saved' : 'idle'
  }

  async function load() {
    loading.value = true
    loadError.value = null
    try {
      const p = await api.getSheet(gameId)
      cachePage(p)
      fromCache.value = false
      apply(p)
    } catch (e) {
      const error = toAppError(e)
      const cached = error.kind === 'network' ? cachedPage(gameId) : null
      if (cached) {
        // Offline (M5-T13): show the cached page with the local draft.
        fromCache.value = true
        apply(cached)
        if (readDraft(gameId)?.synced === false) saveState.value = 'offline'
      } else {
        loadError.value = error
      }
    } finally {
      loading.value = false
    }
  }

  /** M15-01: whether a stored sheet is something this device has not shown or sent yet. */
  const isNews = (sheet: ScoreSheet) =>
    sheet.status !== payload.value?.sheet?.status ||
    isForeign(readDraft(gameId)?.known ?? known, sheet)

  /**
   * M15-01: follows changes another device made to the open sheet, without the loading state.
   * Entries of this device that are not stored yet are combined with them.
   */
  async function refresh() {
    if (loading.value || correcting.value || busy.value || !payload.value) return
    let p: SheetPayload
    try {
      p = await api.getSheet(gameId)
    } catch {
      return
    }
    if (correcting.value || busy.value || !payload.value) return
    const shown = payload.value.sheet
    const seen = readDraft(gameId)?.known ?? known
    const changed =
      (p.sheet?.status ?? '') !== (shown?.status ?? '') ||
      (p.sheet?.mulligans ?? 0) !== (shown?.mulligans ?? 0) ||
      (p.sheet?.corrections ?? 0) !== (shown?.corrections ?? 0) ||
      (p.gate ?? '') !== (payload.value.gate ?? '') ||
      isForeign(seen, p.sheet)
    if (!changed) return
    cachePage(p)
    fromCache.value = false
    apply(p)
  }

  function persist() {
    if (!payload.value?.permissions.canEdit || locked.value) return
    const stored = readDraft(gameId)
    savedAt = Math.max(now(), savedAt + 1)
    const draft: LocalDraft = {
      gameId,
      input: input.value,
      stopwatch: stopwatch.value,
      savedAt,
      synced: false,
      mulligans: mulligans(),
      known: stored?.known ?? known,
      base: stored?.base ?? base,
    }
    writeDraft(draft)
    saveState.value = 'saving'
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), AUTOSAVE_MS)
  }

  /** Stopwatch changes are kept on the device only; they are not part of the score. */
  function persistStopwatch() {
    const local = readDraft(gameId)
    if (local) writeDraft({ ...local, stopwatch: stopwatch.value })
    else if (payload.value?.permissions.canEdit) {
      writeDraft({
        gameId,
        input: input.value,
        stopwatch: stopwatch.value,
        savedAt,
        synced: true,
        mulligans: mulligans(),
        known,
        base,
      })
    }
  }

  async function sync() {
    clearTimeout(timer)
    const outcome = await syncDraft(gameId)
    switch (outcome.status) {
      case 'synced':
      case 'nothing':
        if (readDraft(gameId)?.synced !== false) saveState.value = 'saved'
        saveError.value = ''
        stopRetry()
        if (outcome.status === 'synced' && outcome.combined) {
          // M15-01: show what the other device entered as well.
          const combined = readDraft(gameId)
          if (combined) {
            input.value = combined.input
            savedAt = combined.savedAt
          }
          notice.value = combinedNotice(outcome.combined === 'clashes')
        }
        if (outcome.status === 'synced' && payload.value) {
          payload.value = { ...payload.value, sheet: outcome.sheet }
          cachePage(payload.value)
        }
        break
      case 'stale':
        // Another device stored a newer draft, or a re-run was granted: reload.
        if ((outcome.sheet.mulligans ?? 0) > (readDraft(gameId)?.mulligans ?? 0)) {
          notice.value = t('judging.sheet.mulliganMeanwhile')
        }
        removeDraft(gameId)
        await load()
        break
      case 'offline':
        saveState.value = 'offline'
        startRetry()
        break
      case 'conflict':
        notice.value = `${outcome.message} ${t('judging.sheet.notApplied')}`
        await load()
        break
      case 'error':
        saveState.value = 'error'
        saveError.value = outcome.message
        startRetry()
        break
    }
  }

  function startRetry() {
    retry ??= setInterval(() => void sync(), RETRY_MS)
  }
  function stopRetry() {
    clearInterval(retry)
    retry = undefined
  }

  const onOnline = () => {
    if (readDraft(gameId)?.synced === false) void sync()
    else if (fromCache.value) void load()
  }
  window.addEventListener('online', onOnline)

  onBeforeUnmount(() => {
    window.removeEventListener('online', onOnline)
    stopRetry()
    // Do not lose a change made just before leaving the page.
    if (timer) {
      clearTimeout(timer)
      void syncDraft(gameId)
    }
  })

  // --- Editing -------------------------------------------------------------

  function setValues(values: ScoreValues) {
    if (!editable.value) return
    input.value = { ...input.value, values }
    if (!correcting.value) persist()
  }

  function setOutcome(outcome: Outcome) {
    if (!editable.value || outcome === input.value.outcome) return
    input.value = { ...input.value, outcome }
    if (!correcting.value) persist()
  }

  /** An unchecked team of an asynchronous round did not come: record it as absent (M10-12). */
  function markAbsent() {
    if (!payload.value?.permissions.canEdit || gate.value !== 'not_confirmed') return
    input.value = { ...input.value, outcome: 'absent' }
    persist()
  }

  function setTime(timeMs: number) {
    if (!editable.value) return
    input.value = { ...input.value, time_ms: Math.max(0, Math.round(timeMs)) }
    if (!correcting.value) persist()
  }

  /** M13-06: the judges' note for the deliberation. */
  function setComment(comment: string) {
    if (!editable.value) return
    input.value = { ...input.value, comment }
    if (!correcting.value) persist()
  }

  /** M13-16: nominates the team for a special award, or takes the nomination back. */
  function toggleNomination(key: string) {
    if (!editable.value) return
    const current = input.value.nominations ?? []
    const nominations = current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
    input.value = { ...input.value, nominations }
    if (!correcting.value) persist()
  }

  function setPoints(points: number | null) {
    if (!editable.value) return
    input.value = { ...input.value, points }
    if (!correcting.value) persist()
  }

  const watchPhase = computed(() => sw.phase(stopwatch.value))

  function startWatch() {
    stopwatch.value = sw.start(stopwatch.value, now())
    haptic('start')
    persistStopwatch()
  }
  function pauseWatch() {
    stopwatch.value = sw.pause(stopwatch.value, now())
    persistStopwatch()
  }
  /** Stops the stopwatch and records its time (M5-T06). */
  function stopWatch() {
    const { timeMs, state } = sw.stop(stopwatch.value, now())
    stopwatch.value = state
    haptic('stop')
    setTime(timeMs)
    persistStopwatch()
  }
  function resetWatch() {
    stopwatch.value = sw.IDLE
    persistStopwatch()
  }

  // --- Workflow ------------------------------------------------------------

  const busy = ref(false)
  const actionError = ref<AppError | null>(null)

  async function run(action: () => Promise<unknown>) {
    busy.value = true
    actionError.value = null
    try {
      await action()
      return true
    } catch (e) {
      const error = toAppError(e)
      // Show the specific reason (e.g. which criteria are missing) instead of a generic message.
      const detail = Object.values(error.fieldErrors)[0]
      actionError.value = detail
        ? new AppError(error.kind, detail, {
            status: error.status,
            fieldErrors: error.fieldErrors,
            cause: e,
          })
        : error
      if (error.kind === 'conflict') await load()
      return false
    } finally {
      busy.value = false
    }
  }

  const submit = (signOff?: TeamSignOff) =>
    run(async () => {
      clearTimeout(timer)
      const draft = readDraft(gameId)
      await api.submitSheet(gameId, input.value, signOff, {
        savedAt: draft?.savedAt ?? savedAt,
        known: draft ? draft.known : known,
      })
      removeDraft(gameId)
      await load()
    })

  const approve = () => run(async () => (await api.approveSheet(gameId), await load()))

  const reject = (reason: string) =>
    run(async () => (await api.rejectSheet(gameId, reason), await load()))

  function startCorrection() {
    if (payload.value?.permissions.canCorrect) correcting.value = true
  }

  function cancelCorrection() {
    if (payload.value) apply(payload.value)
  }

  const correct = (reason: string) =>
    run(
      async () => (
        await api.correctSheet(gameId, input.value, reason, payload.value?.sheet?.corrections),
        await load()
      ),
    )

  /** Discards the scored run so the team can re-run (M9-A). */
  const mulligan = (reason: string) =>
    run(async () => {
      clearTimeout(timer)
      await api.mulliganSheet(gameId, reason)
      removeDraft(gameId)
      await load()
    })

  // Keep the stopwatch display ticking.
  const tick = ref(now())
  let frame: ReturnType<typeof setInterval> | undefined
  watch(
    watchPhase,
    (p) => {
      clearInterval(frame)
      frame = p === 'running' ? setInterval(() => (tick.value = now()), 47) : undefined
      tick.value = now()
    },
    { immediate: true },
  )
  onBeforeUnmount(() => clearInterval(frame))
  const watchElapsed = computed(() => sw.elapsed(stopwatch.value, tick.value))

  return {
    payload,
    loading,
    loadError,
    fromCache,
    notice,
    ruleset,
    headToHead,
    game,
    status,
    gate,
    locked,
    markAbsent,
    editable,
    correcting,
    input,
    result,
    total,
    problems,
    complete,
    saveState,
    saveError,
    busy,
    actionError,
    watchPhase,
    watchElapsed,
    load,
    refresh,
    isNews,
    sync,
    setValues,
    setOutcome,
    setTime,
    setPoints,
    setComment,
    toggleNomination,
    startWatch,
    pauseWatch,
    stopWatch,
    resetWatch,
    submit,
    approve,
    reject,
    startCorrection,
    cancelCorrection,
    correct,
    mulligan,
  }
}

export type ScoreSheetState = ReturnType<typeof useScoreSheet>

/**
 * The part of the head-to-head sheet an issue belongs to: "checks", "forfeit" or "match-<n>"
 * (M12-09). The sheet marks and scrolls to these.
 */
export function issueGroup(path: string): string {
  const match = /^matches\[(\d+)\]/.exec(path)
  if (match) return `match-${Number(match[1]) + 1}`
  const extra = /^extra(?:\[(\d+)\])?/.exec(path)
  if (extra) return `extra-${Number(extra[1] ?? 0) + 1}`
  if (path.startsWith('checks')) return 'checks'
  if (path.startsWith('forfeit')) return 'forfeit'
  return path || 'game'
}
