import { pb } from '@/shared/api/pocketbase'
import type { CompetitionDayRecord, EventRecord } from '@/shared/types/records'

export type EventInput = Pick<EventRecord, 'name' | 'season' | 'venue' | 'description'> &
  Pick<Partial<EventRecord>, 'time_decimals' | 'time_seconds_only' | 'allow_team_refusal'>

const events = () => pb.collection<EventRecord>('events')
const days = () => pb.collection<CompetitionDayRecord>('competition_days')

export function listEvents() {
  return events().getFullList({ sort: '-season,name' })
}

export function getEvent(id: string) {
  return events().getOne(id)
}

/** M11-11: the optional first competition day sent when creating an event. */
export interface FirstDayInput {
  date: string
  starts_at: string
  ends_at: string
}

/** M11-10: a new event is always a draft; the server sets the status. */
export function createEvent(data: EventInput & { first_day?: FirstDayInput }) {
  return events().create(data)
}

export function updateEvent(id: string, data: Partial<EventInput & Pick<EventRecord, 'status'>>) {
  return events().update(id, data)
}

/** Deletes an event with everything in it (admins; the app offers it for drafts, M15-16). */
export function deleteEvent(id: string) {
  return events().delete(id)
}

/** The dates of every competition day the user can see, for the event list (D4-08). */
export function listAllDayDates() {
  return days().getFullList<{ event: string; date: string }>({ fields: 'event,date', sort: 'date' })
}

export function listDays(eventId: string) {
  return days().getFullList({
    filter: pb.filter('event = {:event}', { event: eventId }),
    sort: 'date',
  })
}

/** Hours of a competition day (local HH:MM); empty means 08:00–18:00 (M4-14-01). */
export interface DayWindow {
  starts_at: string
  ends_at: string
}

export function createDay(eventId: string, date: string, label: string, window?: DayWindow) {
  return days().create({ event: eventId, date, label, ...window })
}

export function updateDayWindow(id: string, window: DayWindow) {
  return days().update(id, window)
}

export function deleteDay(id: string) {
  return days().delete(id)
}
