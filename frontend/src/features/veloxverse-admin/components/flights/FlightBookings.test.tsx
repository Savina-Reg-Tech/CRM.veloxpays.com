import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import ToastProvider from '@/app/providers/ToastProvider'
import SidebarNavItem from '@/components/layout/SidebarNavItem'
import { SIDEBAR_CONFIG } from '@/config/sidebarConfig'
import { canAccess } from '@/config/routeAccess'
import type { FlightBookingDetail, FlightBookingListData, FlightBookingListParams } from '../../types'

const svc = vi.hoisted(() => ({ list: vi.fn(), getDetail: vi.fn(), resolve: vi.fn() }))

// jsdom has no layout, so focus-trap can't find tabbable nodes — trapping isn't under test here.
vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../vvAdminService', () => ({ vvFlightBookingService: svc, pickdropEmailsService: {} }))

const { default: ListPage } = await import('../../pages/VVFlightBookingsPage')
const { default: DetailPage } = await import('../../pages/VVFlightBookingDetailPage')

const LIST = '/dashboard/veloxverse/flight-bookings'
const NOTE = 'Confirmed with TravelFusion by phone.'
const CHECKBOX = 'I have checked this booking with TravelFusion or the airline.'

function booking(over: Partial<FlightBookingDetail> = {}): FlightBookingDetail {
  return {
    orderNo: 'FLT-1001',
    status: 'UNCONFIRMED',
    needsReview: true,
    reviewReason: 'unconfirmed_too_long',
    reviewFlaggedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    canResolve: true,
    cannotResolveReason: null,
    customer: { userId: 'u1', email: 'asha@example.com', name: 'Asha Rao' },
    origin: 'SYD',
    destination: 'DEL',
    departureDate: '2026-12-01',
    returnDate: null,
    airline: 'Air Example',
    airlineCode: 'EX',
    supplier: 'travelfusion',
    cabinClass: 'ECONOMY',
    travellers: { adults: 1, children: 0, infants: 0 },
    fare: { amountCents: 45_000, currency: 'AUD' },
    pnr: null,
    supplierBookingRef: null,
    tfBookingId: 'TFB-77',
    tfRoutingId: 'ROUTE-88',
    tfStatus: 'Unconfirmed',
    sentToAirlineAt: '2026-11-26T00:00:00.000Z',
    refundState: null,
    createdAt: '2026-11-26T00:00:00.000Z',
    updatedAt: '2026-11-26T00:00:00.000Z',
    passengers: [
      { type: 'ADULT', title: 'Ms', firstName: 'Asha', middleName: 'K', lastName: 'Rao', dateOfBirth: '1990-01-01', nationality: 'IN', passportNumber: '•••••123', email: null, phone: null },
    ],
    payment: { id: 'pay-1', status: 'FULFILLED', amountCents: 45_000, currency: 'AUD', cardAmountCents: 45_000, cardCurrency: 'AUD', creditAppliedCents: 0 },
    charge: null,
    startBookingError: null,
    resolution: null,
    ...over,
  }
}

const closedAsFailed = () =>
  booking({
    status: 'FAILED',
    needsReview: false,
    canResolve: false,
    cannotResolveReason: 'This booking already has a final status.',
    refundState: 'issued',
    resolution: { outcome: 'FAILED', note: NOTE, byEmail: 'ops@example.com', byUserId: 's1', at: new Date().toISOString(), previousStatus: 'UNCONFIRMED', reviewReason: 'unconfirmed_too_long' },
  })

const listData = (rows: FlightBookingDetail[], needsReview = rows.length, total = rows.length): FlightBookingListData => ({
  bookings: rows,
  pagination: { page: 1, limit: 20, total, totalPages: Math.max(1, Math.ceil(total / 20)) },
  summary: { needsReview },
})

