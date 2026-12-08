// Flight cancellations: labels, the "record outcome" / "open cancellation" form rules, and a few
// display helpers. No money is computed here — amounts come from VeloxVerse and are only formatted.
import type { BadgeVariant } from '@/components/ui/Badge'
import { centsIn } from './flightBookings'
import type {
  CancellationAmounts,
  FlightCancellation,
  FlightCancellationMode,
  FlightCancellationRefundStatus,
  FlightCancellationStatus,
  RecordCancellationOutcomeInput,
} from './types'

export const FLIGHT_CANCELLATIONS_PATH = '/dashboard/veloxverse/flight-cancellations'
export const flightCancellationPath = (reference: string) => `${FLIGHT_CANCELLATIONS_PATH}/${encodeURIComponent(reference)}`

type Meta = { label: string; variant: BadgeVariant }

// A request is never presented as a cancellation: only SUCCEEDED says "Cancelled".
const STATUS_META: Record<FlightCancellationStatus, Meta> = {
  REQUESTED: { label: 'Requested — not cancelled yet', variant: 'warning' },
  STARTING: { label: 'Starting', variant: 'info' },
  IN_PROGRESS: { label: 'In progress with the airline', variant: 'info' },
  UNCONFIRMED: { label: 'Unconfirmed', variant: 'danger' },
  SUCCEEDED: { label: 'Cancelled', variant: 'success' },
  FAILED: { label: 'Failed', variant: 'danger' },
  REJECTED: { label: 'Airline declined', variant: 'neutral' },
  WITHDRAWN: { label: 'Withdrawn', variant: 'neutral' },
}
export const CANCELLATION_STATUSES = Object.keys(STATUS_META) as FlightCancellationStatus[]

// "Refund pending" is only said once VeloxVerse says PENDING / ISSUED.
const REFUND_META: Record<FlightCancellationRefundStatus, Meta> = {
  NONE: { label: 'No refund yet', variant: 'neutral' },
  PENDING_DECISION: { label: 'Refund not decided', variant: 'warning' },
  PENDING: { label: 'Refund processing', variant: 'info' },
  ISSUED: { label: 'Refund issued', variant: 'success' },
  NOT_DUE: { label: 'No refund due', variant: 'neutral' },
  REVIEW: { label: 'Refund needs a person', variant: 'danger' },
}
export const CANCELLATION_REFUND_STATUSES = Object.keys(REFUND_META) as FlightCancellationRefundStatus[]

/** A value this CRM doesn't know yet shows as sent. */
export const cancellationStatusMeta = (s: string): Meta => STATUS_META[s as FlightCancellationStatus] ?? { label: s, variant: 'neutral' }
export const refundStatusMeta = (s: string): Meta => REFUND_META[s as FlightCancellationRefundStatus] ?? { label: s, variant: 'neutral' }

export const modeLabel = (m: FlightCancellationMode | string) =>
  m === 'API' ? 'Through TravelFusion' : m === 'STAFF_REQUEST' ? 'Staff cancel with the airline' : m

/** What the status means for staff — shown on the detail page. */
export function statusExplanation(c: Pick<FlightCancellation, 'status' | 'mode' | 'refundStatus'>): string | null {
  switch (c.status) {
    case 'REQUESTED':
      return 'Nothing is cancelled yet. Cancel it with the airline first, then record what they told you.'
    case 'UNCONFIRMED':
      return "TravelFusion couldn't confirm this cancellation. We keep checking every few minutes. Check with TravelFusion support, then record the outcome."
    case 'STARTING':
    case 'IN_PROGRESS':
      return 'The cancellation is with the airline. The refund starts automatically once the airline confirms.'
    case 'SUCCEEDED':
      return c.refundStatus === 'REVIEW'
        ? "The booking is cancelled, but the airline's amounts were missing or didn't fit. A person must settle the refund."
        : null
    default:
      return null
  }
}

/** The status where staff record what the airline decided. */
export const canRecordOutcome = (c: Pick<FlightCancellation, 'status'>) => c.status === 'REQUESTED' || c.status === 'UNCONFIRMED'

/** Needs a person: open requests, unconfirmed ones and anything VeloxVerse flagged. */
export const needsAction = (c: Pick<FlightCancellation, 'status' | 'needsReview'>) =>
  c.status === 'REQUESTED' || c.status === 'UNCONFIRMED' || c.needsReview

/** Oldest request first. */
export const byOldestRequest = (a: Pick<FlightCancellation, 'requestedAt'>, b: Pick<FlightCancellation, 'requestedAt'>) =>
  Date.parse(a.requestedAt) - Date.parse(b.requestedAt)

/** Departure is today or within the next 48 hours (the date is a calendar date, read as local). */
export function departsSoon(departureDate: string | null | undefined, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(departureDate ?? '')
  if (!m) return false
  const startOfDay = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
  const endOfDay = startOfDay + 86_400_000
  return endOfDay > now.getTime() && startOfDay <= now.getTime() + 48 * 3_600_000
}

export const amountsLine = (a: CancellationAmounts | null | undefined) =>
  a
    ? {
        paid: centsIn(a.paidCents, a.currency),
        refund: centsIn(a.refundCents, a.currency),
        fee: centsIn(a.feeCents, a.currency),
      }
    : null

