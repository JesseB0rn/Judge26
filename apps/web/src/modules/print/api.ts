import { pb } from '@/shared/api/pocketbase'
import type { PrintData } from './types'

/** Everything the printouts of an event need (event managers, head judges, admins). */
export function getPrintData(eventId: string) {
  return pb.send<PrintData>(`/api/events/${eventId}/print`, { method: 'GET' })
}

/** Stores the event's custom print template; "" removes it (event managers, admins). */
export function savePrintTemplate(eventId: string, content: string) {
  return pb.send<{ template: string }>(`/api/events/${eventId}/print-template`, {
    method: 'PUT',
    body: { content },
  })
}
