import { describe, it, expect } from 'vitest'
import {
  EMPTY_OUTCOME_FORM,
  actorLabel,
  byOldestRequest,
  canRecordOutcome,
  cancellationStatusMeta,
  departsSoon,
  needsAction,
  notDeparted,
  outcomeBody,
  outcomeFormErrors,
  outcomeToast,
  parseMajorToCents,
  refundStatusMeta,
  statusExplanation,
} from './flightCancellations'
import type { FlightCancellation } from './types'

const cancelled = { refund: '8000', fee: '2000.50', currency: '', supplierCancelRef: '', note: 'Airline confirmed by phone, ref AB12CD', confirmed: true }

describe('parseMajorToCents', () => {
  it('turns plain amounts into whole cents without float maths', () => {
    expect(parseMajorToCents('8000')).toBe(800_000)
    expect(parseMajorToCents('8000.5')).toBe(800_050)
    expect(parseMajorToCents(' 0.07 ')).toBe(7)
    expect(parseMajorToCents('0')).toBe(0)
    expect(parseMajorToCents('19.99')).toBe(1_999)
  })
  it('rejects anything else', () => {
    for (const bad of ['', '-1', '1.234', '1,000', 'abc', '1e3', '.5', '1.']) expect(parseMajorToCents(bad), bad).toBeNull()
  })
})

describe('record outcome form', () => {
  it('Cancelled needs refund, fee, note and the checkbox; zero is allowed', () => {
    expect(Object.keys(outcomeFormErrors('CANCELLED', EMPTY_OUTCOME_FORM)).sort()).toEqual(['confirmedWithSupplier', 'fee', 'note', 'refund'])
    expect(outcomeFormErrors('CANCELLED', { ...cancelled, refund: '0', fee: '0' })).toEqual({})
  })
  it('Declined needs only a note and the checkbox', () => {
    expect(Object.keys(outcomeFormErrors('REJECTED', EMPTY_OUTCOME_FORM)).sort()).toEqual(['confirmedWithSupplier', 'note'])
  })
  it('the note needs at least 10 characters', () => {
    expect(outcomeFormErrors('REJECTED', { ...cancelled, note: ' too short ' }).note).toBeTruthy()
  })
  it('builds the body in cents, omitting empty optional fields', () => {
    expect(outcomeBody('CANCELLED', cancelled)).toEqual({
      outcome: 'CANCELLED',
      refundCents: 800_000,
      feeCents: 200_050,
      note: 'Airline confirmed by phone, ref AB12CD',
      confirmedWithSupplier: true,
    })
    expect(outcomeBody('CANCELLED', { ...cancelled, currency: 'inr', supplierCancelRef: ' AB12CD ' })).toMatchObject({ currency: 'INR', supplierCancelRef: 'AB12CD' })
    expect(outcomeBody('REJECTED', cancelled)).toEqual({ outcome: 'REJECTED', note: cancelled.note, confirmedWithSupplier: true })
  })
  it('sends nothing while invalid', () => {
    expect(outcomeBody('CANCELLED', { ...cancelled, confirmed: false })).toBeNull()
    expect(outcomeBody('CANCELLED', { ...cancelled, fee: '' })).toBeNull()
    expect(outcomeBody('CANCELLED', { ...cancelled, currency: 'RUPEES' })).toBeNull()
  })
})

