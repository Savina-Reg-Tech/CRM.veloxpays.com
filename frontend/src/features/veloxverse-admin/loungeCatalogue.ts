import type { BadgeVariant } from '@/components/ui/Badge'
import { formatCentsIn } from './loungeUtils'
import type { CatalogueServiceType, CatalogueVenue, LoungeCatalogueFilters } from './types'

/**
 * Lounge catalogue tab — filters (URL ↔ API) and plain-language labels. The catalogue is what
 * VeloxVerse offers; it says nothing about free seats, so never label anything as availability.
 */

// ── Labels ───────────────────────────────────────────────────────────
export const CATALOGUE_SERVICE_LABEL: Record<CatalogueServiceType | 'ALL', string> = {
  LOUNGE: 'Lounge',
  FAST_TRACK: 'Fast Track',
  DINING: 'Dining',
  FITNESS: 'Fitness',
  ALL: 'All services',
}

export const CATALOGUE_STATUS_LABEL: Record<CatalogueVenue['status'], string> = {
  available: 'Available',
  closed: 'Temporarily closed',
}

export const OPEN_STATUS: Record<CatalogueVenue['openStatus'], { label: string; variant: BadgeVariant }> = {
  OPEN: { label: 'Open', variant: 'success' },
  CLOSED: { label: 'Closed', variant: 'neutral' },
  UNKNOWN: { label: 'Not certain', variant: 'warning' },
}

export function bookingBadges({ prebook, walkIn }: CatalogueVenue['booking']): string[] {
  return [...(prebook ? ['Prebook'] : []), ...(walkIn ? ['Walk-in'] : [])]
}

export function supplierPriceLabel(price: CatalogueVenue['supplierPrice']): string {
  return price ? formatCentsIn(price.amountCents, price.currency) : '—'
}

/** "BKK · Bangkok, Thailand" */
export function locationLabel(v: Pick<CatalogueVenue, 'airportCode' | 'city' | 'countryName'>): string {
  const place = [v.city, v.countryName].filter(Boolean).join(', ')
  return [v.airportCode, place].filter(Boolean).join(' · ') || '—'
}

const NOT_KNOWN = 'Not known'

export function countLabel(n: number | null, one: string, many: string): string {
  return n === null ? NOT_KNOWN : `${n.toLocaleString()} ${n === 1 ? one : many}`
}

/** The supplier's rule, worded so it can't read as a refund promise. */
export function cancellationNoticeLabel({ cancellable, cancelNoticeHours }: CatalogueVenue['booking']): string {
  if (cancellable === false) return 'Cannot be cancelled'
  if (cancelNoticeHours === null) return NOT_KNOWN
  return `${countLabel(cancelNoticeHours, 'hour', 'hours')} before the visit`
}

// ── Filters ──────────────────────────────────────────────────────────
const AIRPORT_LENGTH = 3

/** Three characters; digits too, for rail stations such as "013". */
export function cleanAirport(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, AIRPORT_LENGTH)
}

export function isHalfTypedAirport(airport: string): boolean {
  return airport.length > 0 && airport.length < AIRPORT_LENGTH
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

/** Reads the filters from the page URL; anything the API would refuse is treated as not set. */
export function catalogueFiltersFromSearch(params: URLSearchParams): LoungeCatalogueFilters {
  const country = (params.get('country') ?? '').toUpperCase()
  return {
    type: oneOf(params.get('service'), ['LOUNGE', 'FAST_TRACK', 'DINING', 'FITNESS', 'ALL'], 'LOUNGE'),
    search: (params.get('q') ?? '').trim().slice(0, 100),
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    airport: cleanAirport(params.get('airport') ?? ''),
    booking: oneOf(params.get('booking'), ['', 'prebook', 'walk_in_only'], ''),
    status: oneOf(params.get('status'), ['', 'available', 'closed'], ''),
    openNow: params.get('open') === '1',
  }
}

/** Query string for the list and the export: blanks, a half-typed airport code and a booking
 * filter on anything but lounges (VeloxVerse answers 400) are left out. */
export function catalogueParams(f: LoungeCatalogueFilters): Record<string, string> {
  return {
    type: f.type,
    ...(f.search ? { search: f.search } : {}),
    ...(f.country ? { country: f.country } : {}),
    ...(f.airport.length === AIRPORT_LENGTH ? { airport: f.airport } : {}),
    ...(f.booking && f.type === 'LOUNGE' ? { booking: f.booking } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.openNow ? { openNow: 'true' } : {}),
  }
}

export function hasCatalogueFilters(f: LoungeCatalogueFilters): boolean {
  return f.type !== 'LOUNGE' || f.airport !== '' || Object.keys(catalogueParams(f)).length > 1
}
