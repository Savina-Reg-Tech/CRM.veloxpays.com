// Flight bookings (TravelFusion): labels, formatting and the rules for the "close booking" form.
import type { BadgeVariant } from '@/components/ui/Badge'
import { formatMoney } from '@/lib/utils'
import type {
  FlightBookingDetail,
  FlightBookingRow,
  FlightBookingStatus,
  FlightLeg,
  FlightMoney,
  FlightPassenger,
  FlightPayment,
  FlightPricing,
  ResolveFlightBookingInput,
} from './types'

export const FLIGHT_BOOKINGS_PATH = '/dashboard/veloxverse/flight-bookings'
export const flightBookingPath = (orderNo: string) => `${FLIGHT_BOOKINGS_PATH}/${encodeURIComponent(orderNo)}`

const STATUS_META: Record<FlightBookingStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: 'Pending', variant: 'warning' },
  BOOKING_IN_PROGRESS: { label: 'Booking in progress', variant: 'info' },
  SUCCEEDED: { label: 'Succeeded', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
  DUPLICATE: { label: 'Duplicate', variant: 'warning' },
  UNCONFIRMED: { label: 'Unconfirmed', variant: 'warning' },
  REFUNDED: { label: 'Refunded', variant: 'neutral' },
  CANCELLED: { label: 'Cancelled', variant: 'neutral' },
}

export const FLIGHT_STATUSES = Object.keys(STATUS_META) as FlightBookingStatus[]

/** A status this CRM doesn't know yet shows as sent. */
export function flightStatusMeta(status: string): { label: string; variant: BadgeVariant } {
  return STATUS_META[status as FlightBookingStatus] ?? { label: status, variant: 'neutral' }
}

const REVIEW_REASONS: Record<string, { label: string; check: string }> = {
  start_booking_unanswered: { label: 'Booking request timed out', check: 'Did the airline create a booking?' },
  start_booking_interrupted: { label: 'Booking request interrupted', check: 'Did the airline create a booking?' },
  booking_not_launched: { label: 'TravelFusion says not started', check: 'Confirm no booking exists before closing as failed.' },
  booking_id_not_saved: { label: 'Booking id not saved', check: 'Did the airline create a booking? The booking id is in the audit log.' },
  unconfirmed_too_long: { label: 'Unconfirmed for over 72 hours', check: 'Get the final status from TravelFusion.' },
  tf_duplicate: { label: 'Reported as a duplicate', check: 'Does the customer already hold this ticket?' },
  cancelled_by_airline: { label: 'Cancelled by the airline', check: 'The airline cancelled this flight. Nothing is refunded automatically — decide the refund.' },
  refund_not_issued: { label: 'Refund still not issued', check: 'This booking is already Failed — handle the refund in Billing.' },
  refund_no_payment: { label: 'Failed with no payment found', check: 'This booking is already Failed — check Billing.' },
  refund_dates_changed: {
    label: 'Dates were changed — staff work out the refund',
    check:
      "Two payments may be involved: the ticket's and the date change's. On a Flexi fare Velox pays at most the “Flexi limit left” shown on the booking.",
  },
}

/** `check` = what ops should look into; a reason this CRM doesn't know shows as sent. */
export function reviewReasonInfo(reason: string | null | undefined): { label: string; check: string | null } | null {
  if (!reason) return null
  return REVIEW_REASONS[reason] ?? { label: reason, check: null }
}

/** "3 days ago" — how long a booking has been waiting for a check. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  const then = Date.parse(iso ?? '')
  if (Number.isNaN(then)) return '—'
  const secs = Math.max(0, Math.floor((now - then) / 1000))
  if (secs < 60) return 'just now'
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`
  if (secs < 3600) return ago(Math.floor(secs / 60), 'minute')
  if (secs < 86_400) return ago(Math.floor(secs / 3600), 'hour')
  return ago(Math.floor(secs / 86_400), 'day')
}

export function centsIn(cents: number | null | undefined, currency: string | null | undefined): string {
  return typeof cents === 'number' && Number.isFinite(cents) ? formatMoney(cents / 100, currency) : '—'
}

export function moneyIn(m: FlightMoney | null | undefined): string {
  return m ? centsIn(m.amountCents, m.currency) : '—'
}

/** "Promo code FLY20" — the code is missing on some old payments. */
export const promoLabel = (code: string | null | undefined) => (code ? `Promo code ${code}` : 'Promo code')

