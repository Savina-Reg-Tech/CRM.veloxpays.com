import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const get = vi.fn()
vi.mock('@/lib/axios', () => ({ default: { get: (...a: unknown[]) => get(...a) } }))
vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

import ToastProvider from '@/app/providers/ToastProvider'
import VVLoungePage from './pages/VVLoungePage'
import {
  OPEN_STATUS,
  bookingBadges,
  cancellationNoticeLabel,
  catalogueFiltersFromSearch,
  catalogueParams,
  supplierPriceLabel,
} from './loungeCatalogue'
import type { CatalogueVenue } from './types'

const LIST = '/vv-admin/lounge/admin/catalogue'
const EXPORT = `${LIST}/export.csv`

const venue: CatalogueVenue = {
  venueId: 'N00109', type: 'LOUNGE', name: 'Miracle First Class Lounge', airportCode: 'BKK',
  airportName: 'Suvarnabhumi International Airport', city: 'Bangkok', countryCode: 'TH', countryName: 'Thailand',
  terminal: 'Main Terminal', area: 'Airside', directions: 'After passport control', status: 'available',
  openStatus: 'UNKNOWN', timeZone: 'Asia/Bangkok', openingHours: [{ day: 'Monday', hours: '06:00–22:00' }],
  booking: { prebook: true, walkIn: true, minNoticeHours: 48, maxGuestsPerBooking: 6, cancellable: true, cancelNoticeHours: 24 },
  maxStayMinutes: 120, childPolicy: 'Children under 3 are admitted free',
  supplierPrice: { amountCents: 3500, currency: 'USD', prebookingFeeCents: 550 }, lastSyncedAt: '2026-12-14T06:30:00.000Z',
}

const paramsFor = (query: string) => catalogueParams(catalogueFiltersFromSearch(new URLSearchParams(query)))

describe('catalogue filters', () => {
  it('drops empty values and defaults to lounges', () => {
    expect(paramsFor('tab=catalogue&q=&country=&status=')).toEqual({ type: 'LOUNGE' })
  })

  it('sends every filter that is set', () => {
    expect(paramsFor('q=Bangkok&country=th&airport=bkk&booking=prebook&status=closed&open=1')).toEqual({
      type: 'LOUNGE', search: 'Bangkok', country: 'TH', airport: 'BKK', booking: 'prebook', status: 'closed', openNow: 'true',
    })
  })

  it('does not send a half-typed airport code, but accepts a station code', () => {
    expect(paramsFor('airport=BK')).toEqual({ type: 'LOUNGE' })
    expect(paramsFor('airport=013')).toEqual({ type: 'LOUNGE', airport: '013' })
  })

  it('drops the booking filter unless the service is Lounge', () => {
    for (const service of ['DINING', 'FAST_TRACK', 'FITNESS', 'ALL']) {
      expect(paramsFor(`service=${service}&booking=prebook`)).toEqual({ type: service })
    }
  })

  it('ignores values the API would refuse', () => {
    expect(paramsFor('service=SPA&country=THA&booking=x&status=x&open=yes')).toEqual({ type: 'LOUNGE' })
  })
})

describe('catalogue labels', () => {
  const booking = (prebook: boolean | null, walkIn: boolean | null) => ({ ...venue.booking, prebook, walkIn })

  it('booking badges', () => {
    expect(bookingBadges(booking(true, true))).toEqual(['Prebook', 'Walk-in'])
    expect(bookingBadges(booking(false, true))).toEqual(['Walk-in'])
    expect(bookingBadges(booking(true, null))).toEqual(['Prebook'])
    expect(bookingBadges(booking(null, null))).toEqual([])
  })

  it('UNKNOWN is "Not certain" and a missing price is a dash', () => {
    expect(OPEN_STATUS.UNKNOWN.label).toBe('Not certain')
    expect(supplierPriceLabel(null)).toBe('—')
    expect(supplierPriceLabel({ amountCents: 3500, currency: 'THB', prebookingFeeCents: null })).toMatch(/^THB\s35\.00$/)
  })

  it('cancellation notice', () => {
    expect(cancellationNoticeLabel(venue.booking)).toBe('24 hours before the visit')
    expect(cancellationNoticeLabel({ ...venue.booking, cancellable: false })).toBe('Cannot be cancelled')
    expect(cancellationNoticeLabel({ ...venue.booking, cancellable: null, cancelNoticeHours: null })).toBe('Not known')
  })
})

