// VeloxTravel Flexi add-on: card text and the rules for the form. Amounts are AUD cents.
import { centsIn } from './flightBookings'
import { parseMajorToCents } from './flightCancellations'
import {
  CONDITION_KEYS,
  conditionsErrors,
  conditionsFormFrom,
  conditionsFrom,
  isPercent,
  ruleConditions,
  tripCondition,
  type ConditionsForm,
} from './flightMargin'
import type { FlexiExtra, FlexiTerms, FlightFlexiConfig, PricingRule } from './types'

export const EXTRA_LABELS: Record<FlexiExtra, string> = { seat: 'Free seat', meal: 'Free meal', baggage: 'Free baggage' }
const EXTRAS = Object.keys(EXTRA_LABELS) as FlexiExtra[]

export const flexiConfigOf = (rule: Pick<PricingRule, 'config'>) => rule.config as unknown as FlightFlexiConfig

/** "free seat, meal · 25% of cancellation fee · cap AUD 60.00" */
export function flexiBenefits(c: Partial<Pick<FlexiTerms, 'free' | 'cancelPercent' | 'changePercent' | 'capCents'>>): string {
  return [
    c.free?.length ? `free ${c.free.join(', ')}` : '',
    c.cancelPercent ? `${c.cancelPercent}% of cancellation fee` : '',
    c.changePercent ? `${c.changePercent}% of date change fee` : '',
    `cap ${centsIn(c.capCents ?? 0, 'AUD')}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "Flexi · AUD 15.00 per passenger · … · cap AUD 60.00" / "QF · Flexi not sold" */
export function flexiSummary(c: FlightFlexiConfig): string {
  const where = [...tripCondition(c), ...ruleConditions(c)]
  if (!c.available) {
    const named = c.airlines?.length ? [c.airlines.join(', '), ...tripCondition(c), ...ruleConditions({ ...c, airlines: undefined })] : where
    return [...(named.length ? named : ['All flights']), 'Flexi not sold'].join(' · ')
  }
  const price = `${centsIn(c.addOnCents ?? 0, 'AUD')} per ${c.per === 'BOOKING' ? 'booking' : 'passenger'}`
  return ['Flexi', price, flexiBenefits(c), ...where].join(' · ')
}

export interface FlexiForm extends ConditionsForm {
  available: boolean
  /** AUD, as typed. Never pre-filled: no amount is a default. */
  addOn: string
  per: 'PASSENGER' | 'BOOKING'
  free: FlexiExtra[]
  cancelPercent: string
  changePercent: string
  cap: string
}
export type FlexiFormErrors = Partial<Record<keyof FlexiForm, string>>

const dollars = (cents: number | undefined) => (cents != null ? (cents / 100).toFixed(2) : '')

export function flexiFormFrom(config: Partial<FlightFlexiConfig> = {}): FlexiForm {
  return {
    ...conditionsFormFrom(config),
    available: config.available ?? true,
    addOn: dollars(config.addOnCents),
    per: config.per ?? 'PASSENGER',
    free: config.free ?? [],
    cancelPercent: config.cancelPercent != null ? String(config.cancelPercent) : '',
    changePercent: config.changePercent != null ? String(config.changePercent) : '',
    cap: dollars(config.capCents),
  }
}

function amountError(text: string): string | undefined {
  if (!text.trim()) return 'Enter an amount in AUD.'
  const cents = parseMajorToCents(text)
  if (cents === null) return 'Enter dollars and whole cents, e.g. 15 or 15.00.'
  return cents < 1 || cents > 100_000 ? 'Use AUD 0.01 to 1,000.00.' : undefined
}

export function flexiFormErrors(form: FlexiForm): FlexiFormErrors {
  const errors: FlexiFormErrors = conditionsErrors(form)
  if (!form.available) return errors
  const addOn = amountError(form.addOn)
  const cap = amountError(form.cap)
  if (addOn) errors.addOn = addOn
  if (cap) errors.cap = cap
  for (const f of ['cancelPercent', 'changePercent'] as const) {
    if (form[f].trim() && !isPercent(form[f])) errors[f] = 'Enter a percentage from 0 to 100.'
  }
  return errors
}

/** Velox can lose money on a booking: worth a warning, not a refusal. */
export function capAboveAddOn(form: FlexiForm): boolean {
  const cap = parseMajorToCents(form.cap)
  const addOn = parseMajorToCents(form.addOn)
  return form.available && !!cap && !!addOn && cap > addOn
}

const FORM_KEYS = [...CONDITION_KEYS, 'available', 'addOnCents', 'per', 'free', 'cancelPercent', 'changePercent', 'capCents']

/** The WHOLE config, or null while the form is not valid. "Not sold" sends the conditions only. */
export function flexiConfigFrom(form: FlexiForm, original: Record<string, unknown> = {}): FlightFlexiConfig | null {
  if (Object.keys(flexiFormErrors(form)).length) return null
  if (!form.available) return { available: false, ...conditionsFrom(form) }
  return {
    ...Object.fromEntries(Object.entries(original).filter(([k]) => !FORM_KEYS.includes(k))),
    available: true,
    addOnCents: parseMajorToCents(form.addOn)!,
    per: form.per,
    free: EXTRAS.filter((x) => form.free.includes(x)),
    cancelPercent: Number(form.cancelPercent),
    changePercent: Number(form.changePercent),
    capCents: parseMajorToCents(form.cap)!,
    ...conditionsFrom(form),
  }
}
