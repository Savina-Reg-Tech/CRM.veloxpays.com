// Flight date changes: labels, what staff may do in each status, and the rules of the three forms.
// No money is computed here — amounts come from VeloxVerse and are only formatted.
import type { BadgeVariant } from '@/components/ui/Badge'
import { fromLocalInput } from './audit'
import { centsIn } from './flightBookings'
import { NOTE_MAX, NOTE_MIN, departsSoon, parseMajorToCents } from './flightCancellations'
import { formatVisitDate } from './loungeUtils'
import type {
  CompleteFlightChangeInput,
  FlightChange,
  FlightChangeLeg,
  FlightChangeQuote,
  FlightChangeRefundStatus,
  FlightChangeStatus,
  FlightDates,
  OpenFlightChangeInput,
  QuoteFlightChangeInput,
} from './types'

export const FLIGHT_CHANGES_PATH = '/dashboard/veloxverse/flight-changes'
export const flightChangePath = (reference: string) => `${FLIGHT_CHANGES_PATH}/${encodeURIComponent(reference)}`

type Meta = { label: string; variant: BadgeVariant }

const STATUS_META: Record<FlightChangeStatus, Meta> = {
  REQUESTED: { label: 'Waiting for a price', variant: 'warning' },
  QUOTED: { label: 'Price sent', variant: 'info' },
  ACCEPTED: { label: 'Accepted — not paid yet', variant: 'info' },
  PAID: { label: 'Paid — change to be made', variant: 'danger' },
  COMPLETED: { label: 'Changed', variant: 'success' },
  FAILED: { label: 'Not made', variant: 'danger' },
  REJECTED: { label: 'Refused by staff', variant: 'neutral' },
  DECLINED: { label: 'Declined by customer', variant: 'neutral' },
  WITHDRAWN: { label: 'Withdrawn by customer', variant: 'neutral' },
  CLOSED: { label: 'Closed — booking cancelled', variant: 'neutral' },
}
export const CHANGE_STATUSES = Object.keys(STATUS_META) as FlightChangeStatus[]

type StatusFacts = Pick<FlightChange, 'status' | 'mode' | 'reviewReason'>

/** Paid online change that VeloxVerse is making by itself: staff must not touch it. */
export const isAutomatic = (c: StatusFacts) => c.status === 'PAID' && c.mode === 'API' && !c.reviewReason
/** Paid online change with no clear answer: staff must check it now. */
export const needsReview = (c: StatusFacts) => c.status === 'PAID' && c.mode === 'API' && !!c.reviewReason

const UNPAID: FlightChangeStatus[] = ['REQUESTED', 'QUOTED', 'ACCEPTED']
export const isOpen = (c: Pick<FlightChange, 'status'>) => c.status === 'PAID' || UNPAID.includes(c.status)
export const canSendPrice = (c: Pick<FlightChange, 'status'>) => UNPAID.includes(c.status)
/** The customer's money is taken (or nothing was due) and staff must act. */
export const canRecordChange = (c: StatusFacts) => c.status === 'PAID' && !isAutomatic(c)
export const canReject = (c: StatusFacts) => canSendPrice(c) || canRecordChange(c)

/** A status this CRM doesn't know yet shows as sent. */
export function changeStatusMeta(c: StatusFacts): Meta {
  if (isAutomatic(c)) return { label: 'Paid — being made automatically', variant: 'info' }
  if (needsReview(c)) return { label: 'Paid — needs review', variant: 'danger' }
  return STATUS_META[c.status] ?? { label: c.status, variant: 'neutral' }
}
export const statusLabel = (s: FlightChangeStatus) => STATUS_META[s].label

export const changeModeLabel = (mode: string) => (mode === 'API' ? 'Online' : mode === 'STAFF_REQUEST' ? 'Staff' : mode)

const REFUND_META: Record<FlightChangeRefundStatus, Meta & { text: string }> = {
  NONE: { label: 'Nothing to refund', variant: 'neutral', text: 'No refund is recorded for this change.' },
  PENDING: { label: 'Refund not started yet', variant: 'warning', text: 'VeloxVerse retries it by itself.' },
  ISSUED: { label: 'Refund sent', variant: 'success', text: 'It was sent to the card provider.' },
}
export const changeRefundMeta = (s: string) => REFUND_META[s as FlightChangeRefundStatus] ?? { label: s, variant: 'neutral' as const, text: '' }

