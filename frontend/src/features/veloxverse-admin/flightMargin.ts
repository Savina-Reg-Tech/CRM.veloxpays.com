// VeloxTravel flight margin + refund option: labels, card text and the rules for the forms.
// Amounts are AUD cents. The server works out every price — nothing is converted or summed here.
import { auditError } from './audit'
import { centsIn } from './flightBookings'
import { parseMajorToCents } from './flightCancellations'
import type {
  FareTier,
  FlightBookingDetail,
  FlightCabin,
  FlightMarginConfig,
  FlightMarginPreviewInput,
  FlightRefundOption,
  FlightRuleConditions,
  FlightTrip,
  FlightVeloxCharges,
  PricingRule,
  VVRuleType,
} from './types'

export const FLIGHT_RULE_LABELS = {
  FLIGHT_MARGIN: 'Flight margin',
  FLIGHT_FLEXI: 'Flexi add-on',
  FLIGHT_CARDS: 'Flight fare cards',
  FLIGHT_REFUND_POLICY: 'Flight refund option',
} as const
export type FlightRuleType = keyof typeof FLIGHT_RULE_LABELS
export const FLIGHT_RULE_TYPES = Object.keys(FLIGHT_RULE_LABELS) as FlightRuleType[]

export const isFlightRuleType = (t: VVRuleType): t is FlightRuleType => t in FLIGHT_RULE_LABELS

export const TIER_LABELS: Record<FareTier, string> = { VV_SPECIAL: 'VV Special', SAVER: 'Saver', FLEXI: 'Flexi' }
export const TRIP_LABELS: Record<FlightTrip, string> = {
  DOMESTIC: 'Domestic',
  INTERNATIONAL: 'International',
  ANY: 'Domestic and international',
}
export const CABIN_LABELS: Record<FlightCabin, string> = {
  ECONOMY: 'Economy',
  PREMIUM_ECONOMY: 'Premium economy',
  BUSINESS: 'Business',
  FIRST: 'First',
}
export const REFUND_OPTIONS: Record<FlightRefundOption, string> = {
  A: 'Margin and Flexi add-on refunded',
  B: 'Margin refunded, Flexi add-on kept',
  C: 'Margin and Flexi add-on both kept',
}
export const DEFAULT_REFUND_OPTION: FlightRefundOption = 'B'

// ── Pricing page: old rules, and a fixed order for flights ──────────
/** Flights ignore the rule types the other services use. */
export const isOldFlightRule = (r: Pick<PricingRule, 'serviceType' | 'ruleType'>) => r.serviceType === 'FLIGHT' && !isFlightRuleType(r.ruleType)

const TIER_ORDER: FareTier[] = ['VV_SPECIAL', 'SAVER', 'FLEXI']
const TRIP_ORDER: FlightTrip[] = ['INTERNATIONAL', 'DOMESTIC', 'ANY']
/** A value this CRM doesn't know yet goes last. */
const rank = <T>(order: T[], value: T) => (order.includes(value) ? order.indexOf(value) : order.length)

/** Oldest first within a type. Nothing here changes when a rule is published, so the cards stay where they are. */
function byFlightOrder(a: PricingRule, b: PricingRule): number {
  if (a.ruleType === 'FLIGHT_MARGIN' && b.ruleType === 'FLIGHT_MARGIN') {
    const [x, y] = [marginConfigOf(a), marginConfigOf(b)]
    const order = rank(TIER_ORDER, x.tier) - rank(TIER_ORDER, y.tier) || rank(TRIP_ORDER, x.trip ?? 'ANY') - rank(TRIP_ORDER, y.trip ?? 'ANY')
    if (order) return order
  }
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)
}

/** Flight rules under their headings, empty headings left out. */
export function groupFlightRules(rules: PricingRule[]): Array<{ title: string; rules: PricingRule[] }> {
  const ofType = (t: FlightRuleType) => rules.filter((r) => r.ruleType === t)
  return [
    { title: 'Flight margin', rules: ofType('FLIGHT_MARGIN') },
    { title: 'Flexi add-on', rules: ofType('FLIGHT_FLEXI') },
    { title: 'Flight fare cards', rules: ofType('FLIGHT_CARDS') },
    { title: 'Refund policy', rules: ofType('FLIGHT_REFUND_POLICY') },
    { title: 'Old rules', rules: rules.filter(isOldFlightRule) },
  ]
    .filter((g) => g.rules.length > 0)
    .map((g) => ({ ...g, rules: g.rules.sort(byFlightOrder) }))
}

