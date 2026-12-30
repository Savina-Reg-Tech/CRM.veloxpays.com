import { describe, it, expect } from 'vitest'
import {
  legNotes,
  EMPTY_RESOLVE_FORM,
  flightBookingPath,
  flightStatusMeta,
  listPrice,
  refundPreview,
  relativeTime,
  resolveBody,
  resolveFormErrors,
  resolvedToast,
  reviewReasonInfo,
} from './flightBookings'
import type { FlightBookingDetail, FlightPayment, FlightPricing } from './types'

const payment = (over: Partial<FlightPayment> = {}): FlightPayment => ({
  id: 'p1',
  status: 'FULFILLED',
  amountCents: 45_000,
  currency: 'AUD',
  cardAmountCents: 45_000,
  cardCurrency: 'AUD',
  creditAppliedCents: 0,
  ...over,
})

const form = { pnr: ' ab12cd ', supplierBookingRef: '', note: '  Confirmed by phone with TF.  ', confirmed: true }

describe('close-booking form', () => {
  it('Succeeded needs a PNR, a note and the checkbox', () => {
    expect(Object.keys(resolveFormErrors('SUCCEEDED', EMPTY_RESOLVE_FORM)).sort()).toEqual(['confirmedWithSupplier', 'note', 'pnr'])
    expect(resolveBody('SUCCEEDED', { ...form, pnr: '' })).toBeNull()
    expect(resolveBody('SUCCEEDED', { ...form, confirmed: false })).toBeNull()
    expect(resolveBody('SUCCEEDED', { ...form, note: '    short    ' })).toBeNull()
  })

  it('accepts only 3–20 letters, numbers or "-" as a PNR', () => {
    for (const pnr of ['ab', 'a'.repeat(21), 'AB 123', 'AB_123', 'AB/12']) expect(resolveBody('SUCCEEDED', { ...form, pnr }), pnr).toBeNull()
    for (const pnr of ['abc', 'A'.repeat(20), 'AB-12']) expect(resolveBody('SUCCEEDED', { ...form, pnr }), pnr).not.toBeNull()
  })

  it('limits the note to 10–1000 characters after trimming', () => {
    expect(resolveBody('FAILED', { ...form, note: 'x'.repeat(10) })).not.toBeNull()
    expect(resolveBody('FAILED', { ...form, note: 'x'.repeat(1000) })).not.toBeNull()
    expect(resolveBody('FAILED', { ...form, note: 'x'.repeat(9) })).toBeNull()
    expect(resolveBody('FAILED', { ...form, note: 'x'.repeat(1001) })).toBeNull()
  })

  it('sends exactly the fields VeloxVerse expects, trimmed', () => {
    expect(resolveBody('SUCCEEDED', form)).toEqual({
      outcome: 'SUCCEEDED',
      pnr: 'AB12CD',
      note: 'Confirmed by phone with TF.',
      confirmedWithSupplier: true,
    })
    expect(resolveBody('SUCCEEDED', { ...form, supplierBookingRef: ' SUP-9 ' })).toMatchObject({ supplierBookingRef: 'SUP-9' })
    // A PNR typed before switching outcome is never sent with Failed.
    expect(resolveBody('FAILED', form)).toEqual({ outcome: 'FAILED', note: 'Confirmed by phone with TF.', confirmedWithSupplier: true })
  })
})

describe('refundPreview', () => {
  // Intl puts a non-breaking space between the currency code and the figure.
  const plain = (p: FlightPayment) => JSON.parse(JSON.stringify(refundPreview(p)).replace(/\s/g, ' '))

  it('shows the payment amount', () => {
    expect(plain(payment())).toEqual({ kind: 'full', total: 'AUD 450.00', breakdown: null })
  })

  it('includes wallet credit in the total and says how it splits', () => {
    expect(plain(payment({ amountCents: 40_000, creditAppliedCents: 5_000 }))).toEqual({
      kind: 'full',
      total: 'AUD 450.00',
      breakdown: 'AUD 400.00 paid + AUD 50.00 wallet credit.',
    })
  })

  it('mentions the card charge when the card was charged in another currency', () => {
    const r = refundPreview(payment({ currency: 'INR', amountCents: 2_500_000, cardAmountCents: 45_000 }))
    expect(r.kind === 'full' && r.breakdown).toContain('AUD')
  })

  it('promises nothing when there is no payment or it cannot be refunded', () => {
    expect(refundPreview(null).kind).toBe('check')
    for (const status of ['REFUNDED', 'REFUNDING', 'FAILED', 'INITIATED']) expect(refundPreview(payment({ status })).kind, status).toBe('check')
    expect(refundPreview(payment({ status: 'FULFILLING' })).kind).toBe('full')
  })
})

