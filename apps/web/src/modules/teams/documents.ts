import { pb } from '@/shared/api/pocketbase'
import type { TeamDocumentRecord } from '@/shared/types/records'

// Team documents (M1-13). Managers upload; event staff read. Files are protected,
// so links need a short-lived file token (see useFileToken).

const documents = () => pb.collection<TeamDocumentRecord>('team_documents')

/** Allowed uploads (mirrors the migration). */
export const DOCUMENT_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx'
export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024

/** Documents of the given teams, oldest first. */
export function listTeamDocuments(teamIds: string[]) {
  if (!teamIds.length) return Promise.resolve([] as TeamDocumentRecord[])
  const filter = teamIds.map((_, i) => `team = {:t${i}}`).join(' || ')
  const params = Object.fromEntries(teamIds.map((id, i) => [`t${i}`, id]))
  return documents().getFullList({ filter: pb.filter(filter, params), sort: 'created' })
}

export type EventTeamDocument = Pick<TeamDocumentRecord, 'id' | 'team' | 'title' | 'file'>

/** Documents of all teams of an event (staff overview, batch import). */
export function listEventTeamDocuments(eventId: string) {
  return documents().getFullList<EventTeamDocument>({
    filter: pb.filter('team.event = {:event}', { event: eventId }),
    fields: 'id,team,title,file',
  })
}

/** M13-10: Future Innovators report and video, and the limits per kind (mirrors the server). */
export type DocumentPurpose = 'other' | 'report' | 'video'
export const PURPOSE_LIMITS: Record<DocumentPurpose, { maxMb: number; accept: string }> = {
  other: { maxMb: 20, accept: DOCUMENT_ACCEPT },
  report: { maxMb: 15, accept: '.pdf' },
  video: { maxMb: 100, accept: '.mp4,.mov,.webm,.avi' },
}

/** Uploaded after the category's due date (M13-10); false without a due date. */
export function isLate(doc: TeamDocumentRecord, due: string | undefined) {
  return !!due && !!doc.created && new Date(doc.created) > new Date(due)
}

export function uploadTeamDocument(
  teamId: string,
  title: string,
  file: File,
  kind: DocumentPurpose = 'other',
) {
  const data = new FormData()
  data.append('team', teamId)
  data.append('title', title)
  data.append('kind', kind)
  data.append('file', file)
  return documents().create(data)
}

export function deleteTeamDocument(id: string) {
  return documents().delete(id)
}

/** Download URL of a document's file; `token` from `pb.files.getToken()`. */
export function documentUrl(doc: TeamDocumentRecord, token: string, download = false) {
  return pb.files.getURL(doc, doc.file, { token, ...(download ? { download: true } : {}) })
}

export type DocumentKind = 'image' | 'pdf' | 'other'

export function documentKind(file: string): DocumentKind {
  const ext = file.split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image'
  if (ext === 'pdf') return 'pdf'
  return 'other'
}

/** Title for an uploaded file: its name without extension. */
export function defaultTitle(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 100)
}
