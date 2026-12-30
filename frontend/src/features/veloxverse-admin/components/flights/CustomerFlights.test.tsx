import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import ToastProvider from '@/app/providers/ToastProvider'
import type { FlightBookingRow, LoungeVisit } from '../../types'

const list = vi.hoisted(() => vi.fn())
const search = vi.hoisted(() => vi.fn())
const analytics = vi.hoisted(() => ({
  getOverview: vi.fn(), getRevenue: vi.fn(), getGrowth: vi.fn(), getPopularPackages: vi.fn(), getRecentOrdersPage: vi.fn(),
  getOrderStats: vi.fn(), getCustomerSpending: vi.fn(), getCardCharges: vi.fn(), getRecentOrders: vi.fn(),
}))
vi.mock('../../vvAdminService', async (orig) => ({
  ...(await orig<object>()),
  vvFlightBookingService: { list },
  vvAnalyticsService: analytics,
  vvSupportService: { search, getTickets: async () => [], listTickets: async () => [], getStatistics: async () => ({ total: 0, open: 0, inProgress: 0, resolved: 0, closed: 0 }) },
}))

const { useVVCustomerFlights } = await import('../../hooks/useVVFlightBookings')
const { FlightBookingCard } = await import('../CustomerBookingCards')
const { buildVeloxVerseActivity } = await import('@/features/customers/utils/veloxverseActivity')
const { orderStatParts } = await import('../../utils')
const { default: AnalyticsPage } = await import('../../pages/VVAnalyticsPage')
const { default: SupportPage } = await import('../../pages/VVSupportListPage')