describe('refundPreview with pricing', () => {
  const plain = (...a: Parameters<typeof refundPreview>) => JSON.parse(JSON.stringify(refundPreview(...a)).replace(/\s/g, ' '))
  const pricing = (over: Partial<FlightPricing> = {}): FlightPricing => ({
    airline: { amountCents: 100_000, currency: 'INR' },
    approved: { amountCents: 50_000, currency: 'USD' },
    credit: { amountCents: 10_000, currency: 'USD' },
    payment: { amountCents: 40_000, currency: 'USD' },
    card: { amountCents: 62_000, currency: 'AUD' },
    paymentState: 'paid',
    refunds: [],
    historical: false,
    ...over,
  })

  it('refunds the full approved total, not only the card portion', () => {
    const r = plain(payment({ currency: 'USD', amountCents: 40_000, creditAppliedCents: 10_000 }), pricing())
    expect(r).toEqual({
      kind: 'full',
      total: 'USD 500.00',
      breakdown: 'AUD 620.00 to the card. USD 100.00 as account credit.',
    })
  })

  it('never promises the promo discount back', () => {
    const paid = payment({ currency: 'USD', amountCents: 38_000, creditAppliedCents: 10_000, promoDiscountCents: 2_000, promoCode: 'FLY20' })
    const promo = { amountCents: 2_000, currency: 'USD', code: 'FLY20' }
    expect(plain(paid, pricing({ promo, payment: { amountCents: 38_000, currency: 'USD' } })).total).toBe('USD 480.00')
  })

  it('falls back to the payment for a historical booking', () => {
    const r = plain(payment(), pricing({ approved: null, historical: true }))
    expect(r.total).toBe('AUD 450.00')
  })
})

describe('listPrice', () => {
  const fare = { amountCents: 100_000, currency: 'INR' }
  it('shows the customer total with the airline fare under it', () => {
    const p = listPrice({ fare, pricing: { approved: { amountCents: 5_000, currency: 'USD' }, airline: fare } as FlightPricing })
    expect(p.main).toContain('50.00')
    expect(p.sub).toContain('Airline fare')
  })
  it('shows only the labelled airline fare when there is no approved total', () => {
    expect(listPrice({ fare })).toMatchObject({ sub: 'Airline fare' })
  })
})

describe('resolvedToast', () => {
  const closed = (over: Partial<FlightBookingDetail>) =>
    ({
      orderNo: 'FLT-1',
      status: 'FAILED',
      needsReview: false,
      reviewReason: null,
      refundState: 'issued',
      resolution: { outcome: 'FAILED' },
      ...over,
    }) as FlightBookingDetail

  it('says refunded only when the refund was issued', () => {
    expect(resolvedToast(closed({})).title).toBe('Marked as failed — refund issued')
    expect(resolvedToast(closed({ refundState: 'pending' }))).toMatchObject({ type: 'info', title: 'Marked as failed — refund pending' })
    expect(resolvedToast(closed({ refundState: null, needsReview: true, reviewReason: 'refund_no_payment' }))).toMatchObject({ type: 'error' })
    expect(resolvedToast(closed({ status: 'SUCCEEDED', resolution: { outcome: 'SUCCEEDED' } as never })).title).toBe('Marked as succeeded')
  })
})

describe('labels', () => {
  it('maps review reasons and shows unknown ones as sent', () => {
    expect(reviewReasonInfo('unconfirmed_too_long')?.label).toBe('Unconfirmed for over 72 hours')
    expect(reviewReasonInfo('something_new')).toEqual({ label: 'something_new', check: null })
    expect(reviewReasonInfo(null)).toBeNull()
    expect(flightStatusMeta('BOOKING_IN_PROGRESS').label).toBe('Booking in progress')
    expect(flightStatusMeta('NEW_ONE').label).toBe('NEW_ONE')
  })

  it('formats the flagged age', () => {
    const now = Date.parse('2026-11-30T12:00:00Z')
    const ago = (ms: number) => relativeTime(new Date(now - ms).toISOString(), now)
    expect(ago(5_000)).toBe('just now')
    expect(ago(60_000)).toBe('1 minute ago')
    expect(ago(3 * 3_600_000)).toBe('3 hours ago')
    expect(ago(3 * 86_400_000)).toBe('3 days ago')
    expect(ago(45 * 86_400_000)).toBe('45 days ago')
    expect(relativeTime(null, now)).toBe('—')
  })

  it('encodes the order number in the path', () => {
    expect(flightBookingPath('FLT 1/2')).toBe('/dashboard/veloxverse/flight-bookings/FLT%201%2F2')
  })
})

describe('legNotes', () => {
  const leg = { direction: 'outward' as const, flightNumber: '1', origin: 'SYD', destination: 'SIN', departs: null, arrives: null }
  it('says nothing for a non-stop flight, and names each same-plane stop', () => {
    expect(legNotes(leg)).toEqual([])
    expect(legNotes({ ...leg, stopsOnTheWay: [{ airport: 'DRW', minutes: 45 }, {}], mayStayOnPlane: true })).toEqual([
      'Stops in DRW for 45 min · same plane',
      'Stops once on the way · same plane',
      'May not need to change planes in SIN',
    ])
    expect(legNotes({ ...leg, otherStops: [{ name: 'Alice Springs' }] })).toEqual(['Stops in Alice Springs · same plane'])
  })
})
