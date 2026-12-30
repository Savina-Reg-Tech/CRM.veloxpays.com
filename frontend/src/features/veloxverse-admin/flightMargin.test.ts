import { describe, it, expect } from 'vitest'
import { amountRows, feeNote } from './flightCancellations'
import { marginConditions, marginConfigFrom, marginFormErrors, marginFormFrom, veloxTermsLabel } from './flightMargin'
import { capAboveAddOn, flexiConfigFrom, flexiFormErrors, flexiFormFrom, flexiSummary } from './flightFlexi'
import type { CancellationAmounts, FlightVeloxCharges } from './types'

const plain = (s: string) => s.replace(/\u00a0/g, ' ')
const form = (over = {}) => ({ ...marginFormFrom({ percent: 5 }), ...over })

describe('margin form', () => {
  it('accepts the limits and refuses anything outside them', () => {
    for (const percent of ['0', '100', '2.5']) expect(marginFormErrors(form({ percent }))).toEqual({})
    for (const percent of ['', '-1', '100.1', 'abc']) expect(marginFormErrors(form({ percent })).percent, percent).toBeTruthy()
    for (const amount of ['0', '15', '1000.00']) expect(marginFormErrors(form({ type: 'FIXED', amount }))).toEqual({})
    for (const amount of ['', '12.345', '1000.01', '-5']) expect(marginFormErrors(form({ type: 'FIXED', amount })).amount, amount).toBeTruthy()
  })

  it('checks the codes', () => {
    const errors = marginFormErrors(form({ airlines: 'QF, Air Asia', countries: 'AUS', origin: 'SY', destination: 'ME' }))
    expect(Object.keys(errors).sort()).toEqual(['airlines', 'countries', 'destination', 'origin'])
    expect(marginFormErrors(form({ origin: 'syd', destination: 'SYD' })).destination).toBeTruthy()
  })

  it('leaves out empty conditions and the other type’s fields', () => {
    expect(marginConfigFrom(form({ amount: '15', countInfants: true }))).toEqual({ tier: 'SAVER', trip: 'ANY', type: 'PERCENT', percent: 5 })
  })
})

it('describes one end of a route as "to or from"', () => {
  expect(marginConditions({ tier: 'SAVER', trip: 'ANY', type: 'FIXED', amountCents: 1, destination: 'MEL', countInfants: true })).toEqual(['Infants charged too', 'To or from MEL'])
})

it('explains the margin on a booking', () => {
  const velox = (terms: Partial<FlightVeloxCharges['terms']>): FlightVeloxCharges => ({
    marginCents: 1, addOnCents: 0, currency: 'INR', refundOption: 'B', terms: { ruleId: 'r', tier: 'SAVER', type: 'FIXED', amountCents: 1500, units: 3, ...terms },
  })
  const three = { adults: 2, children: 1, infants: 0 }
  expect(plain(veloxTermsLabel(velox({}), three))).toBe('Saver · AUD 15.00 × 3 passengers')
  expect(plain(veloxTermsLabel(velox({ units: 6 }), three))).toBe('Saver · AUD 15.00 × 6 passenger flights (each direction charged)')
  expect(veloxTermsLabel(velox({ type: 'PERCENT', percent: 5, units: 1 }), three)).toBe('Saver · 5%')
})

it('says so when a Flexi booking had no margin rule', () => {
  const velox: FlightVeloxCharges = {
    marginCents: 0, addOnCents: 1000, currency: 'AUD', refundOption: 'B', terms: { ruleId: '', tier: 'FLEXI', type: 'FIXED', amountCents: 0, units: 0 },
  }
  expect(veloxTermsLabel(velox, { adults: 1, children: 0, infants: 0 })).toBe('Flexi · no margin rule applied')
})

