import { t } from '@/i18n'

/**
 * Asking before an action that cannot be undone (D4-01, ANI-30 in
 * docs/design-review/design-review.md). HIG alerts.md: a title that says what happens, a button
 * named for the action ("Delete round", never "OK"), and Cancel as the safe default.
 */
export interface ConfirmOptions {
  /** The question, e.g. "Delete round R1?". */
  title: string
  /** What follows from it, when the title does not say enough. */
  description?: string
  /** The action, e.g. "Delete round". */
  confirmLabel: string
  /** A destructive action: the button is drawn in the destructive style. */
  destructive?: boolean
}

type Handler = (options: ConfirmOptions) => Promise<boolean>

let handler: Handler | undefined

/** Registered by ConfirmHost in App.vue; one confirmation at a time. */
export function setConfirmHandler(next: Handler | undefined) {
  handler = next
}

/**
 * Resolves `true` when the person confirms. Without a mounted host (a view tested on its own)
 * it falls back to the browser's confirm, so such tests can still answer it.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (handler) return handler(options)
  const text = options.description ? `${options.title}\n\n${options.description}` : options.title
  return Promise.resolve(window.confirm(text))
}

/** The Cancel label, shared with the host. */
export const cancelLabel = () => t('common.cancel')