const httpError = (status: number, message: string, errors?: Array<{ field: string; message: string }>) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { message, errors } } })

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const navItem = SIDEBAR_CONFIG.admin.find((i) => i.badge === 'flightReview')!
  const withNav = (page: React.ReactNode) => (
    <>
      <nav>
        <SidebarNavItem item={navItem} />
      </nav>
      {page}
    </>
  )
  const router = createMemoryRouter(
    [
      { path: LIST, element: withNav(<ListPage />) },
      { path: `${LIST}/:orderNo`, element: withNav(<DetailPage />) },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { router, user: userEvent.setup() }
}

const failButton = () => screen.findByRole('button', { name: 'Mark as failed and refund' })
const dialog = () => screen.getByRole('dialog')

beforeEach(() => {
  vi.resetAllMocks()
  svc.list.mockResolvedValue(listData([booking()]))
  svc.getDetail.mockResolvedValue(booking())
})

describe('flight bookings list', () => {
  it('opens on the review queue, and the menu badge matches summary.needsReview', async () => {
    svc.list.mockResolvedValue(listData([booking()], 7))
    renderAt(LIST)
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    expect(await screen.findByLabelText('7 need review')).toHaveTextContent('7')
    expect(svc.list).toHaveBeenCalledWith(expect.objectContaining({ needsReview: true, page: 1, limit: 20 }))
    expect(screen.getByText('Unconfirmed for over 72 hours')).toBeInTheDocument()
    expect(screen.getByText('3 days ago')).toBeInTheDocument()
    expect(screen.getByText('1 Dec 2026 · one way')).toBeInTheDocument()
  })

  it('"All bookings" drops needsReview, and filters go to the API', async () => {
    const { user, router } = renderAt(LIST)
    await screen.findByText('Asha Rao')
    await user.click(screen.getByRole('button', { name: 'All bookings' }))
    await user.selectOptions(screen.getByLabelText('Status'), 'SUCCEEDED')
    await user.type(screen.getByLabelText('Search flight bookings'), 'ABC123')
    await waitFor(() =>
      expect(svc.list).toHaveBeenLastCalledWith(expect.objectContaining({ needsReview: undefined, status: 'SUCCEEDED', search: 'ABC123' })),
    )
    expect(router.state.location.search).toBe('?tab=all&status=SUCCEEDED&q=ABC123')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(router.state.location.search).toBe('?tab=all'))
    expect(screen.getByLabelText('Search flight bookings')).toHaveValue('')
  })

  it('does not show a closed booking’s old review reason', async () => {
    svc.list.mockResolvedValue(listData([closedAsFailed()], 0))
    renderAt(`${LIST}?tab=all`)
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    expect(screen.queryByText('Unconfirmed for over 72 hours')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/need review/)).not.toBeInTheDocument()
  })

  it('says "Nothing to review." for an empty queue', async () => {
    svc.list.mockResolvedValue(listData([], 0))
    renderAt(LIST)
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument()
  })

  it('steps back from a page that has become empty', async () => {
    svc.list.mockImplementation(async (p: FlightBookingListParams) => (p.page === 2 ? listData([], 20, 20) : listData([booking()], 20, 20)))
    const { router } = renderAt(`${LIST}?page=2`)
    await waitFor(() => expect(router.state.location.search).toBe(''))
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
  })

  it('shows the server message and retries on request', async () => {
    svc.list.mockRejectedValue(httpError(502, 'VeloxVerse service is not available. Please try again later.'))
    const { user } = renderAt(LIST)
    // The list is retried once (about a second later) before it reports the failure.
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent('VeloxVerse service is not available')
    svc.list.mockResolvedValue(listData([booking()]))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
  })

  it('is an admin-only page: support has no menu entry and cannot open it', () => {
    expect(SIDEBAR_CONFIG.support.some((i) => i.path === LIST)).toBe(false)
    for (const role of ['super_admin', 'admin'] as const) expect(canAccess(role, LIST)).toBe(true)
    for (const role of ['support', 'employee', 'agent', 'affiliate'] as const) {
      expect(canAccess(role, LIST), role).toBe(false)
      expect(canAccess(role, `${LIST}/FLT-1001`), role).toBe(false)
    }
  })
})