describe('labels', () => {
  it('never calls a request a cancellation', () => {
    expect(cancellationStatusMeta('REQUESTED').label).toMatch(/not cancelled yet/i)
    expect(cancellationStatusMeta('SUCCEEDED').label).toBe('Cancelled')
    expect(cancellationStatusMeta('REJECTED').label).toBe('Airline declined')
  })
  it('only says a refund is processing or issued when it is', () => {
    expect(refundStatusMeta('PENDING_DECISION').label).not.toMatch(/processing|issued/i)
    expect(refundStatusMeta('NONE').label).not.toMatch(/processing|issued/i)
    expect(refundStatusMeta('PENDING').label).toMatch(/processing/i)
    expect(refundStatusMeta('ISSUED').label).toMatch(/issued/i)
  })
  it('shows an unknown value as sent', () => {
    expect(cancellationStatusMeta('NEW_THING').label).toBe('NEW_THING')
    expect(refundStatusMeta('NEW_THING').label).toBe('NEW_THING')
  })
  it('explains the status', () => {
    expect(statusExplanation({ status: 'REQUESTED', mode: 'STAFF_REQUEST', refundStatus: 'NONE' })).toMatch(/cancel it with the airline first|Nothing is cancelled/i)
    expect(statusExplanation({ status: 'UNCONFIRMED', mode: 'API', refundStatus: 'NONE' })).toMatch(/TravelFusion/)
    expect(statusExplanation({ status: 'SUCCEEDED', mode: 'API', refundStatus: 'REVIEW' })).toMatch(/person must settle/)
    expect(statusExplanation({ status: 'SUCCEEDED', mode: 'API', refundStatus: 'ISSUED' })).toBeNull()
    expect(statusExplanation({ status: 'FAILED', mode: 'API', refundStatus: 'NONE' })).toBeNull()
  })
  it('labels who did it', () => {
    expect(actorLabel('staff:ops@example.com')).toBe('Staff · ops@example.com')
    expect(actorLabel('customer')).toBe('Customer')
    expect(actorLabel('system')).toBe('System')
  })
})

describe('rules', () => {
  it('only REQUESTED and UNCONFIRMED can have an outcome recorded', () => {
    expect(canRecordOutcome({ status: 'REQUESTED' })).toBe(true)
    expect(canRecordOutcome({ status: 'UNCONFIRMED' })).toBe(true)
    for (const status of ['STARTING', 'IN_PROGRESS', 'SUCCEEDED', 'FAILED', 'REJECTED', 'WITHDRAWN'] as const) expect(canRecordOutcome({ status }), status).toBe(false)
  })
  it('needs action: open, unconfirmed or flagged', () => {
    expect(needsAction({ status: 'REQUESTED', needsReview: false })).toBe(true)
    expect(needsAction({ status: 'UNCONFIRMED', needsReview: false })).toBe(true)
    expect(needsAction({ status: 'SUCCEEDED', needsReview: true })).toBe(true)
    expect(needsAction({ status: 'SUCCEEDED', needsReview: false })).toBe(false)
  })
  it('sorts the oldest request first', () => {
    const rows = [{ requestedAt: '2026-12-03T00:00:00Z' }, { requestedAt: '2026-12-01T00:00:00Z' }, { requestedAt: '2026-12-02T00:00:00Z' }]
    expect(rows.sort(byOldestRequest).map((r) => r.requestedAt.slice(8, 10))).toEqual(['01', '02', '03'])
  })
  it('highlights departures within 48 hours, today included, not past or later ones', () => {
    const now = new Date(2026, 11, 8, 15, 0)
    expect(departsSoon('2026-12-08', now)).toBe(true)
    expect(departsSoon('2026-12-10', now)).toBe(true)
    expect(departsSoon('2026-12-11', now)).toBe(false)
    expect(departsSoon('2026-12-07', now)).toBe(false)
    expect(departsSoon(null, now)).toBe(false)
  })
  it('notDeparted is a hint that treats today as still ahead', () => {
    const now = new Date(2026, 11, 8, 15, 0)
    expect(notDeparted('2026-12-08', now)).toBe(true)
    expect(notDeparted('2026-12-07', now)).toBe(false)
  })
})

describe('outcomeToast', () => {
  const c = (over: Partial<FlightCancellation>) => ({ reference: 'FC-1', status: 'SUCCEEDED', refundStatus: 'ISSUED', ...over }) as FlightCancellation
  it('says what happened, no more', () => {
    expect(outcomeToast(c({}))).toMatchObject({ type: 'success', title: expect.stringMatching(/refund issued/i) })
    expect(outcomeToast(c({ refundStatus: 'PENDING' })).title).toMatch(/processing/i)
    expect(outcomeToast(c({ refundStatus: 'REVIEW' })).type).toBe('error')
    expect(outcomeToast(c({ status: 'REJECTED', refundStatus: 'NONE' })).message).toMatch(/stays confirmed/)
  })
})