/** What the status means for staff. */
export function changeExplanation(c: FlightChange): string | null {
  switch (c.status) {
    case 'REQUESTED':
      return 'Check the flights and price with the airline, then send the price. Do not change the ticket yet.'
    case 'QUOTED':
      return c.quote?.expired
        ? 'The price expired before the customer answered. Check with the airline and send a new one.'
        : 'The customer has a price to answer. Do not change the ticket yet.'
    case 'ACCEPTED':
      return c.quote?.expired
        ? 'The price expired before the customer paid. Check with the airline and send a new one.'
        : 'The customer accepted but has not paid. Do not change the ticket until the status is Paid.'
    case 'PAID':
      if (isAutomatic(c)) return 'Being made with the airline automatically. It normally settles in minutes; there is nothing to do.'
      return needsReview(c)
        ? null
        : `${c.paymentId ? 'The customer has paid.' : 'There was nothing for the customer to pay.'} Make the change with the airline now, then record it.`
    default:
      return null
  }
}

// ── Why an online change needs a person ─────────────────────────────
const UNCLEAR = "The airline's answer is unclear"
const NO_RESULT = 'Sent to the airline, but no result came back'
const NOT_SENT = 'Paid but not sent to the airline'
const REVIEW_LABEL: Record<string, string> = {
  no_answer: NO_RESULT,
  not_launched: NO_RESULT,
  still_in_progress: NO_RESULT,
  changed_without_pnr: 'Changed, but no PNR came back — get it from the airline',
  changed_not_recorded: 'Changed, but the booking could not be updated',
  online_switched_off: NOT_SENT,
  fake_bookings_on: NOT_SENT,
  booking_changed_meanwhile: NOT_SENT,
  too_late_to_send: NOT_SENT,
}

export function changeReviewLabel(reason: string): string {
  if (reason.startsWith('airline_')) return `${UNCLEAR} (${reason.slice(8)})`
  return REVIEW_LABEL[reason] ?? reason
}

/** What staff do about it. "Not sent" is believed only when `sentAt` agrees. */
export function changeReviewSteps(c: Pick<FlightChange, 'reviewReason' | 'sentAt' | 'newTfBookingReference'>): string {
  if (!c.sentAt && REVIEW_LABEL[c.reviewReason ?? ''] === NOT_SENT) {
    return 'Make the change with the airline and record it, or use “Not made, refund”.'
  }
  const where = c.newTfBookingReference ? `Look up ${c.newTfBookingReference} in TravelFusion, or ask the airline.` : 'Ask TravelFusion or the airline.'
  return `${where} If the change was made, record it. If it was not, use “Not made, refund”. Never refund before checking, and never book it again.`
}

// ── Lists ───────────────────────────────────────────────────────────
/** Needs review first, then paid ones to make, then those being made automatically, then the rest; oldest request first. */
export function byUrgency(a: FlightChange, b: FlightChange): number {
  const rank = (c: FlightChange) => (needsReview(c) ? 0 : canRecordChange(c) ? 1 : c.status === 'PAID' ? 2 : 3)
  return rank(a) - rank(b) || Date.parse(a.requestedAt) - Date.parse(b.requestedAt)
}

/** An open change whose old or new flight leaves within 48 hours. */
export const leavesSoon = (c: FlightChange) =>
  isOpen(c) && [c.oldDates, c.newDates, c.quote].some((d) => departsSoon(d?.departureDate))

/** The customer can no longer answer or pay this price. */
export const priceExpired = (c: Pick<FlightChange, 'status' | 'quote'>) => (c.status === 'QUOTED' || c.status === 'ACCEPTED') && !!c.quote?.expired

export const datesText = (d: FlightDates) =>
  d.returnDate ? `${formatVisitDate(d.departureDate)} – ${formatVisitDate(d.returnDate)}` : formatVisitDate(d.departureDate)

export const sameDates = (a: FlightDates, b: FlightDates) => a.departureDate === b.departureDate && (a.returnDate ?? null) === (b.returnDate ?? null)

/** The customer's price as label + amount rows; the Flexi split only when Velox pays a part. */
export function quoteRows(q: FlightChangeQuote): Array<[label: string, amount: string]> {
  const total: [string, string] = ['Customer pays', centsIn(q.totalCents, q.currency)]
  if (!(q.veloxPaidCents > 0)) return [total]
  return [["Airline's price", centsIn(q.airlineCents, q.currency)], ['Paid by Velox (Flexi)', `−${centsIn(q.veloxPaidCents, q.currency)}`], total]
}