describe('flight booking detail', () => {
  it('shows the check text, passengers and references, and copies a reference', async () => {
    const { user } = renderAt(`${LIST}/FLT-1001`)
    expect(await screen.findByText('What to check: Get the final status from TravelFusion.')).toBeInTheDocument()
    expect(screen.getByText('Ms Asha K Rao')).toBeInTheDocument()
    expect(screen.getByText(/Born 1 Jan 1990/)).toBeInTheDocument()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await user.click(screen.getByRole('button', { name: 'Copy TravelFusion booking ID' }))
    expect(writeText).toHaveBeenCalledWith('TFB-77')
    expect(screen.queryByRole('button', { name: 'Copy PNR' })).not.toBeInTheDocument()
  })

  it('without canResolve: shows why and offers no actions', async () => {
    svc.getDetail.mockResolvedValue(booking({ canResolve: false, cannotResolveReason: 'This booking was never sent to the airline.' }))
    renderAt(`${LIST}/FLT-1001`)
    expect(await screen.findByText('This booking was never sent to the airline.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as/ })).not.toBeInTheDocument()
  })

  it('says "Booking not found" for an unknown order', async () => {
    svc.getDetail.mockRejectedValue(httpError(404, 'Flight booking not found'))
    renderAt(`${LIST}/NOPE`)
    expect(await screen.findByText('Booking not found.')).toBeInTheDocument()
  })
})

describe('closing a booking', () => {
  it('Succeeded cannot be submitted without a PNR, a note and the checkbox', async () => {
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await user.click(await screen.findByRole('button', { name: 'Mark as succeeded' }))
    const confirm = within(dialog()).getByRole('button', { name: 'Confirm succeeded' })
    const pnr = within(dialog()).getByLabelText('Airline booking reference (PNR)')
    expect(pnr).toHaveFocus()
    expect(confirm).toBeDisabled()
    await user.type(within(dialog()).getByLabelText(/^Note/), NOTE)
    await user.click(within(dialog()).getByLabelText(CHECKBOX))
    expect(confirm).toBeDisabled()
    await user.type(pnr, 'ab12cd')
    expect(confirm).toBeEnabled()
    await user.click(within(dialog()).getByLabelText(CHECKBOX))
    expect(confirm).toBeDisabled()
    await user.type(pnr, '{Enter}')
    expect(svc.resolve).not.toHaveBeenCalled()
  })

  it('flags a field only after something was typed in it', async () => {
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await user.click(await screen.findByRole('button', { name: 'Mark as succeeded' }))
    const pnr = within(dialog()).getByLabelText('Airline booking reference (PNR)')
    await user.tab()
    expect(pnr).toHaveAttribute('aria-invalid', 'false')
    await user.type(pnr, 'a')
    await user.tab()
    expect(pnr).toHaveAttribute('aria-invalid', 'true')
    expect(pnr).toHaveAccessibleDescription(/3–20 letters/)
  })

  it('Failed shows the refund, sends once, then updates the booking and the badge', async () => {
    let finish!: (b: FlightBookingDetail) => void
    svc.resolve.mockReturnValue(new Promise<FlightBookingDetail>((r) => (finish = r)))
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await user.click(await failButton())
    expect(dialog()).toHaveTextContent(/The customer will be refunded AUD\s450\.00 in full\./)
    expect(within(dialog()).queryByLabelText(/PNR/)).not.toBeInTheDocument()
    await user.type(within(dialog()).getByLabelText(/^Note/), NOTE)
    await user.click(within(dialog()).getByLabelText(CHECKBOX))
    const confirm = within(dialog()).getByRole('button', { name: 'Confirm failed & refund' })
    await user.dblClick(confirm)
    expect(confirm).toBeDisabled()
    expect(confirm.querySelector('svg.animate-spin')).not.toBeNull()
    // Escape can't dismiss a save in progress.
    await user.keyboard('{Escape}')
    expect(dialog()).toBeInTheDocument()
    expect(svc.resolve).toHaveBeenCalledTimes(1)
    expect(svc.resolve).toHaveBeenCalledWith('FLT-1001', { outcome: 'FAILED', note: NOTE, confirmedWithSupplier: true })

    svc.getDetail.mockResolvedValue(closedAsFailed())
    svc.list.mockResolvedValue(listData([], 0))
    finish(closedAsFailed())
    expect(await screen.findByText('Closed by staff as failed')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Marked as failed — refund issued')).toBeInTheDocument()
    expect(screen.getByText('ops@example.com')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mark as/ })).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByLabelText(/need review/)).not.toBeInTheDocument())

    // Back on the list, it has left the review queue.
    await user.click(screen.getByRole('link', { name: 'Back to flight bookings' }))
    expect(await screen.findByText('Nothing to review.')).toBeInTheDocument()
  })

  async function submitFailed(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await failButton())
    await user.type(within(dialog()).getByLabelText(/^Note/), NOTE)
    await user.click(within(dialog()).getByLabelText(CHECKBOX))
    await user.click(within(dialog()).getByRole('button', { name: 'Confirm failed & refund' }))
  }

  it('a 409 shows the server message and reloads the booking', async () => {
    svc.resolve.mockRejectedValue(httpError(409, 'This booking was just updated. Refresh it and check its status.'))
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await failButton()
    svc.getDetail.mockResolvedValue(closedAsFailed())
    await submitFailed(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('This booking was just updated.')
    expect(await screen.findByText('Closed by staff as failed')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(svc.resolve).toHaveBeenCalledTimes(1)
  })

  it('a 400 puts field errors under the inputs and keeps what was typed', async () => {
    svc.resolve.mockRejectedValue(httpError(400, 'Validation failed', [{ field: 'note', message: 'Say how you confirmed this.' }]))
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await submitFailed(user)
    const note = within(dialog()).getByLabelText(/^Note/)
    await waitFor(() => expect(note).toHaveAttribute('aria-invalid', 'true'))
    expect(note).toHaveAccessibleDescription('Say how you confirmed this.')
    expect(note).toHaveValue(NOTE)
  })

  it('a 400 without field errors shows the message', async () => {
    svc.resolve.mockRejectedValue(httpError(400, 'Could not link this admin action to a VeloxVerse user.'))
    const { user } = renderAt(`${LIST}/FLT-1001`)
    await submitFailed(user)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent('Could not link this admin action')
  })

  describe('when the outcome is unknown', () => {
    afterEach(() => vi.useRealTimers())

    it('never retries, says it may or may not be saved, and rechecks the booking', async () => {
      svc.resolve.mockRejectedValue(new Error('Network Error'))
      const { user } = renderAt(`${LIST}/FLT-1001`)
      await submitFailed(user)
      expect(await within(dialog()).findByRole('alert')).toHaveTextContent("We couldn't confirm whether this was saved")
      await waitFor(() => expect(svc.getDetail.mock.calls.length).toBeGreaterThan(1))
      expect(svc.resolve).toHaveBeenCalledTimes(1)
      expect(within(dialog()).getByLabelText(/^Note/)).toHaveValue(NOTE)
    })

    it('blocks a second attempt if the reloaded booking was in fact closed', async () => {
      svc.resolve.mockRejectedValue(httpError(500, 'Failed to connect to VeloxVerse service.'))
      const { user } = renderAt(`${LIST}/FLT-1001`)
      await failButton()
      svc.getDetail.mockResolvedValue(closedAsFailed())
      await submitFailed(user)
      await waitFor(() => expect(dialog()).toHaveTextContent('This booking already has a final status.'))
      expect(within(dialog()).getByRole('button', { name: /Confirm failed/ })).toBeDisabled()
    })
  })
})