const flight = (over: Partial<FlightBookingRow> = {}): FlightBookingRow => ({
  orderNo: 'FLT-1', status: 'SUCCEEDED', needsReview: false, reviewReason: null, reviewFlaggedAt: null, canResolve: false, cannotResolveReason: null,
  customer: { userId: 'u1', email: 'asha@example.com', name: 'Asha Rao' }, origin: 'KUL', destination: 'SIN', departureDate: '2027-01-15', returnDate: null,
  airline: 'Air Asia', airlineCode: 'AK', supplier: 'airasiaarms', cabinClass: 'ECONOMY', travellers: { adults: 1, children: 0, infants: 0 },
  fare: { amountCents: 4778, currency: 'AUD' },
  pricing: { airline: { amountCents: 4778, currency: 'AUD' }, approved: { amountCents: 301_032, currency: 'INR' }, credit: null, payment: { amountCents: 301_032, currency: 'INR' }, card: { amountCents: 4954, currency: 'AUD' }, paymentState: 'paid', refunds: [], historical: false },
  pnr: '32ILG3J', supplierBookingRef: null, tfBookingId: 'M2X9A7T7X', tfRoutingId: 'R', tfStatus: 'Succeeded', sentToAirlineAt: null, refundState: null,
  createdAt: '2026-12-30T07:10:00.000Z', updatedAt: '2026-12-30T07:10:00.000Z', ...over,
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider>
      <MemoryRouter>{children}</MemoryRouter>
    </ToastProvider>
  </QueryClientProvider>
)

beforeEach(() => vi.clearAllMocks())

describe("a customer's flights", () => {
  it('asks for that customer only, and drops anyone else an older VeloxVerse sends', async () => {
    list.mockResolvedValue({ bookings: [flight(), flight({ orderNo: 'FLT-2', customer: { userId: 'u2', email: null, name: null } })], pagination: {}, summary: { needsReview: 0 } })
    const { result } = renderHook(() => useVVCustomerFlights('u1'), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(list).toHaveBeenCalledWith({ userId: 'u1', limit: 100 })
    expect(result.current.data![0].orderNo).toBe('FLT-1')
  })

  it('shows the route, PNR, references and a link to the booking', async () => {
    render(<FlightBookingCard f={flight()} />, { wrapper })
    expect(screen.getByText('PNR 32ILG3J')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button'))
    expect(screen.getByText('M2X9A7T7X')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open flight booking/ })).toHaveAttribute('href', '/dashboard/veloxverse/flight-bookings/FLT-1')
  })

  it('puts flights, lounges and eSIMs in the timeline by date', () => {
    const items = buildVeloxVerseActivity({
      detail: { user: {} as never, devices: [], orders: [{ orderNo: 'ESIM-1', packageName: 'Asia', status: 'ACTIVE', priceUsd: 5, currency: 'USD', createdAt: '2026-12-01T00:00:00.000Z' }] },
      transfers: [], tickets: [],
      flights: [flight(), flight({ orderNo: 'FLT-2', status: 'UNCONFIRMED', needsReview: true, createdAt: '2026-11-01T00:00:00.000Z' })],
      loungeVisits: [{ id: 'v1', orderId: 'LNG-1', loungeName: 'Plaza', status: 'confirmed', totalCost: 5000, currency: 'AUD', createdAt: '2026-12-10T00:00:00.000Z' } as LoungeVisit],
    })
    expect(items.map((i) => i.id)).toEqual(['flight-FLT-1', 'lounge-v1', 'esim-ESIM-1', 'flight-FLT-2'])
    expect(items[0]).toMatchObject({ amountUsd: 3010.32, currency: 'INR', cardChargeAmount: 49.54, isPending: false })
    expect(items[3].isPending).toBe(true)
  })
})

describe('Analytics and search', () => {
  it('names each status with its service', () => {
    expect(orderStatParts('FLIGHT_BOOKING_IN_PROGRESS')).toEqual({ label: 'Flight · booking in progress', status: 'BOOKING_IN_PROGRESS' })
    expect(orderStatParts('BOOKING_NO_SHOW').label).toBe('Lounge & benefits · no show')
  })

  it('shows flights in the totals, statuses, spending and recent activity', async () => {
    analytics.getOverview.mockResolvedValue({ currency: 'AUD', totalOrders: 20, activeUsers: 1, activeEsims: 1, esimOrders: 5, loungeBookings: 3, benefitBookings: 2, transferBookings: 2, flightBookings: 41, clubMemberships: 1, topups: 0, fxSkippedCurrencies: [] })
    analytics.getRevenue.mockResolvedValue({ points: [], fxSkippedCurrencies: [] })
    analytics.getGrowth.mockResolvedValue({ points: [] })
    analytics.getPopularPackages.mockResolvedValue({ packages: [], fxSkippedCurrencies: [] })
    analytics.getCardCharges.mockRejectedValue(new Error('not under test'))
    analytics.getOrderStats.mockResolvedValue({ total: 4, byStatus: { FLIGHT_SUCCEEDED: 4, FLIGHT_DUPLICATE: 0 } })
    analytics.getCustomerSpending.mockResolvedValue({ currency: 'AUD', fxSkippedCurrencies: [], customers: [{ userId: 'u1', name: 'Asha Rao', email: 'a@example.com', totalSpend: 777, esimSpend: 0, loungeSpend: 0, benefitSpend: 0, travelSpend: 476.46, transferSpend: 0, clubSpend: 0, orderCount: 5 }] })
    analytics.getRecentOrdersPage.mockResolvedValue({ nextBefore: null, orders: [{ orderNo: 'FLT-1', type: 'FLIGHT', description: 'Flight — KUL → SIN', amountUsd: 10, currency: 'INR', status: 'SUCCEEDED', createdAt: '2026-12-30T00:00:00.000Z', customer: null }] })
    render(<AnalyticsPage />, { wrapper })
    expect(await screen.findByText('41')).toBeInTheDocument()
    expect(screen.getByText('Flight bookings')).toBeInTheDocument()
    expect(await screen.findByText('Flight · succeeded')).toBeInTheDocument()
    expect(screen.queryByText('Flight · duplicate')).not.toBeInTheDocument()
    expect(await screen.findByText(/476\.46/)).toBeInTheDocument()
    expect(await screen.findByText('Flight — KUL → SIN')).toBeInTheDocument()
  })

  it('support search shows the title and opens the flight', async () => {
    search.mockResolvedValue([{ id: 'FLT-1', caseId: 'FLT-1', type: 'FLIGHT', title: 'KUL → SIN · Air Asia', status: 'SUCCEEDED' }])
    render(<SupportPage />, { wrapper })
    await userEvent.type(screen.getByPlaceholderText(/flight PNR/), '32ILG3J{Enter}')
    expect((await screen.findByText('KUL → SIN · Air Asia')).closest('a')).toHaveAttribute('href', '/dashboard/veloxverse/flight-bookings/FLT-1')
  })
})