/** The server's own words, plus which field it refused when it says so. */
export function serverMessage(err: unknown, fallback: string): string {
  const { message, fieldErrors } = auditError(err, fallback)
  return [message, ...fieldErrors.map((f) => (f.field ? `${f.field}: ${f.message}` : f.message))].join(' ')
}

// ── Card text ───────────────────────────────────────────────────────
/** "Saver · Domestic · AUD 15.00 per passenger" */
export function marginSummary(c: FlightMarginConfig): string {
  return [
    TIER_LABELS[c.tier] ?? c.tier,
    TRIP_LABELS[c.trip ?? 'ANY'] ?? c.trip,
    c.type === 'FIXED' ? `${centsIn(c.amountCents ?? 0, 'AUD')} per passenger` : `${c.percent ?? 0}% of the airline fare`,
  ].join(' · ')
}

export const tripCondition = (c: FlightRuleConditions): string[] => (c.trip && c.trip !== 'ANY' ? [TRIP_LABELS[c.trip] ?? c.trip] : [])

/** What narrows a rule besides domestic / international, one short phrase each. */
export function ruleConditions(c: FlightRuleConditions): string[] {
  const out: string[] = []
  if (c.airlines?.length) out.push(`Airlines: ${c.airlines.join(', ')}`)
  if (c.cabins?.length) out.push(`Cabins: ${c.cabins.map((x) => CABIN_LABELS[x] ?? x).join(', ')}`)
  // A route matches in both directions, so one end alone means "to or from".
  if (c.origin && c.destination) out.push(`${c.origin} ⇄ ${c.destination}`)
  else if (c.origin || c.destination) out.push(`To or from ${c.origin || c.destination}`)
  if (c.countries?.length) out.push(`Departing from: ${c.countries.join(', ')}`)
  return out
}

/** Everything that narrows or changes a margin rule. */
export const marginConditions = (c: FlightMarginConfig): string[] => [
  ...(c.type === 'FIXED' && c.countInfants ? ['Infants charged too'] : []),
  ...(c.type === 'FIXED' && c.perDirection ? ['Each direction of a round trip'] : []),
  ...ruleConditions(c),
]

export const marginConfigOf = (rule: Pick<PricingRule, 'config'>) => rule.config as unknown as FlightMarginConfig

export function flightRuleSummary(rule: Pick<PricingRule, 'ruleType' | 'config'>): string {
  if (rule.ruleType === 'FLIGHT_REFUND_POLICY') {
    const option = rule.config.option as FlightRefundOption
    return `Option ${option} · ${REFUND_OPTIONS[option] ?? 'Unknown option'}`
  }
  const c = marginConfigOf(rule)
  return [marginSummary(c), ...marginConditions(c)].join(' · ')
}

// ── Conditions ("Only for…"), shared by the margin and Flexi forms ───
export interface ConditionsForm {
  trip: FlightTrip
  airlines: string
  cabins: FlightCabin[]
  origin: string
  destination: string
  countries: string
}
export type ConditionsFormErrors = Partial<Record<keyof ConditionsForm, string>>
export const CONDITION_KEYS = ['trip', 'airlines', 'cabins', 'origin', 'destination', 'countries']

export const conditionsFormFrom = (c: FlightRuleConditions): ConditionsForm => ({
  trip: c.trip ?? 'ANY',
  airlines: (c.airlines ?? []).join(', '),
  cabins: c.cabins ?? [],
  origin: c.origin ?? '',
  destination: c.destination ?? '',
  countries: (c.countries ?? []).join(', '),
})

// ── Margin form ─────────────────────────────────────────────────────
export interface MarginForm extends ConditionsForm {
  tier: FareTier
  type: FlightMarginConfig['type']
  percent: string
  /** AUD, as typed. */
  amount: string
  countInfants: boolean
  perDirection: boolean
}
export type MarginFormErrors = Partial<Record<keyof MarginForm, string>>