/** "staff:ops@x.com" → "Staff · ops@x.com". */
export function actorLabel(by: string | null | undefined): string {
  if (!by) return '—'
  if (by.startsWith('staff:')) return `Staff · ${by.slice(6)}`
  return by.charAt(0).toUpperCase() + by.slice(1)
}

export function eventLabel(event: string): string {
  const words = event.replace(/[_-]+/g, ' ').trim().toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export const AIRLINE_AMOUNTS_NOTE = 'The airline refunds this much and keeps this fee, in the airline’s currency.'

// ── Money typed by staff → cents (text parsing only, no arithmetic on amounts) ──
/** "8000", "8000.5", "8000.50" → 800000 / 800050; null when not a plain amount with up to 2 decimals. */
export function parseMajorToCents(text: string): number | null {
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.trim())
  if (!m) return null
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || '0')
  return Number.isSafeInteger(cents) ? cents : null
}

// ── Record outcome form ─────────────────────────────────────────────
export type OutcomeChoice = RecordCancellationOutcomeInput['outcome']

export interface OutcomeForm {
  refund: string
  fee: string
  currency: string
  supplierCancelRef: string
  note: string
  confirmed: boolean
}
export const EMPTY_OUTCOME_FORM: OutcomeForm = { refund: '', fee: '', currency: '', supplierCancelRef: '', note: '', confirmed: false }

export type OutcomeField = 'refund' | 'fee' | 'currency' | 'supplierCancelRef' | 'note' | 'confirmedWithSupplier'

export const NOTE_MIN = 10
export const NOTE_MAX = 1000
const CURRENCY_PATTERN = /^[A-Za-z]{3}$/

const noteError = (note: string): string | undefined => {
  const n = note.trim().length
  if (n < NOTE_MIN) return `Say how you confirmed this (at least ${NOTE_MIN} characters).`
  if (n > NOTE_MAX) return `Use at most ${NOTE_MAX} characters.`
  return undefined
}

/** The rules VeloxVerse applies to the shape; whether refund + fee match the fare is the server's call. */
export function outcomeFormErrors(outcome: OutcomeChoice, form: OutcomeForm): Partial<Record<OutcomeField, string>> {
  const errors: Partial<Record<OutcomeField, string>> = {}
  if (outcome === 'CANCELLED') {
    if (parseMajorToCents(form.refund) === null) errors.refund = 'Enter the refund as a number, e.g. 8000 or 8000.50. Use 0 if there is none.'
    if (parseMajorToCents(form.fee) === null) errors.fee = 'Enter the airline fee as a number, e.g. 2000 or 2000.50. Use 0 if there is none.'
    if (form.currency.trim() && !CURRENCY_PATTERN.test(form.currency.trim())) errors.currency = 'Use a 3-letter currency code such as INR.'
    if (form.supplierCancelRef.trim().length > 100) errors.supplierCancelRef = 'Use at most 100 characters.'
  }
  const n = noteError(form.note)
  if (n) errors.note = n
  if (!form.confirmed) errors.confirmedWithSupplier = 'Confirm that you checked this with the airline.'
  return errors
}

/** The request body, or null while the form is not valid. */
export function outcomeBody(outcome: OutcomeChoice, form: OutcomeForm): RecordCancellationOutcomeInput | null {
  if (Object.keys(outcomeFormErrors(outcome, form)).length) return null
  const common = { note: form.note.trim(), confirmedWithSupplier: true as const }
  if (outcome === 'REJECTED') return { outcome, ...common }
  const refundCents = parseMajorToCents(form.refund)
  const feeCents = parseMajorToCents(form.fee)
  if (refundCents === null || feeCents === null) return null
  const currency = form.currency.trim().toUpperCase()
  const ref = form.supplierCancelRef.trim()
  return {
    outcome,
    refundCents,
    feeCents,
    ...(currency ? { currency } : {}),
    ...(ref ? { supplierCancelRef: ref } : {}),
    ...common,
  }
}

/** The toast after recording an outcome — says what actually happened, never more. */
export function outcomeToast(c: FlightCancellation): { type: 'success' | 'info' | 'error'; title: string; message: string } {
  if (c.status === 'REJECTED') {
    return { type: 'info', title: 'Recorded: airline declined', message: `${c.reference} is closed. The booking stays confirmed and the customer is emailed.` }
  }
  if (c.status === 'SUCCEEDED') {
    if (c.refundStatus === 'REVIEW') {
      return { type: 'error', title: 'Cancelled — refund needs a person', message: `${c.reference}: settle the refund with the refund tools.` }
    }
    if (c.refundStatus === 'ISSUED') return { type: 'success', title: 'Cancelled — refund issued', message: `${c.reference} is closed.` }
    if (c.refundStatus === 'PENDING') return { type: 'success', title: 'Cancelled — refund processing', message: `${c.reference} is closed. The refund is on its way.` }
    return { type: 'success', title: 'Booking cancelled', message: `${c.reference} is closed.` }
  }
  return { type: 'info', title: 'Outcome recorded', message: `${c.reference} is now ${cancellationStatusMeta(c.status).label.toLowerCase()}.` }
}

/** Whether a calendar departure date is still ahead (a hint only — the server decides eligibility). */
export function notDeparted(departureDate: string | null | undefined, now = new Date()): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(departureDate ?? '')
  if (!m) return true
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() + 86_400_000 > now.getTime()
}