describe('cancellation amounts', () => {
  const rows = (a: Omit<CancellationAmounts, 'currency'>) => amountRows({ currency: 'AUD', ...a }).map(([l, v]) => `${l} ${plain(v)}`)
  it('looks as before when Velox kept and paid nothing', () => {
    const a = { paidCents: 24_500, refundCents: 15_000, feeCents: 9_500 }
    expect(rows(a)).toEqual(['Paid AUD 245.00', 'Refund AUD 150.00', 'Fee kept by the airline AUD 95.00'])
    expect(feeNote({ currency: 'AUD', ...a })).toContain('Velox adds none')
  })
  it('splits what Velox kept', () => {
    expect(rows({ paidCents: 24_500, refundCents: 15_000, feeCents: 9_500, veloxKeptCents: 4_500 })).toEqual([
      'Paid AUD 245.00', 'Refund AUD 150.00', 'Airline fee AUD 50.00', 'Velox charges kept AUD 45.00',
    ])
  })
  it('adds up on a Flexi booking: 117 − 40 + 20 − 12 = 85', () => {
    const a = { paidCents: 11_700, refundCents: 8_500, feeCents: 3_200, veloxKeptCents: 1_200, veloxPaidCents: 2_000 }
    expect(rows(a)).toEqual([
      'Paid AUD 117.00', 'Airline fee AUD 40.00', 'Paid by Velox (Flexi) −AUD 20.00', 'Velox charges kept AUD 12.00', 'Refund AUD 85.00',
    ])
    expect(feeNote({ currency: 'AUD', ...a })).toContain('Flexi')
  })
  it('works when Velox paid and kept nothing', () => {
    expect(rows({ paidCents: 10_000, refundCents: 8_000, feeCents: 2_000, veloxPaidCents: 1_000 })).toEqual([
      'Paid AUD 100.00', 'Airline fee AUD 30.00', 'Paid by Velox (Flexi) −AUD 10.00', 'Refund AUD 80.00',
    ])
  })
})

describe('flexi rules', () => {
  const sold = { available: true, addOnCents: 1500, per: 'PASSENGER' as const, free: ['seat' as const, 'meal' as const], cancelPercent: 25, changePercent: 0, capCents: 6000, trip: 'ANY' as const }
  it('reads as one line', () => {
    expect(plain(flexiSummary(sold))).toBe('Flexi · AUD 15.00 per passenger · free seat, meal · 25% of cancellation fee · cap AUD 60.00')
    expect(plain(flexiSummary({ ...sold, per: 'BOOKING', free: [], trip: 'DOMESTIC', airlines: ['QF'] }))).toBe(
      'Flexi · AUD 15.00 per booking · 25% of cancellation fee · cap AUD 60.00 · Domestic · Airlines: QF',
    )
    expect(plain(flexiSummary({ ...sold, changePercent: 25 }))).toBe(
      'Flexi · AUD 15.00 per passenger · free seat, meal · 25% of cancellation fee · 25% of date change fee · cap AUD 60.00',
    )
    expect(flexiSummary({ ...sold, changePercent: 0 })).not.toContain('date change')
    expect(flexiSummary({ available: false, airlines: ['QF'], trip: 'ANY' })).toBe('QF · Flexi not sold')
    expect(flexiSummary({ available: false, trip: 'ANY' })).toBe('All flights · Flexi not sold')
  })
  it('has no default amounts, and needs a price and a cap', () => {
    const form = flexiFormFrom()
    expect([form.addOn, form.cap, form.cancelPercent, form.free]).toEqual(['', '', '', []])
    expect(Object.keys(flexiFormErrors(form)).sort()).toEqual(['addOn', 'cap'])
    for (const addOn of ['0', '1000.01', '1.234']) expect(flexiFormErrors({ ...flexiFormFrom(sold), addOn }).addOn, addOn).toBeTruthy()
    expect(flexiFormErrors({ ...flexiFormFrom(sold), cancelPercent: '101' }).cancelPercent).toBeTruthy()
  })
  it('sends everything back, or only the conditions when not sold', () => {
    const full = { ...sold, airlines: ['QF'], origin: 'SYD', later: 1 }
    expect(flexiConfigFrom(flexiFormFrom(full), full)).toEqual(full)
    expect(flexiConfigFrom({ ...flexiFormFrom(full), available: false, addOn: 'x' }, full)).toEqual({ available: false, trip: 'ANY', airlines: ['QF'], origin: 'SYD' })
  })
  it('warns only when the cap is above the add-on', () => {
    expect(capAboveAddOn(flexiFormFrom(sold))).toBe(true)
    expect(capAboveAddOn({ ...flexiFormFrom(sold), cap: '15' })).toBe(false)
    expect(capAboveAddOn(flexiFormFrom())).toBe(false)
  })
})