export function marginFormFrom(config: Partial<FlightMarginConfig> = {}): MarginForm {
  return {
    ...conditionsFormFrom(config),
    tier: config.tier ?? 'SAVER',
    type: config.type ?? 'PERCENT',
    percent: config.percent != null ? String(config.percent) : '',
    amount: config.amountCents != null ? (config.amountCents / 100).toFixed(2) : '',
    countInfants: config.countInfants === true,
    perDirection: config.perDirection === true,
  }
}

const listOf = (text: string) => [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))]
/** Codes in capitals; TravelFusion supplier names as typed. */
export const airlinesOf = (text: string) => [...new Set(listOf(text).map((a) => (a.length <= 3 ? a.toUpperCase() : a)))]
const countriesOf = (text: string) => [...new Set(listOf(text).map((c) => c.toUpperCase()))]
const codeOf = (text: string) => text.trim().toUpperCase()

const PLACE = /^[A-Z]{3}$/
const AIRLINE = /^[A-Za-z0-9_-]{2,40}$/
export function airlinesError(text: string): string | undefined {
  const bad = airlinesOf(text).find((a) => !AIRLINE.test(a))
  return bad && `"${bad}" is not an airline code or supplier name. Separate them with commas.`
}
const PLACE_ERROR = 'Use a 3-letter code such as SYD.'
const MAX_AMOUNT_CENTS = 100_000

/** 0 to 100, decimals allowed. */
export const isPercent = (text: string) => /^\d+(\.\d+)?$/.test(text.trim()) && Number(text) <= 100

export function marginFormErrors(form: MarginForm): MarginFormErrors {
  const errors: MarginFormErrors = conditionsErrors(form)
  if (form.type === 'PERCENT') {
    if (!isPercent(form.percent)) errors.percent = 'Enter a percentage from 0 to 100.'
  } else {
    const cents = parseMajorToCents(form.amount)
    if (cents === null) errors.amount = 'Enter dollars and whole cents, e.g. 15 or 15.00.'
    else if (cents > MAX_AMOUNT_CENTS) errors.amount = 'Use at most AUD 1,000.00 per passenger.'
  }
  return errors
}

export function conditionsErrors(form: ConditionsForm): ConditionsFormErrors {
  const errors: ConditionsFormErrors = {}
  const airlines = airlinesError(form.airlines)
  if (airlines) errors.airlines = airlines
  const badCountry = countriesOf(form.countries).find((c) => !/^[A-Z]{2}$/.test(c))
  if (badCountry) errors.countries = `"${badCountry}" is not a 2-letter country code such as AU.`
  const [from, to] = [codeOf(form.origin), codeOf(form.destination)]
  if (from && !PLACE.test(from)) errors.origin = PLACE_ERROR
  if (to && !PLACE.test(to)) errors.destination = PLACE_ERROR
  else if (from && from === to) errors.destination = 'Choose a different place from the origin.'
  return errors
}

/** Every config key this form edits; anything else on the rule is sent back untouched. */
const FORM_KEYS = [
  ...CONDITION_KEYS, 'tier', 'type', 'percent', 'amountCents', 'countInfants', 'perDirection',
]

export function conditionsFrom(form: ConditionsForm): FlightRuleConditions & { trip: FlightTrip } {
  const airlines = airlinesOf(form.airlines)
  const countries = countriesOf(form.countries)
  const origin = codeOf(form.origin)
  const destination = codeOf(form.destination)
  return {
    trip: form.trip,
    ...(airlines.length ? { airlines } : {}),
    ...(form.cabins.length ? { cabins: form.cabins } : {}),
    ...(origin ? { origin } : {}),
    ...(destination ? { destination } : {}),
    ...(countries.length ? { countries } : {}),
  }
}