/** List/card price: the customer's total with the airline fare under it; the airline fare alone for historical bookings. */
export function listPrice(row: Pick<FlightBookingRow, 'fare' | 'pricing'>): { main: string; sub: string | null } {
  const airline = moneyIn(row.pricing?.airline ?? row.fare)
  const approved = row.pricing?.approved
  return approved ? { main: moneyIn(approved), sub: `Airline fare ${airline}` } : { main: airline, sub: 'Airline fare' }
}

/** Small chip next to the status for payments that need a word; null when nothing special. */
export function paymentStateChip(row: Pick<FlightBookingRow, 'pricing'>): { label: string; variant: BadgeVariant } | null {
  switch (row.pricing?.paymentState) {
    case 'not_charged':
      return { label: 'Not charged', variant: 'neutral' }
    case 'refunding':
      return { label: 'Refund in progress', variant: 'warning' }
    case 'refunded':
      return { label: 'Refunded', variant: 'neutral' }
    default:
      return null
  }
}

export function refundStatusLabel(status: string): string {
  return status === 'PENDING' ? 'Processing' : status === 'SUCCEEDED' ? 'Refunded' : status === 'FAILED' ? 'Failed' : status
}

export function travellersLabel({ adults, children, infants }: { adults: number; children: number; infants: number }): string {
  return [
    `${adults} adult${adults === 1 ? '' : 's'}`,
    children ? `${children} child${children === 1 ? '' : 'ren'}` : '',
    infants ? `${infants} infant${infants === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

export function passengerName(p: Pick<FlightPassenger, 'title' | 'firstName' | 'middleName' | 'lastName'>): string {
  return [p.title, p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ')
}

/** "BUSINESS" / "premium_economy" → "Business" / "Premium economy". */
export function cabinLabel(cabin: string | null | undefined): string {
  if (!cabin) return '—'
  const words = cabin.replace(/_/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

// ── What closing as "Failed" does to the money ──────────────────────
/** Payment states VeloxVerse refunds from (FULFILLING is retried until it can be). */
const REFUNDABLE_PAYMENT_STATUSES = ['FULFILLED', 'FULFILLING']

export const paymentAllowsSuccess = (payment: FlightPayment | null) =>
  !!payment && REFUNDABLE_PAYMENT_STATUSES.includes(payment.status)

export type RefundPreview =
  /** The customer gets `total` back; `breakdown` says where it goes when it isn't one simple card refund. */
  | { kind: 'full'; total: string; breakdown: string | null }
  /** No refund can be promised — staff must check Billing. */
  | { kind: 'check'; message: string }

export function refundPreview(payment: FlightPayment | null, pricing?: FlightPricing | null): RefundPreview {
  if (!payment) {
    return { kind: 'check', message: 'No payment was found for this booking, so no refund can be sent automatically. Check Billing.' }
  }
  const credit = payment.creditAppliedCents || 0
  // The approved total is the booking price before any promo code; a discount was never paid, so it is never refunded.
  // `payment.amountCents` is the part left after the promo code and credit.
  const approved = pricing && !pricing.historical ? pricing.approved : null
  const discounted = !!pricing?.promo || (payment.promoDiscountCents ?? 0) > 0
  const total = approved && !discounted ? moneyIn(approved) : centsIn(payment.amountCents + credit, payment.currency)
  if (!REFUNDABLE_PAYMENT_STATUSES.includes(payment.status)) {
    return {
      kind: 'check',
      message: `The payment (${total}) is ${payment.status}, so closing this booking may not send a refund. Check Billing.`,
    }
  }
  const parts: string[] = []
  if (approved) {
    if (pricing?.card) parts.push(`${moneyIn(pricing.card)} to the card.`)
    if (pricing?.credit) parts.push(`${moneyIn(pricing.credit)} as account credit.`)
    return { kind: 'full', total, breakdown: parts.join(' ') || null }
  }
  if (credit > 0) {
    parts.push(`${centsIn(payment.amountCents, payment.currency)} paid + ${centsIn(credit, payment.currency)} wallet credit.`)
  }
  if (payment.cardAmountCents != null && payment.cardCurrency && payment.cardCurrency !== payment.currency) {
    parts.push(`Their card was charged ${centsIn(payment.cardAmountCents, payment.cardCurrency)}.`)
  }
  return { kind: 'full', total, breakdown: parts.join(' ') || null }
}

// ── The close form ──────────────────────────────────────────────────
export type ResolveOutcome = ResolveFlightBookingInput['outcome']

export interface ResolveForm {
  pnr: string
  supplierBookingRef: string
  note: string
  confirmed: boolean
}

export const EMPTY_RESOLVE_FORM: ResolveForm = { pnr: '', supplierBookingRef: '', note: '', confirmed: false }

export type ResolveField = 'pnr' | 'supplierBookingRef' | 'note' | 'confirmedWithSupplier'

export const PNR_PATTERN = /^[A-Za-z0-9-]{3,20}$/
export const NOTE_MIN = 10
export const NOTE_MAX = 1000
export const SUPPLIER_REF_MAX = 255

/** The same rules VeloxVerse applies; empty object = ready to send. */
export function resolveFormErrors(outcome: ResolveOutcome, form: ResolveForm): Partial<Record<ResolveField, string>> {
  const errors: Partial<Record<ResolveField, string>> = {}
  if (outcome === 'SUCCEEDED') {
    if (!PNR_PATTERN.test(form.pnr.trim())) {
      errors.pnr = 'Enter the airline booking reference (PNR): 3–20 letters, numbers or "-".'
    }
    if (form.supplierBookingRef.trim().length > SUPPLIER_REF_MAX) {
      errors.supplierBookingRef = `Use at most ${SUPPLIER_REF_MAX} characters.`
    }
  }
  const note = form.note.trim().length
  if (note < NOTE_MIN) errors.note = `Say how you confirmed this (at least ${NOTE_MIN} characters).`
  else if (note > NOTE_MAX) errors.note = `Use at most ${NOTE_MAX} characters.`
  if (!form.confirmed) errors.confirmedWithSupplier = 'Confirm that you checked this booking with TravelFusion or the airline.'
  return errors
}

/** The request body, or null while the form is not valid. */
export function resolveBody(outcome: ResolveOutcome, form: ResolveForm): ResolveFlightBookingInput | null {
  if (Object.keys(resolveFormErrors(outcome, form)).length) return null
  const common = { note: form.note.trim(), confirmedWithSupplier: true as const }
  if (outcome === 'FAILED') return { outcome, ...common }
  const ref = form.supplierBookingRef.trim()
  return { outcome, pnr: form.pnr.trim().toUpperCase(), ...(ref ? { supplierBookingRef: ref } : {}), ...common }
}

/** The toast after closing. Says "refunded" only when VeloxVerse reports the refund as issued. */
export function resolvedToast(booking: FlightBookingDetail): { type: 'success' | 'info' | 'error'; title: string; message: string } {
  if (booking.resolution?.outcome !== 'FAILED' && booking.status === 'SUCCEEDED') {
    return { type: 'success', title: 'Marked as succeeded', message: `${booking.orderNo} is closed. The customer is emailed.` }
  }
  if (booking.reviewReason === 'refund_no_payment' && booking.needsReview) {
    return { type: 'error', title: 'Marked as failed — no refund sent', message: `No payment was found for ${booking.orderNo}. Check Billing.` }
  }
  if (booking.refundState === 'issued') {
    return { type: 'success', title: 'Marked as failed — refund issued', message: `${booking.orderNo} is closed. The customer is emailed.` }
  }
  return {
    type: 'info',
    title: 'Marked as failed — refund pending',
    message: `The refund for ${booking.orderNo} is not issued yet. VeloxVerse keeps retrying it.`,
  }
}

/** What happens on the way, for staff: same-plane stops, and a change that may not need a new plane. */
export function legNotes(leg: FlightLeg): string[] {
  const stops = [...(leg.stopsOnTheWay ?? []), ...(leg.otherStops ?? [])].map((s) => {
    const where = s.airport ?? s.name
    return `Stops ${where ? `in ${where}` : 'once on the way'}${s.minutes ? ` for ${s.minutes} min` : ''} · same plane`
  })
  return leg.mayStayOnPlane ? [...stops, `May not need to change planes in ${leg.destination}`] : stops
}
