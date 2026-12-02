import { slug } from '@/shared/export/table'
import { categoryOf, teamTables } from './lib'
import type { PrintData, PrintTeam } from './types'
import defaultTemplate from './default-template.html?raw'

// Custom print template: an HTML/CSS page of the event, filled in per team and shown in a
// sandboxed frame (scripts never run). See docs/specifications/M10-setup-print-live.md.

export { defaultTemplate }

/** Longest template the server accepts, in characters (hooks/lib/print.js MAX_TEMPLATE). */
export const MAX_TEMPLATE = 200_000

/** The placeholders a template can use, in the order the help lists them. */
export const PLACEHOLDERS = [
  'event.name',
  'event.season',
  'event.venue',
  'team.name',
  'team.organization',
  'team.country',
  'category.name',
  'category.code',
  'team.tables',
  'team.judges',
] as const

export type Placeholder = (typeof PLACEHOLDERS)[number]

type Underscored<S extends string> = S extends `${infer A}.${infer B}` ? `${A}_${B}` : S

/** The message key of a placeholder's description ("team.name" -> "team_name"). */
export const placeholderKey = (p: Placeholder) => p.replace('.', '_') as Underscored<Placeholder>

/** The values of a team's page. */
export function templateValues(data: PrintData, team: PrintTeam): Record<Placeholder, string> {
  const category = categoryOf(data, team.category)
  const tables = teamTables(data, team)
  const judges = [...new Set(tables.flatMap((table) => table.judges.map((j) => j.name)))]
  return {
    'event.name': data.event.name,
    'event.season': data.event.season ? String(data.event.season) : '',
    'event.venue': data.event.venue,
    'team.name': team.name,
    'team.organization': team.organization,
    'team.country': team.country,
    'category.name': category?.name ?? '',
    'category.code': category?.code ?? '',
    'team.tables': tables.map((table) => table.name).join(', '),
    'team.judges': judges.join(', '),
  }
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

/**
 * Replaces `{{ name }}` with its value, HTML-escaped so it is text in content and attributes.
 * Unknown placeholders stay as written, so a typo shows on the page.
 */
export function fillTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (match, name: string) =>
    Object.hasOwn(values, name) ? escapeHtml(values[name] ?? '') : match,
  )
}

/** Images, fonts and styles from data: or https: only; no scripts, frames or requests. */
const CSP =
  "default-src 'none'; style-src 'unsafe-inline' data: https:; img-src data: https: blob:; font-src data: https:"

/** Elements a print page has no use for and that could act outside it. */
const REMOVED = 'script, noscript, base, iframe, frame, frameset, object, embed, meta[http-equiv]'

/**
 * A filled template as the document of one sandboxed A4 frame: scripts, frames and meta
 * refreshes removed, a content security policy first in the head, the page at A4 size.
 */
export function pageDocument(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll(REMOVED).forEach((el) => el.remove())
  const csp = doc.createElement('meta')
  csp.httpEquiv = 'Content-Security-Policy'
  csp.content = CSP
  const charset = doc.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  const base = doc.createElement('style')
  base.textContent =
    '@page { size: A4; margin: 0; } html { width: 210mm; height: 297mm; overflow: hidden; background: white; } body { margin: 0; }'
  // The base style comes first so the template's own rules win.
  doc.head.prepend(charset, csp, base)
  return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`
}

/** "<event>-print-template.html" */
export function templateFilename(eventName: string) {
  return `${slug(eventName)}-print-template.html`
}
