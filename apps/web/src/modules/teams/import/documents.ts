import type { CategoryRecord, TeamDocumentRecord, TeamRecord } from '@/shared/types/records'
import { defaultTitle, PURPOSE_LIMITS, type DocumentPurpose } from '../documents'

/**
 * Batch import of team documents (M1-14): finds the team of each file by the names of its
 * folders and of the file itself. Every proposal is shown for review before anything is uploaded,
 * so an unclear match is left open instead of guessed.
 */

export type MatchTeam = Pick<TeamRecord, 'id' | 'name' | 'category'>
export type MatchCategory = Pick<CategoryRecord, 'id' | 'code'>

/** Files the operating system or Office leaves in folders; never documents. */
export function isSystemFile(path: string) {
  return path.split('/').some((part) => /^(\.|~\$|__MACOSX$|thumbs\.db$|desktop\.ini$)/i.test(part))
}

export function fileExtension(name: string) {
  return /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ''
}

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }

/** Words of a name, once without accents (Zürich → zurich) and once with ae/oe/ue (zuerich). */
function spellings(text: string): string[][] {
  // macOS hands out decomposed file names (u + ¨).
  const lower = text.normalize('NFC').toLowerCase()
  return [lower, lower.replace(/[äöüß]/g, (c) => UMLAUTS[c]!)].map(
    (s) =>
      s
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .match(/[\p{L}\p{N}]+/gu) ?? [],
  )
}

/** Where whole consecutive words of `words` spell `name`, ignoring spaces and punctuation. */
function ranges(words: string[], name: string): [number, number][] {
  const found: [number, number][] = []
  if (!name) return found
  for (let start = 0; start < words.length; start++) {
    let joined = ''
    for (let end = start; end < words.length && joined.length < name.length; end++) {
      joined += words[end]
      if (joined === name) found.push([start, end])
    }
  }
  return found
}

/**
 * The items whose name occurs in the text. A name that only occurs inside a longer match does
 * not count: "Robo Rangers 2" is not team "Robo Rangers".
 */
function namedIn<T>(text: string, items: T[], nameOf: (item: T) => string): T[] {
  const result = new Set<T>()
  const names = items.map((item) => ({
    item,
    forms: new Set(spellings(nameOf(item)).map((words) => words.join(''))),
  }))
  for (const words of spellings(text)) {
    const hits = names.flatMap(({ item, forms }) =>
      [...forms].flatMap((form) =>
        ranges(words, form).map(([start, end]) => ({ item, start, end })),
      ),
    )
    for (const hit of hits) {
      const inLonger = hits.some(
        (h) => h.start <= hit.start && h.end >= hit.end && h.end - h.start > hit.end - hit.start,
      )
      if (!inLonger) result.add(hit.item)
    }
  }
  return [...result]
}

/**
 * The team a file belongs to, or undefined when none or several fit. The nearest folder naming a
 * team wins, then the file name; category codes in the path separate teams of the same name.
 */
export function matchTeam<T extends MatchTeam>(
  path: string,
  teams: T[],
  categories: MatchCategory[],
): T | undefined {
  const folders = path.split('/')
  const file = folders.pop()!.replace(/\.[^.]+$/, '')
  for (const part of [...folders.reverse(), file]) {
    const found = namedIn(part, teams, (team) => team.name)
    if (!found.length) continue
    if (found.length === 1) return found[0]
    const codes = new Set(namedIn(path, categories, (c) => c.code).map((c) => c.id))
    const inCategory = found.filter((team) => codes.has(team.category))
    return inCategory.length === 1 ? inCategory[0] : undefined
  }
  return undefined
}

/** Report and video exist only in judged categories (M13-10); everything else is "other". */
export function guessPurpose(fileName: string, judged: boolean): DocumentPurpose {
  if (!judged) return 'other'
  const extension = fileExtension(fileName)
  if (accepts('video', extension)) return 'video'
  const isReport = spellings(fileName)[0]!.some((word) =>
    /^(report|projectreport|projektbericht|bericht|rapport|rapporto|relazione)$/.test(word),
  )
  return extension === 'pdf' && isReport ? 'report' : 'other'
}

function accepts(purpose: DocumentPurpose, extension: string) {
  return PURPOSE_LIMITS[purpose].accept.split(',').includes(`.${extension}`)
}

/** Why the server would refuse the file for this purpose, if it would. */
export function fileProblem(
  file: Pick<File, 'name' | 'size'>,
  purpose: DocumentPurpose,
): 'type' | 'size' | undefined {
  if (!accepts(purpose, fileExtension(file.name))) return 'type'
  if (file.size > PURPOSE_LIMITS[purpose].maxMb * 1024 * 1024) return 'size'
  return undefined
}

/** Title of an imported file; a name of only separators keeps the full file name. */
export function importTitle(fileName: string) {
  return defaultTitle(fileName) || fileName.slice(0, 100)
}

export type ExistingDocument = Pick<TeamDocumentRecord, 'team' | 'title' | 'file'>

/** The team already has a document with this title and file type, e.g. from an earlier import. */
export function isAttached(existing: ExistingDocument[], team: string, fileName: string) {
  const title = importTitle(fileName).toLowerCase()
  const extension = fileExtension(fileName)
  return existing.some(
    (doc) =>
      doc.team === team &&
      doc.title.toLowerCase() === title &&
      fileExtension(doc.file) === extension,
  )
}