describe('Catalogue tab', () => {
  let list: () => Promise<unknown>

  beforeEach(() => {
    list = async () => ({
      data: { data: { venues: [venue], pagination: { page: 1, limit: 20, total: 45, totalPages: 3 }, lastSyncedAt: venue.lastSyncedAt } },
    })
    get.mockReset().mockImplementation(async (url: string) => {
      if (url === LIST) return list()
      if (url === `${LIST}/facets`) return { data: { data: { countries: [{ code: 'TH', name: 'Thailand', count: 12 }] } } }
      if (url === EXPORT) return { data: new Blob(['x']), headers: { 'x-export-rows': '45' } }
      return { data: { data: { stats: {} } } }
    })
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  })

  const open = (query = '') =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MemoryRouter initialEntries={[`/dashboard/veloxverse/lounge?tab=catalogue${query}`]}>
            <VVLoungePage />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )
  const calls = (url: string) => get.mock.calls.filter(([u]) => u === url).map(([, config]) => config.params)
  const exportButton = () => screen.getByRole('button', { name: 'Export CSV' })

  it('shows the venues, not the bookings list', async () => {
    open()
    expect(await screen.findByText('Miracle First Class Lounge')).toBeInTheDocument()
    expect(screen.getByText('45 venues')).toBeInTheDocument()
    expect(screen.getByText('Not certain')).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Thailand (12)' })).toBeInTheDocument()
    expect(calls('/vv-admin/lounge/admin/visits')).toHaveLength(0)
  })

  it('exports with the same filters as the list, without page and limit', async () => {
    open('&q=Bangkok&country=TH&booking=prebook&page=2')
    await screen.findByText('Miracle First Class Lounge')
    await userEvent.click(exportButton())
    await waitFor(() => expect(calls(EXPORT)).toHaveLength(1))
    const { page, limit, ...listFilters } = calls(LIST).at(-1)
    expect([page, limit]).toEqual([2, 20])
    expect(calls(EXPORT)[0]).toEqual(listFilters)
    expect(listFilters).toEqual({ type: 'LOUNGE', search: 'Bangkok', country: 'TH', booking: 'prebook' })
  })

  it('changing service clears and hides the booking filter and goes back to page 1', async () => {
    open('&booking=prebook&page=2')
    await screen.findByText('Miracle First Class Lounge')
    await userEvent.selectOptions(screen.getByLabelText('Service'), 'DINING')
    await waitFor(() => expect(calls(LIST).at(-1)).toEqual({ type: 'DINING', page: 1, limit: 20 }))
    expect(screen.queryByLabelText('Booking')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Service'), 'LOUNGE')
    expect(screen.getByLabelText('Booking')).toHaveValue('')
  })

  it('searches after typing stops, and "Clear filters" stays cleared', async () => {
    open()
    await screen.findByText('Miracle First Class Lounge')
    await userEvent.type(screen.getByLabelText('Search venues'), 'Oman')
    expect(exportButton()).toBeDisabled()
    await waitFor(() => expect(calls(LIST).at(-1)).toMatchObject({ search: 'Oman' }))
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    const before = calls(LIST).length
    await new Promise((r) => setTimeout(r, 500))
    expect(screen.getByLabelText('Search venues')).toHaveValue('')
    expect(calls(LIST).slice(before).some((p) => p.search)).toBe(false)
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument()
  })

  it('opens the rest of the details from the row without another call', async () => {
    open()
    const row = await screen.findByText('Miracle First Class Lounge')
    const before = get.mock.calls.length
    await userEvent.click(row)
    const dialog = within(screen.getByRole('dialog'))
    expect(dialog.getByText('Opening hours (local time)')).toBeInTheDocument()
    expect(dialog.getByText('48 hours')).toBeInTheDocument()
    expect(dialog.getByText('After passport control')).toBeInTheDocument()
    expect(get.mock.calls).toHaveLength(before)
  })

  it('no results: says so and disables the export', async () => {
    list = async () => ({ data: { data: { venues: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 }, lastSyncedAt: null } } })
    open('&q=zzz')
    expect(await screen.findByText('No venues match these filters')).toBeInTheDocument()
    expect(exportButton()).toBeDisabled()
  })

  it('error: offers a retry that loads the list', async () => {
    const ok = list
    list = () => Promise.reject({ response: { status: 404, data: {} } })
    open()
    expect(await screen.findByText("The catalogue isn't available on VeloxVerse yet.")).toBeInTheDocument()
    expect(exportButton()).toBeDisabled()
    list = ok
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Miracle First Class Lounge')).toBeInTheDocument()
  })
})