/** The WHOLE config (the server drops what is left out), or null while the form is not valid. */
export function marginConfigFrom(form: MarginForm, original: Record<string, unknown> = {}): FlightMarginConfig | null {
  if (Object.keys(marginFormErrors(form)).length) return null
  return {
    ...Object.fromEntries(Object.entries(original).filter(([k]) => !FORM_KEYS.includes(k))),
    ...conditionsFrom(form),
    tier: form.tier,
    ...(form.type === 'PERCENT'
      ? { type: 'PERCENT' as const, percent: Number(form.percent) }
      : {
          type: 'FIXED' as const,
          amountCents: parseMajorToCents(form.amount)!,
          countInfants: form.countInfants,
          perDirection: form.perDirection,
        }),
  }
}

// ── Preview form ────────────────────────────────────────────────────
export interface PreviewForm {
  origin: string
  destination: string
  cabinClass: FlightCabin
  airlineCode: string
  fare: string
  adults: string
  children: string
  infants: string
  roundTrip: boolean
}
export type PreviewFormErrors = Partial<Record<keyof PreviewForm, string>>

/** Starts from the rule's own conditions, so its first preview is a flight it is meant for. */
export function previewFormFrom(c: Pick<FlightMarginConfig, 'origin' | 'destination' | 'cabins' | 'airlines'>): PreviewForm {
  return {
    origin: c.origin ?? '',
    destination: c.destination ?? '',
    cabinClass: c.cabins?.[0] ?? 'ECONOMY',
    airlineCode: c.airlines?.[0] ?? '',
    fare: '',
    adults: '1',
    children: '0',
    infants: '0',
    roundTrip: false,
  }
}

const countError = (text: string, min: number, max: number) =>
  /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max ? undefined : `Enter ${min} to ${max}.`

export function previewFormErrors(form: PreviewForm): PreviewFormErrors {
  const errors: PreviewFormErrors = {}
  const [from, to] = [codeOf(form.origin), codeOf(form.destination)]
  if (!PLACE.test(from)) errors.origin = PLACE_ERROR
  if (!PLACE.test(to)) errors.destination = PLACE_ERROR
  else if (from === to) errors.destination = 'Choose a different place from the origin.'
  const cents = parseMajorToCents(form.fare)
  if (!cents) errors.fare = 'Enter the fare in AUD, e.g. 200 or 200.50.'
  else if (cents > 100_000_000) errors.fare = 'Use at most AUD 1,000,000.'
  const adults = countError(form.adults, 1, 9)
  const children = countError(form.children, 0, 8)
  const infants = countError(form.infants, 0, 8)
  if (adults) errors.adults = adults
  if (children) errors.children = children
  if (infants) errors.infants = infants
  return errors
}

export function previewBody(form: PreviewForm, rule: Pick<PricingRule, 'id' | 'ruleType' | 'config'>): FlightMarginPreviewInput | null {
  if (Object.keys(previewFormErrors(form)).length) return null
  const airlineCode = form.airlineCode.trim()
  // Fare card rules have no tier: the server prices every card.
  const tier = rule.ruleType === 'FLIGHT_FLEXI' ? 'FLEXI' : marginConfigOf(rule).tier
  return {
    origin: codeOf(form.origin),
    destination: codeOf(form.destination),
    cabinClass: form.cabinClass,
    ...(airlineCode ? { airlineCode } : {}),
    ...(tier ? { tier } : {}),
    fareCents: parseMajorToCents(form.fare)!,
    adults: Number(form.adults),
    children: Number(form.children),
    infants: Number(form.infants),
    roundTrip: form.roundTrip,
    ruleId: rule.id,
  }
}

// ── Booking page ────────────────────────────────────────────────────
/** "Saver · 5%" or "Saver · AUD 15.00 × 3 passengers". */
export function veloxTermsLabel(velox: FlightVeloxCharges, travellers: FlightBookingDetail['travellers']): string {
  const { terms } = velox
  const tier = TIER_LABELS[terms.tier] ?? terms.tier
  if (terms.units === 0) return `${tier} · no margin rule applied`
  if (terms.type === 'PERCENT') return `${tier} · ${terms.percent ?? 0}%`
  const people = travellers.adults + travellers.children + travellers.infants
  // More units than people: a round trip charged in each direction.
  const unit = terms.units > people ? 'passenger flights (each direction charged)' : terms.units === 1 ? 'passenger' : 'passengers'
  return `${tier} · ${centsIn(terms.amountCents ?? 0, 'AUD')} × ${terms.units} ${unit}`
}
