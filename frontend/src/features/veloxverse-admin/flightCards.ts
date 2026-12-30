// VeloxTravel fare cards: card text and the rules for the form. Wording is plain text shown to customers.
import { TIER_LABELS, airlinesError, airlinesOf } from './flightMargin'
import type { FareTier, FlightCardContent, FlightCardsConfig, FlightMarginPreview, PricingRule } from './types'

export const CARD_LIMITS = { name: 30, badge: 24, description: 140, bullets: 6, bullet: 80 } as const

export const cardsConfigOf = (rule: Pick<PricingRule, 'config'>) => rule.config as unknown as FlightCardsConfig

const isGeneral = (c: FlightCardsConfig) => !c.airlines?.length

/** "All airlines · our cards: VV Special, Saver" / "IX, 6E · the airline's own fares" */
export function cardsSummary(c: FlightCardsConfig): string {
  const who = isGeneral(c) ? 'All airlines' : c.airlines!.join(', ')
  if (c.mode === 'AIRLINE') return `${who} · the airline's own fares`
  if (!c.cards) return `${who} · our cards, from the all-airlines rule`
  return `${who} · our cards: ${c.cards.filter((x) => x.enabled).map((x) => x.name).join(', ') || 'none switched on'}`
}

/** The all-airlines rule whose cards a new rule starts from: the published one first, as VeloxVerse ranks them. */
export function generalCardsRule(rules: PricingRule[] | undefined, exceptId?: string): PricingRule | null {
  return (
    (rules ?? [])
      .filter((r) => r.ruleType === 'FLIGHT_CARDS' && r.status !== 'ARCHIVED' && r.id !== exceptId)
      .filter((r) => isGeneral(cardsConfigOf(r)) && cardsConfigOf(r).cards?.length)
      .sort(
        (a, b) =>
          Number(b.status === 'PUBLISHED') - Number(a.status === 'PUBLISHED') ||
          b.priority - a.priority ||
          b.updatedAt.localeCompare(a.updatedAt),
      )[0] ?? null
  )
}

/** The extra line in the publish dialog for fare cards for all airlines: they change what every customer sees. */
export function publishWarning(rule: Pick<PricingRule, 'ruleType' | 'config'>): string | null {
  if (rule.ruleType !== 'FLIGHT_CARDS' || !isGeneral(cardsConfigOf(rule))) return null
  return cardsConfigOf(rule).mode === 'AIRLINE'
    ? "Customers will see the airline's own fares on new searches."
    : 'Customers will see these cards on new searches.'
}

// ── Form ────────────────────────────────────────────────────────────
export interface CardForm {
  tier: FareTier
  name: string
  enabled: boolean
  badge: string
  description: string
  /** One per line. */
  bullets: string
  strikeThrough: boolean
  /** As loaded, so anything this form doesn't know is sent back. */
  source: Partial<FlightCardContent>
}
export interface CardsForm {
  allAirlines: boolean
  airlines: string
  mode: FlightCardsConfig['mode']
  /** Named airlines only: use the all-airlines rule's cards. */
  inherit: boolean
  cards: CardForm[]
}
export interface CardsFormErrors {
  airlines?: string
  cards: Partial<Record<FareTier, { name?: string; bullets?: string }>>
}

const DEFAULT_CARDS: FlightCardContent[] = [
  { tier: 'VV_SPECIAL', name: TIER_LABELS.VV_SPECIAL, enabled: true, strikeThrough: true },
  { tier: 'SAVER', name: TIER_LABELS.SAVER, enabled: true },
  { tier: 'FLEXI', name: TIER_LABELS.FLEXI, enabled: false },
]

const cardFormFrom = (c: FlightCardContent): CardForm => ({
  tier: c.tier,
  name: c.name,
  enabled: c.enabled,
  badge: c.badge ?? '',
  description: c.description ?? '',
  bullets: (c.bullets ?? []).join('\n'),
  strikeThrough: c.strikeThrough === true,
  source: c,
})

