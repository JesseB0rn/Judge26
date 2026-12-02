import { localeTag } from '@/i18n'

/** Formats a PocketBase datetime ("2026-05-01 08:00:00.000Z") for display. */
export function formatDateTime(value: string | undefined | null): string {
  if (!value) return '–'
  const date = new Date(value.replace(' ', 'T'))
  if (isNaN(date.getTime())) return '–'
  return date.toLocaleString(localeTag(), { dateStyle: 'medium', timeStyle: 'short' })
}

/** Formats a calendar date (YYYY-MM-DD) without time zone conversion. */
export function formatDay(value: string): string {
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return value
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(localeTag(), {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

/**
 * A day as people know it (D6-01, ANI-50): its label ("Day 1"), else its date in the current
 * language ("Sat, 14 Nov 2026"), never the raw "2026-11-14".
 */
export function dayName(day: { label?: string; date: string }): string {
  return day.label || formatDay(day.date.slice(0, 10))
}

/**
 * A range of calendar dates (YYYY-MM-DD) as short as the language allows, e.g.
 * "13–14 Jun 2026" or "30 Jun – 1 Jul 2026" (D4-08). One date when both are the same.
 */
export function formatDayRange(first: string, last: string): string {
  const toDate = (value: string) => {
    const [y, m, d] = value.split('-').map(Number)
    return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1))
  }
  const format = new Intl.DateTimeFormat(localeTag(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return first === last
    ? format.format(toDate(first))
    : format.formatRange(toDate(first), toDate(last))
}

/** Formats a time of day ("14:05") in the current language. */
export function formatTime(date: Date, seconds = false): string {
  return date.toLocaleTimeString(localeTag(), {
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  })
}

/** The local time of day ("14:05") of a PocketBase datetime, or "" if there is none. */
export function formatTimeOfDay(value: string | undefined | null): string {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  return isNaN(date.getTime()) ? '' : formatTime(date)
}

/** Formats a number in the current language (de-CH: 1’234.5). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return value.toLocaleString(localeTag(), options)
}

/** Converts a PocketBase datetime to a `datetime-local` input value (local time). */
export function toDateTimeLocal(value: string | undefined | null): string {
  if (!value) return ''
  const date = new Date(value.replace(' ', 'T'))
  if (isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Converts a `datetime-local` input value to an ISO string for PocketBase ("" stays ""). */
export function fromDateTimeLocal(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return isNaN(date.getTime()) ? '' : date.toISOString()
}
