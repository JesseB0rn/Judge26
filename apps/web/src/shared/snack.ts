import { toast, type ExternalToast } from 'vue-sonner'

/**
 * Snack bars: a short note about something that happened, above the bottom of the screen. For
 * what the page itself does not show, e.g. after it moved on; otherwise change the page in place
 * (docs/design-review/polish-review.md, section 5). Problems stay twice as long.
 */
export const SNACK_MS = 5000
const PROBLEM_MS = 2 * SNACK_MS

type Options = Omit<ExternalToast, 'duration'>

export const snack = {
  success: (message: string, options?: Options) => toast.success(message, options),
  info: (message: string, options?: Options) => toast.info(message, options),
  warning: (message: string, options?: Options) =>
    toast.warning(message, { ...options, duration: PROBLEM_MS }),
  error: (message: string, options?: Options) =>
    toast.error(message, { ...options, duration: PROBLEM_MS }),
}