/** `config` = the rule being edited; `general` = the all-airlines rule's config, if any. */
export function cardsFormFrom(config: FlightCardsConfig | null, general: FlightCardsConfig | null): CardsForm {
  const cards = config?.cards ?? general?.cards ?? DEFAULT_CARDS
  // A tier the rule doesn't have yet is offered at the end, switched off.
  const missing = DEFAULT_CARDS.filter((d) => !cards.some((c) => c.tier === d.tier)).map((d) => ({ ...d, enabled: false }))
  return {
    allAirlines: !config || isGeneral(config),
    airlines: (config?.airlines ?? []).join(', '),
    mode: config?.mode ?? 'VELOX',
    inherit: config && !isGeneral(config) && config.mode === 'VELOX' ? !config.cards : !!general,
    cards: [...cards, ...missing].map(cardFormFrom),
  }
}

/** Spaces as VeloxVerse stores them. */
const clean = (text: string) => text.replace(/\s+/g, ' ').trim()
const bulletsOf = (text: string) => text.split('\n').map(clean).filter(Boolean)

export const showsCards = (f: CardsForm) => f.mode === 'VELOX' && (f.allAirlines || !f.inherit)

export function cardsFormErrors(form: CardsForm): CardsFormErrors {
  const errors: CardsFormErrors = { cards: {} }
  if (!form.allAirlines) {
    const airlines = airlinesOf(form.airlines).length ? airlinesError(form.airlines) : 'Name at least one airline, or choose all airlines.'
    if (airlines) errors.airlines = airlines
  }
  if (!showsCards(form)) return errors
  for (const c of form.cards) {
    const name = clean(c.name) ? undefined : 'Enter a name.'
    const lines = bulletsOf(c.bullets)
    const long = lines.findIndex((b) => b.length > CARD_LIMITS.bullet)
    const bullets =
      lines.length > CARD_LIMITS.bullets
        ? `Use at most ${CARD_LIMITS.bullets} bullets.`
        : long >= 0
          ? `Bullet ${long + 1} has ${lines[long].length} characters; the limit is ${CARD_LIMITS.bullet}.`
          : undefined
    if (name || bullets) errors.cards[c.tier] = { ...(name ? { name } : {}), ...(bullets ? { bullets } : {}) }
  }
  return errors
}

function cardFrom(c: CardForm): FlightCardContent {
  const { badge: _badge, description: _description, strikeThrough: _strike, ...rest } = c.source
  const badge = clean(c.badge)
  const description = clean(c.description)
  return {
    ...rest,
    tier: c.tier,
    name: clean(c.name),
    enabled: c.enabled,
    ...(badge ? { badge } : {}),
    ...(description ? { description } : {}),
    bullets: bulletsOf(c.bullets),
    ...(c.tier === 'VV_SPECIAL' ? { strikeThrough: c.strikeThrough } : {}),
  }
}

/**
 * The WHOLE config, or null while the form is not valid. "Every card off" is left to the server to refuse.
 * An all-airlines rule set to the airline's own fares keeps the cards it had: named airlines may use them.
 */
export function cardsConfigFrom(form: CardsForm, original: Record<string, unknown> = {}): FlightCardsConfig | null {
  const errors = cardsFormErrors(form)
  if (errors.airlines || Object.keys(errors.cards).length) return null
  const { airlines: _airlines, cards: kept, ...rest } = original as Partial<FlightCardsConfig>
  const cards = showsCards(form) ? form.cards.map(cardFrom) : form.mode === 'AIRLINE' && form.allAirlines ? kept : undefined
  return {
    ...rest,
    mode: form.mode,
    ...(form.allAirlines ? {} : { airlines: airlinesOf(form.airlines) }),
    ...(cards ? { cards } : {}),
  }
}

// ── Preview ─────────────────────────────────────────────────────────
type PreviewCard = NonNullable<FlightMarginPreview['cards']>[number]

/** The Saver total to strike through beside this card, as customers see it: only when it is really higher. */
export function struckTotalCents(card: PreviewCard, cards: PreviewCard[]): number | null {
  const saver = cards.find((c) => c.tier === 'SAVER')
  return card.strikeThrough && saver && saver.totalCents > card.totalCents ? saver.totalCents : null
}

/** False when the rule names airlines and this isn't one of them (so the cards shown are another rule's). */
export function ruleNamesAirline(c: FlightCardsConfig, airlineCode: string): boolean {
  const code = airlineCode.trim().toUpperCase()
  return isGeneral(c) || c.airlines!.some((a) => a.toUpperCase() === code)
}