/** "03/02/2027-09:10" → "03/02/2027 09:10". */
export const legTime = (t: string | null | undefined) => (t ?? '').replace('-', ' ')

// ── Forms ───────────────────────────────────────────────────────────
const CONFIRM_ERROR = 'Confirm that you checked this with the airline.'
export const noteError = (note: string): string | undefined => {
  const n = note.trim().length
  return n < NOTE_MIN ? `Use at least ${NOTE_MIN} characters.` : n > NOTE_MAX ? `Use at most ${NOTE_MAX} characters.` : undefined
}

type Errors = Record<string, string>
const put = (errors: Errors, field: string, message: string | false | undefined) => {
  if (message) errors[field] = message
}

export function datesErrors(d: { departureDate: string; returnDate: string }, roundTrip: boolean): Errors {
  const errors: Errors = {}
  put(errors, 'departureDate', !d.departureDate && 'Choose a departure date.')
  if (roundTrip) {
    put(errors, 'returnDate', !d.returnDate ? 'Choose a return date.' : d.returnDate < d.departureDate && 'The return must be on or after the departure.')
  }
  return errors
}

export interface QuoteForm {
  flights: string
  due: string
  fee: string
  currency: string
  /** `datetime-local` value, in the staff member's own timezone. */
  expiresAt: string
  departureDate: string
  returnDate: string
  note: string
  confirmed: boolean
}

export const emptyQuoteForm = (c: FlightChange): QuoteForm => {
  const dates = c.quote ?? c.newDates
  return {
    flights: '', due: '', fee: '', currency: c.quoteDetail?.airline?.currency ?? '', expiresAt: '',
    departureDate: dates.departureDate, returnDate: dates.returnDate ?? '', note: '', confirmed: false,
  }
}

export function quoteErrors(f: QuoteForm, roundTrip: boolean, now = Date.now()): Errors {
  const errors = datesErrors(f, roundTrip)
  const flights = f.flights.trim().length
  const due = parseMajorToCents(f.due)
  const fee = parseMajorToCents(f.fee)
  const expires = Date.parse(fromLocalInput(f.expiresAt) ?? '')
  put(errors, 'flights', flights < 5 ? 'Describe the new flights (number, date and times).' : flights > 500 && 'Use at most 500 characters.')
  put(errors, 'due', due === null && 'Enter an amount such as 100 or 100.50. Use 0 if there is nothing to pay.')
  put(errors, 'fee', fee === null && 'Enter an amount such as 40 or 40.50. Use 0 if there is no fee.')
  put(errors, 'currency', !/^[A-Za-z]{3}$/.test(f.currency.trim()) && 'Use a 3-letter currency code such as MYR.')
  put(errors, 'expiresAt', !(expires > now) && 'Choose a time in the future.')
  put(errors, 'note', f.note.trim().length > NOTE_MAX && `Use at most ${NOTE_MAX} characters.`)
  put(errors, 'confirmedWithSupplier', !f.confirmed && CONFIRM_ERROR)
  return errors
}

/** The request body, or null while the form is not valid. Dates go only when they differ from what the customer asked for. */
export function quoteBody(f: QuoteForm, wanted: FlightDates): QuoteFlightChangeInput | null {
  const roundTrip = !!wanted.returnDate
  const dueCents = parseMajorToCents(f.due)
  const feeCents = parseMajorToCents(f.fee)
  const expiresAt = fromLocalInput(f.expiresAt)
  if (Object.keys(quoteErrors(f, roundTrip)).length || dueCents === null || feeCents === null || !expiresAt) return null
  const offered = { departureDate: f.departureDate, returnDate: roundTrip ? f.returnDate : null }
  return {
    flights: f.flights.trim(),
    dueCents,
    feeCents,
    currency: f.currency.trim().toUpperCase(),
    expiresAt,
    ...(sameDates(offered, wanted) ? {} : { departureDate: f.departureDate, ...(roundTrip ? { returnDate: f.returnDate } : {}) }),
    ...(f.note.trim() ? { note: f.note.trim() } : {}),
    confirmedWithSupplier: true,
  }
}

/** One flight being typed; times are `datetime-local` values and stay local airport time. */
export type LegForm = FlightChangeLeg & { key: number }

export interface CompleteForm {
  pnr: string
  tfBookingReference: string
  legs: LegForm[]
  /** Never preselected: staff must ask. */
  extrasKept: boolean | null
  note: string
  confirmed: boolean
}