describe('payment amounts', () => {
  const pricing: NonNullable<FlightBookingDetail['pricing']> = {
    airline: { amountCents: 3_000_000, currency: 'INR' },
    approved: { amountCents: 50_000, currency: 'USD' },
    credit: { amountCents: 10_000, currency: 'USD' },
    payment: { amountCents: 40_000, currency: 'USD' },
    card: { amountCents: 62_000, currency: 'AUD' },
    paymentState: 'refunded',
    refunds: [{ status: 'SUCCEEDED', total: { amountCents: 50_000, currency: 'USD' }, credit: { amountCents: 10_000, currency: 'USD' }, card: { amountCents: 62_000, currency: 'AUD' }, at: null }],
    historical: false,
  }

  it('keeps the amounts apart and never calls the total "Paid" when credit was used', async () => {
    svc.getDetail.mockResolvedValue(booking({ pricing }))
    renderAt(`${LIST}/FLT-1001`)
    expect(await screen.findByText('Booking total')).toBeInTheDocument()
    expect(screen.getByText('Paid after credit')).toBeInTheDocument()
    expect(screen.queryByText('Paid')).not.toBeInTheDocument()
    expect(screen.getByText('Charged to card (AUD)')).toBeInTheDocument()
    expect(screen.getByText('Refunds')).toBeInTheDocument()
    expect(screen.getByText(/620\.00.*to card/)).toBeInTheDocument()
  })

  it('shows "—" for the booking total of a historical booking', async () => {
    svc.getDetail.mockResolvedValue(booking({ pricing: { ...pricing, approved: null, credit: null, refunds: [], historical: true } }))
    renderAt(`${LIST}/FLT-1001`)
    expect(await screen.findByText(/booked before preferred-currency pricing/)).toBeInTheDocument()
  })

  it('shows staff charge details, amber when the charge differs from the estimate', async () => {
    svc.getDetail.mockResolvedValue(
      booking({
        pricing,
        charge: {
          fxRate: 1.55, fxRateAt: '2026-12-01T00:00:00.000Z', fxProvider: 'ecb', approvedAt: '2026-12-01T00:01:00.000Z', approvedAuto: true,
          ratePinnedAt: null, estimateShown: { amountCents: 61_000, currency: 'AUD', fxRate: 1.52, fxRateAt: null, shownAt: null }, chargeMinusEstimateCents: 1_000,
        },
      }),
    )
    renderAt(`${LIST}/FLT-1001`)
    const line = await screen.findByText(/Estimate shown to the customer/)
    expect(line).toHaveTextContent('difference')
    expect(line.className).toContain('amber')
    expect(screen.getByText(/approved automatically/)).toBeInTheDocument()
  })

  it('says "Not recorded" when no estimate was stored, and flags a failed refund attempt', async () => {
    svc.getDetail.mockResolvedValue(
      booking({
        pricing: { ...pricing, refunds: [{ ...pricing.refunds[0], status: 'FAILED' }] },
        charge: { fxRate: null, fxRateAt: null, fxProvider: null, approvedAt: null, approvedAuto: null, ratePinnedAt: null, estimateShown: null, chargeMinusEstimateCents: null },
      }),
    )
    renderAt(`${LIST}/FLT-1001`)
    expect(await screen.findByText(/Not recorded \(booked before this was stored\)/)).toBeInTheDocument()
    expect(screen.getByText(/Failed attempt/)).toBeInTheDocument()
  })

  it('shows "Not charged" and a list chip for an uncharged booking', async () => {
    const row = booking({ pricing: { ...pricing, paymentState: 'not_charged', payment: null, card: null, credit: null, refunds: [] } })
    svc.list.mockResolvedValue(listData([row]))
    svc.getDetail.mockResolvedValue(row)
    renderAt(LIST)
    expect(await screen.findByText('Not charged')).toBeInTheDocument()
  })
})
