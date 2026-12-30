// Changes and cancellations made by airlines after booking: labels and what staff do in each state.
// Closing one only records what was agreed; tickets and money are handled on the booking itself.
import type { BadgeVariant } from '@/components/ui/Badge'
import { departsSoon } from './flightCancellations'
import { legTime } from './flightChanges'
import type { AirlineChange, AirlineChangeOutcome, AirlineChangeSeverity, AirlineChangeStatus, FlightLeg } from './types'

export const AIRLINE_CHANGES_PATH = '/dashboard/veloxverse/flight-airline-changes'
export const airlineChangePath = (reference: string) => `${AIRLINE_CHANGES_PATH}/${encodeURIComponent(reference)}`

type Meta = { label: string; variant: BadgeVariant }
const unknown = (s: string): Meta => ({ label: s, variant: 'neutral' })

const SEVERITY: Record<AirlineChangeSeverity, Meta> = {
  CANCELLED: { label: 'Flight cancelled', variant: 'danger' },
  MAJOR: { label: 'Big change', variant: 'warning' },
  MINOR: { label: 'Small change', variant: 'info' },
  REVIEW: { label: 'Unclear — check it', variant: 'danger' },
}
export const SEVERITIES = Object.keys(SEVERITY) as AirlineChangeSeverity[]
export const severityMeta = (s: string): Meta => SEVERITY[s as AirlineChangeSeverity] ?? unknown(s)

const STATUS: Record<AirlineChangeStatus, Meta> = {
  WAITING_STAFF: { label: 'Waiting for staff', variant: 'danger' },
  WAITING_CUSTOMER: { label: 'Waiting for customer', variant: 'warning' },
  INFO: { label: 'For information', variant: 'info' },
  DONE: { label: 'Settled', variant: 'success' },
  SUPERSEDED: { label: 'Replaced by a newer change', variant: 'neutral' },
}
export const AIRLINE_CHANGE_STATUSES = Object.keys(STATUS) as AirlineChangeStatus[]
export const airlineStatusMeta = (s: string): Meta => STATUS[s as AirlineChangeStatus] ?? unknown(s)

const REASON: Record<string, string> = {
  cancelled: 'The airline cancelled the flight',
  time: 'Time moved by 60 minutes or more',
  small_time: 'Time moved by less than 60 minutes',
  day: 'Now on another day',
  airport: 'Another airport',
  flight_added: 'A flight was added',
  flight_removed: 'A flight was removed',
  stop_added: 'A stop was added',
  flight_number: 'New flight number',
  missed_connection: 'The connection no longer works',
  answer_needed: 'The airline is waiting for an answer',
  unclear_status: 'The airline’s status is not one we can act on',
  cannot_compare: 'The flights could not be compared',
}
export const reasonLabel = (r: string) => REASON[r] ?? r.replace(/_/g, ' ')

const CHOICE = { ACCEPT: 'Accepts the new flights', CHANGE: 'Wants another flight', CANCEL: 'Wants to cancel' } as const
export const choiceLabel = (c: string | null) => (c ? (CHOICE[c as keyof typeof CHOICE] ?? c) : null)

const OUTCOME: Record<AirlineChangeOutcome, string> = {
  ACCEPTED_WITH_AIRLINE: 'Accepted with the airline',
  FLIGHTS_CHANGED: 'Moved to other flights',
  CANCELLED_WITH_AIRLINE: 'Cancelled with the airline',
  NO_ACTION_NEEDED: 'No action needed',
}
export const outcomeLabel = (o: string | null) => (o ? (OUTCOME[o as AirlineChangeOutcome] ?? o) : null)
/** A cancelled flight can't be accepted. */
export const outcomesFor = (c: Pick<AirlineChange, 'severity'>) =>
  (Object.keys(OUTCOME) as AirlineChangeOutcome[]).filter((o) => c.severity !== 'CANCELLED' || o !== 'ACCEPTED_WITH_AIRLINE')

export const canClose = (c: Pick<AirlineChange, 'status'>) => c.status === 'WAITING_STAFF' || c.status === 'WAITING_CUSTOMER'
export const leavesSoon = (c: Pick<AirlineChange, 'status' | 'departureDate'>) => canClose(c) && !!c.departureDate && departsSoon(c.departureDate)

/** What to do now. */
export function nextStep(c: AirlineChange): string | null {
  if (c.status === 'WAITING_CUSTOMER') {
    return c.sharedAt
      ? 'The customer has been asked what they want. Call them if the flight leaves soon.'
      : 'The customer has not been told yet: customer messages are switched off. Contact them yourself if it can’t wait.'
  }
  if (c.status !== 'WAITING_STAFF') return null
  if (c.severity === 'REVIEW') return 'VeloxVerse could not tell what the airline changed, and the customer was not told. Look the booking up in TravelFusion or ask the airline, then contact the customer if needed.'
  if (c.customer.choice === 'ACCEPT') return 'The customer accepts, but the airline needs an answer. Accept the change with TravelFusion or the airline, then close this.'
  if (c.customer.choice === 'CHANGE') return 'Agree another flight with the airline and the customer. Record the new flights with “Request date change” on the booking, then close this.'
  if (c.customer.choice === 'CANCEL') return 'Cancel with the airline from the booking page. What the customer gets back is decided there, not here. Then close this.'
  return null
}

export const legLines = (legs: FlightLeg[] | null) =>
  (legs ?? []).map((f) => ({ flight: `${f.flightCode ?? f.flightNumber ?? ''} ${f.origin} → ${f.destination}`.trim(), times: `${legTime(f.departs) || '—'} to ${legTime(f.arrives) || '—'}` }))

const EMAIL: Record<string, string> = { NONE: 'Not sent', PENDING: 'Waiting to be sent', SENDING: 'Being sent', SENT: 'Sent', FAILED: 'Could not be sent — contact the customer' }
export const emailLabel = (s: string) => EMAIL[s] ?? s