let nextKey = 0
export function newLeg(direction: FlightChangeLeg['direction'], route: string | null): LegForm {
  const [from = '', to = ''] = (route ?? '').split('→').map((s) => s.trim())
  const [origin, destination] = direction === 'outward' ? [from, to] : [to, from]
  return { key: nextKey++, direction, flightNumber: '', origin, destination, departs: '', arrives: '' }
}

export const emptyCompleteForm = (c: FlightChange): CompleteForm => ({
  pnr: '',
  // The new reference exists only when the change really went through TravelFusion.
  tfBookingReference: c.mode === 'API' && c.sentAt ? (c.newTfBookingReference ?? '') : '',
  legs: [newLeg('outward', c.route), ...(c.quote?.returnDate ? [newLeg('return', c.route)] : [])],
  extrasKept: null,
  note: '',
  confirmed: false,
})

const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/
/** "2027-02-03T09:10" → "03/02/2027-09:10", as text: airport time is never shifted by timezone. */
export function toLegTime(value: string): string | null {
  const m = LOCAL_TIME.exec(value)
  return m ? `${m[3]}/${m[2]}/${m[1]}-${m[4]}` : null
}

const flightNo = (s: string) => s.replace(/\s+/g, '').toUpperCase()

export function legErrors(leg: LegForm): Errors {
  const errors: Errors = {}
  const number = flightNo(leg.flightNumber)
  put(errors, 'flightNumber', (number.length < 2 || number.length > 10) && 'Enter a flight number such as AK702.')
  for (const f of ['origin', 'destination'] as const) put(errors, f, !/^[A-Za-z]{3}$/.test(leg[f].trim()) && 'Use a 3-letter airport code.')
  for (const f of ['departs', 'arrives'] as const) put(errors, f, !toLegTime(leg[f]) && 'Enter the local date and time.')
  return errors
}

/** The first flight each way must leave on the date the customer paid for. */
export function legDatesError(legs: LegForm[], sold: FlightDates): string | undefined {
  const first = (direction: FlightChangeLeg['direction']) => legs.find((l) => l.direction === direction)?.departs.slice(0, 10)
  const out = first('outward')
  const back = first('return')
  if (out && out !== sold.departureDate) return `The first outward flight must leave on ${formatVisitDate(sold.departureDate)}, the date the customer paid for.`
  if (sold.returnDate && back && back !== sold.returnDate) return `The first return flight must leave on ${formatVisitDate(sold.returnDate)}, the date the customer paid for.`
  return undefined
}

export function completeErrors(f: CompleteForm, sold: FlightDates): Errors {
  const errors: Errors = {}
  put(errors, 'pnr', !/^[A-Za-z0-9-]{3,20}$/.test(f.pnr.trim()) && 'Enter the airline reference (PNR): 3–20 letters or numbers.')
  put(errors, 'flights', f.legs.some((l) => Object.keys(legErrors(l)).length) ? 'Fill in every flight.' : legDatesError(f.legs, sold))
  put(errors, 'extrasKept', f.extrasKept === null && 'Say whether seats, meals and bags carried over.')
  put(errors, 'note', noteError(f.note))
  put(errors, 'confirmedWithSupplier', !f.confirmed && CONFIRM_ERROR)
  return errors
}

export function completeBody(f: CompleteForm, sold: FlightDates): CompleteFlightChangeInput | null {
  if (Object.keys(completeErrors(f, sold)).length || f.extrasKept === null) return null
  const ref = f.tfBookingReference.trim()
  return {
    pnr: f.pnr.trim().toUpperCase(),
    ...(ref ? { tfBookingReference: ref } : {}),
    flights: f.legs.map((l) => ({
      direction: l.direction,
      flightNumber: flightNo(l.flightNumber),
      origin: l.origin.trim().toUpperCase(),
      destination: l.destination.trim().toUpperCase(),
      departs: toLegTime(l.departs) ?? '',
      arrives: toLegTime(l.arrives) ?? '',
    })),
    extrasKept: f.extrasKept,
    note: f.note.trim(),
    confirmedWithSupplier: true,
  }
}

export function openBody(d: { departureDate: string; returnDate: string }, note: string, roundTrip: boolean): OpenFlightChangeInput | null {
  if (Object.keys(datesErrors(d, roundTrip)).length || noteError(note)) return null
  return { departureDate: d.departureDate, ...(roundTrip ? { returnDate: d.returnDate } : {}), note: note.trim() }
}
