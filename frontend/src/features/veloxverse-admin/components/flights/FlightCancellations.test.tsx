import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import ToastProvider from '@/app/providers/ToastProvider'
import SidebarNavItem from '@/components/layout/SidebarNavItem'
import { SIDEBAR_CONFIG } from '@/config/sidebarConfig'
import { canAccess } from '@/config/routeAccess'
import type { CancellationPreviewData, FlightBookingDetail, FlightCancellation } from '../../types'

const svc = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), recordOutcome: vi.fn(), preview: vi.fn(), cancelThroughApi: vi.fn(), openRequest: vi.fn() }))
const bookingSvc = vi.hoisted(() => ({ list: vi.fn(), getDetail: vi.fn(), resolve: vi.fn() }))

vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../vvAdminService', () => ({ vvFlightCancellationService: svc, vvFlightChangeService: { list: async () => ({ rows: [], total: 0, page: 1, limit: 100 }) }, vvFlightBookingService: bookingSvc, pickdropEmailsService: {} }))

const { default: QueuePage } = await import('../../pages/VVFlightCancellationsPage')
const { default: DetailPage } = await import('../../pages/VVFlightCancellationDetailPage')
const { default: BookingPage } = await import('../../pages/VVFlightBookingDetailPage')

const QUEUE = '/dashboard/veloxverse/flight-cancellations'
const BOOKING = '/dashboard/veloxverse/flight-bookings/FLT-1001'
const NOTE = 'Airline confirmed by phone, ref AB12CD'
const CHECK = 'I have checked this with the airline or TravelFusion.'

const day = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const amounts = { currency: 'INR', paidCents: 1_000_000, refundCents: 750_000, feeCents: 250_000 }

function cancellation(over: Partial<FlightCancellation> = {}): FlightCancellation {
  return {
    id: 'c1',
    reference: 'FC-0001',
    orderNo: 'FLT-1001',
    route: 'DEL → SYD',
    departureDate: day(20),
    supplier: 'AirAsia',
    mode: 'STAFF_REQUEST',
    status: 'REQUESTED',
    refundStatus: 'NONE',
    message: null,
    bookingStatus: 'SUCCEEDED',
    tfBookingReference: 'TFB-77',
    supplierCancelRef: null,
    customerNote: 'Change of plans',
    staffNote: null,
    resolvedBy: null,
    needsReview: false,
    reviewReason: null,
    pollCount: null,
    lastPolledAt: null,
    requestedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    airline: null,
    customer: null,
    preview: null,
    outcome: null,
    refund: null,
    history: [
      { at: '2026-12-06T10:00:00.000Z', event: 'requested', by: 'customer', note: 'Change of plans' },
      { at: '2026-12-06T11:00:00.000Z', event: 'opened_by_staff', by: 'staff:ops@example.com', note: 'Customer phoned' },
    ],
    ...over,
  }
}

const listOf = (rows: FlightCancellation[], total = rows.length) => ({ rows, total, page: 1, limit: 20 })

const httpError = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { message, ...extra } } })

function booking(over: Partial<FlightBookingDetail> = {}): FlightBookingDetail {
  return {
    orderNo: 'FLT-1001', status: 'SUCCEEDED', needsReview: false, reviewReason: null, reviewFlaggedAt: null, canResolve: false, cannotResolveReason: 'Final.',
    customer: { userId: 'u1', email: 'asha@example.com', name: 'Asha Rao' }, origin: 'DEL', destination: 'SYD', departureDate: day(20), returnDate: null,
    airline: 'AirAsia', airlineCode: 'AK', supplier: 'travelfusion', cabinClass: 'ECONOMY', travellers: { adults: 1, children: 0, infants: 0 },
    fare: { amountCents: 1_000_000, currency: 'INR' }, pnr: 'ABC123', supplierBookingRef: null, tfBookingId: 'TFB-77', tfRoutingId: 'ROUTE-88', tfStatus: 'Succeeded',
    sentToAirlineAt: null, refundState: null, createdAt: '2026-11-26T00:00:00.000Z', updatedAt: '2026-11-26T00:00:00.000Z', passengers: [], payment: null, charge: null,
    startBookingError: null, resolution: null, ...over,
  }
}

function renderAt(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const navItem = SIDEBAR_CONFIG.admin.find((i) => i.badge === 'flightCancellations')!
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
      { path: QUEUE, element: withNav(<QueuePage />) },
      { path: `${QUEUE}/:reference`, element: withNav(<DetailPage />) },
      { path: '/dashboard/veloxverse/flight-bookings/:orderNo', element: <BookingPage /> },
      { path: '/dashboard/veloxverse/refunds', element: <p>Refunds page</p> },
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

beforeEach(() => {
  vi.resetAllMocks()
  svc.list.mockImplementation(async (p: Record<string, unknown>) => (p.limit === 1 ? listOf([], 0) : listOf([])))
  svc.get.mockResolvedValue(cancellation())
  bookingSvc.getDetail.mockResolvedValue(booking())
  bookingSvc.list.mockResolvedValue({ bookings: [], pagination: { page: 1, limit: 1, total: 0, totalPages: 1 }, summary: { needsReview: 0 } })
})

describe('cancellations queue', () => {
  it('lists open requests and flagged ones together, oldest request first, once each', async () => {
    const old = cancellation({ id: 'a', reference: 'FC-OLD', requestedAt: new Date(Date.now() - 5 * 86_400_000).toISOString() })
    const flagged = cancellation({ id: 'b', reference: 'FC-FLAG', status: 'SUCCEEDED', refundStatus: 'REVIEW', needsReview: true, reviewReason: 'refund_not_issued', requestedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() })
    const fresh = cancellation({ id: 'c', reference: 'FC-NEW', requestedAt: new Date(Date.now() - 1 * 86_400_000).toISOString() })
    svc.list.mockImplementation(async (p: Record<string, unknown>) => {
      if (p.limit === 1) return listOf([], 0)
      if (p.status === 'REQUESTED') return listOf([fresh, old])
      if (p.needsReview) return listOf([flagged, old]) // `old` is in both reads
      return listOf([])
    })
    renderAt(QUEUE)
    await screen.findByText('FC-OLD')
    const order = screen.getAllByText(/^FC-/).map((e) => e.textContent)
    expect(order).toEqual(['FC-OLD', 'FC-FLAG', 'FC-NEW'])
  })

  it('shows the cancellation and refund status separately, and a request as "not cancelled yet"', async () => {
    svc.list.mockImplementation(async (p: Record<string, unknown>) => (p.status === 'REQUESTED' ? listOf([cancellation()]) : listOf([])))
    renderAt(QUEUE)
    expect(await screen.findByText('Requested — not cancelled yet')).toBeInTheDocument()
    expect(screen.getByText('No refund yet')).toBeInTheDocument()
  })

  it('highlights a departure within 48 hours', async () => {
    svc.list.mockImplementation(async (p: Record<string, unknown>) => (p.status === 'REQUESTED' ? listOf([cancellation({ departureDate: day(1) })]) : listOf([])))
    renderAt(QUEUE)
    expect(await screen.findByText(/departs within 48 hours/)).toBeInTheDocument()
  })

  it('shows the three counts and a menu badge that adds them up', async () => {
    svc.list.mockImplementation(async (p: Record<string, unknown>) => {
      if (p.limit !== 1) return listOf([])
      if (p.status === 'REQUESTED') return listOf([], 4)
      if (p.status === 'UNCONFIRMED') return listOf([], 2)
      if (p.refundStatus === 'REVIEW') return listOf([], 1)
      return listOf([], 0)
    })
    renderAt(QUEUE)
    const counts = await screen.findByLabelText('Cancellation counts')
    await waitFor(() => expect(within(counts).getByText('Open requests').nextSibling).toHaveTextContent('4'))
    expect(within(counts).getByText('Unconfirmed cancellations').nextSibling).toHaveTextContent('2')
    expect(within(counts).getByText('Refunds needing review').nextSibling).toHaveTextContent('1')
    expect(await screen.findByLabelText('7 need action')).toBeInTheDocument()
  })

  it('"All cancellations" sends the filters to the API', async () => {
    const { user } = renderAt(QUEUE)
    await screen.findByText('Nothing needs action.')
    await user.click(screen.getByRole('button', { name: 'All cancellations' }))
    await user.selectOptions(screen.getByLabelText('Cancellation status'), 'UNCONFIRMED')
    await user.selectOptions(screen.getByLabelText('Refund status'), 'REVIEW')
    await user.click(screen.getByLabelText('Needs review only'))
    await waitFor(() =>
      expect(svc.list).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'UNCONFIRMED', refundStatus: 'REVIEW', needsReview: true, page: 1, limit: 20 })),
    )
  })

  it('is admin-only', () => {
    expect(SIDEBAR_CONFIG.support.some((i) => i.path === QUEUE)).toBe(false)
    for (const role of ['super_admin', 'admin'] as const) expect(canAccess(role, QUEUE)).toBe(true)
    for (const role of ['support', 'employee', 'agent', 'affiliate'] as const) {
      expect(canAccess(role, QUEUE), role).toBe(false)
      expect(canAccess(role, `${QUEUE}/FC-0001`), role).toBe(false)
    }
  })
})

describe('cancellation detail', () => {
  const fillOutcome = async (user: ReturnType<typeof userEvent.setup>, refund: string, fee: string) => {
    await user.type(await screen.findByLabelText('Airline refund'), refund)
    await user.type(screen.getByLabelText('Airline fee'), fee)
    await user.type(screen.getByLabelText(/Note — how did you confirm/), NOTE)
    await user.click(screen.getByLabelText(CHECK))
  }

  it('REQUESTED: explains, shows history with staff attribution, and offers the form', async () => {
    renderAt(`${QUEUE}/FC-0001`)
    expect(await screen.findByText(/Cancel it with the airline first/)).toBeInTheDocument()
    expect(screen.getByText('Staff · ops@example.com')).toBeInTheDocument()
    expect(screen.getByText('Opened by staff')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Record outcome' })).toBeInTheDocument()
  })

  it('records "Cancelled" with the amounts in cents, and shows the result', async () => {
    const done = cancellation({ status: 'SUCCEEDED', refundStatus: 'ISSUED' })
    svc.recordOutcome.mockImplementation(async () => {
      svc.get.mockResolvedValue(done) // what the server returns from now on
      return done
    })
    const { user } = renderAt(`${QUEUE}/FC-0001`)
    const submit = await screen.findByRole('button', { name: 'Record: booking cancelled' })
    expect(submit).toBeDisabled()
    await fillOutcome(user, '7500', '2500.50')
    expect(submit).toBeEnabled()
    await user.click(submit)
    await waitFor(() =>
      expect(svc.recordOutcome).toHaveBeenCalledWith('FC-0001', {
        outcome: 'CANCELLED',
        refundCents: 750_000,
        feeCents: 250_050,
        note: NOTE,
        confirmedWithSupplier: true,
      }),
    )
    expect(svc.recordOutcome).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Cancelled — refund issued')).toBeInTheDocument()
    // The form is gone: a second outcome can't be recorded from the page.
    expect(screen.queryByRole('form', { name: 'Record outcome' })).not.toBeInTheDocument()
  })

  it('shows the server message when the total does not match, and changes nothing', async () => {
    svc.recordOutcome.mockRejectedValue(httpError(400, 'Refund plus fee (INR 9,000.00) must equal what was paid to the airline (INR 10,000.00).'))
    const { user } = renderAt(`${QUEUE}/FC-0001`)
    await fillOutcome(user, '7000', '2000')
    await user.click(screen.getByRole('button', { name: 'Record: booking cancelled' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('must equal what was paid to the airline')
    expect(screen.getByLabelText('Airline refund')).toHaveValue('7000')
    expect(screen.getByRole('form', { name: 'Record outcome' })).toBeInTheDocument()
  })

  it('records "Airline declined" with no amounts', async () => {
    svc.recordOutcome.mockResolvedValue(cancellation({ status: 'REJECTED' }))
    const { user } = renderAt(`${QUEUE}/FC-0001`)
    await user.click(await screen.findByLabelText(/Airline declined/))
    expect(screen.queryByLabelText('Airline refund')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText(/Note — how did you confirm/), NOTE)
    await user.click(screen.getByLabelText(CHECK))
    await user.click(screen.getByRole('button', { name: 'Record: airline declined' }))
    await waitFor(() => expect(svc.recordOutcome).toHaveBeenCalledWith('FC-0001', { outcome: 'REJECTED', note: NOTE, confirmedWithSupplier: true }))
    expect(await screen.findByText('Recorded: airline declined')).toBeInTheDocument()
  })

  it('a refused second outcome (409) shows the message and reloads', async () => {
    svc.recordOutcome.mockRejectedValue(httpError(409, 'This cancellation already has an outcome.'))
    const { user } = renderAt(`${QUEUE}/FC-0001`)
    await fillOutcome(user, '7500', '2500')
    svc.get.mockResolvedValue(cancellation({ status: 'SUCCEEDED', refundStatus: 'ISSUED' }))
    await user.click(screen.getByRole('button', { name: 'Record: booking cancelled' }))
    expect(await screen.findByText('Cancelled', { selector: 'span' })).toBeInTheDocument()
  })

  it('UNCONFIRMED (API): says TravelFusion could not confirm, never offers to cancel again', async () => {
    svc.get.mockResolvedValue(cancellation({ status: 'UNCONFIRMED', mode: 'API', pollCount: 5, lastPolledAt: new Date().toISOString() }))
    renderAt(`${QUEUE}/FC-0001`)
    expect(await screen.findByText(/TravelFusion couldn't confirm/)).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Record outcome' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cancel through TravelFusion|Cancel this booking/ })).not.toBeInTheDocument()
  })

  it('SUCCEEDED with refund REVIEW: says a person must settle it and links to the refund tools', async () => {
    svc.get.mockResolvedValue(cancellation({ status: 'SUCCEEDED', refundStatus: 'REVIEW', needsReview: true, reviewReason: 'refund_not_issued' }))
    renderAt(`${QUEUE}/FC-0001`)
    expect(await screen.findByText(/A person must settle the refund/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the refund tools' })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Record outcome' })).not.toBeInTheDocument()
  })

  it('FAILED / REJECTED are read-only', async () => {
    for (const status of ['FAILED', 'REJECTED'] as const) {
      svc.get.mockResolvedValue(cancellation({ status, message: 'Airline refused.' }))
      const { unmount } = (() => {
        renderAt(`${QUEUE}/FC-0001`)
        return { unmount: () => undefined }
      })()
      expect(await screen.findAllByText('Airline refused.')).not.toHaveLength(0)
      expect(screen.queryByRole('form', { name: 'Record outcome' })).not.toBeInTheDocument()
      unmount()
      document.body.innerHTML = ''
    }
  })

  it('shows airline and customer amounts exactly as sent, in their own currencies', async () => {
    svc.get.mockResolvedValue(
      cancellation({ status: 'SUCCEEDED', refundStatus: 'PENDING', airline: amounts, customer: { currency: 'AUD', paidCents: 18_000, refundCents: 13_500, feeCents: 4_500 } }),
    )
    renderAt(`${QUEUE}/FC-0001`)
    const amountsCard = (await screen.findByText('Amounts')).closest('div')!.parentElement!
    expect(amountsCard).toHaveTextContent('INR 7,500.00')
    expect(amountsCard).toHaveTextContent('AUD 135.00')
    expect(screen.getByText(/Refund processing/)).toBeInTheDocument()
  })

  it('says no refund is promised before the refund status is processing or issued', async () => {
    renderAt(`${QUEUE}/FC-0001`)
    expect(await screen.findByText(/No refund is promised to the customer/)).toBeInTheDocument()
  })

  it('shows "Cancellation not found." for an unknown reference', async () => {
    svc.get.mockRejectedValue(httpError(404, 'Not found'))
    renderAt(`${QUEUE}/NOPE`)
    expect(await screen.findByText('Cancellation not found.')).toBeInTheDocument()
  })
})

describe('booking page: cancel this booking', () => {
  const apiPreview = (): CancellationPreviewData => ({ mode: 'API', preview: { airline: amounts, customer: { currency: 'AUD', paidCents: 18_000, refundCents: 13_500, feeCents: 4_500 } }, problem: null })

  it('does not ask about bookings that are not confirmed', async () => {
    bookingSvc.getDetail.mockResolvedValue(booking({ status: 'UNCONFIRMED' }))
    renderAt(BOOKING)
    await screen.findByText('FLT-1001')
    expect(svc.preview).not.toHaveBeenCalled()
    expect(screen.queryByText('Cancel this booking', { selector: 'h2' })).not.toBeInTheDocument()
  })

  it('API airline: shows the quote in a confirm dialog and sends exactly those amounts', async () => {
    svc.preview.mockResolvedValue(apiPreview())
    svc.cancelThroughApi.mockResolvedValue(cancellation({ reference: 'FC-0009', mode: 'API', status: 'IN_PROGRESS' }))
    svc.get.mockResolvedValue(cancellation({ reference: 'FC-0009', mode: 'API', status: 'IN_PROGRESS' }))
    const { user, router } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel through TravelFusion' }))
    const dlg = screen.getByRole('dialog')
    expect(dlg).toHaveTextContent('INR 7,500.00')
    expect(dlg).toHaveTextContent('INR 2,500.00')
    expect(dlg).toHaveTextContent('AUD 135.00')
    await user.click(within(dlg).getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() => expect(svc.cancelThroughApi).toHaveBeenCalledWith('FLT-1001', { refundCents: 750_000, feeCents: 250_000, currency: 'INR' }))
    expect(svc.cancelThroughApi).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(router.state.location.pathname).toBe(`${QUEUE}/FC-0009`))
  })

  it('splits what is kept when Velox keeps some of its own charges', async () => {
    const quote = apiPreview()
    quote.preview!.customer!.veloxKeptCents = 1_500
    svc.preview.mockResolvedValue(quote)
    const { user } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel through TravelFusion' }))
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).getByText('Airline fee').parentElement).toHaveTextContent('AUD 30.00')
    expect(within(dlg).getByText('Velox charges kept').parentElement).toHaveTextContent('AUD 15.00')
    expect(dlg).not.toHaveTextContent('Velox adds none')
  })

  it('PREVIEW_CHANGED: shows the new quote and does not resend on its own', async () => {
    svc.preview.mockResolvedValue(apiPreview())
    const moved = { airline: { ...amounts, refundCents: 700_000, feeCents: 300_000 }, customer: null }
    svc.cancelThroughApi.mockRejectedValueOnce(httpError(409, 'The airline’s quote has changed.', { code: 'PREVIEW_CHANGED', details: { preview: moved } }))
    const { user } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel through TravelFusion' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm cancellation' }))
    expect(await screen.findByText(/quote has changed/)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent('INR 7,000.00')
    expect(svc.cancelThroughApi).toHaveBeenCalledTimes(1)
    svc.cancelThroughApi.mockResolvedValue(cancellation({ reference: 'FC-0009', mode: 'API' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm cancellation' }))
    await waitFor(() => expect(svc.cancelThroughApi).toHaveBeenLastCalledWith('FLT-1001', { refundCents: 700_000, feeCents: 300_000, currency: 'INR' }))
  })

  it('other airline (e.g. AirAsia): opens a request with a note and goes to the new cancellation', async () => {
    svc.preview.mockResolvedValue({ mode: 'STAFF_REQUEST', preview: null, problem: null })
    svc.openRequest.mockResolvedValue(cancellation({ reference: 'FC-0010' }))
    svc.get.mockResolvedValue(cancellation({ reference: 'FC-0010' }))
    const { user, router } = renderAt(BOOKING)
    expect(screen.queryByRole('button', { name: 'Cancel through TravelFusion' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Cancel this booking' }))
    const dlg = screen.getByRole('dialog')
    const open = within(dlg).getByRole('button', { name: 'Open cancellation' })
    expect(open).toBeDisabled()
    await user.type(within(dlg).getByLabelText('Why is this being cancelled?'), 'Too short')
    expect(open).toBeDisabled()
    await user.type(within(dlg).getByLabelText('Why is this being cancelled?'), ' — airline cancelled the flight, customer phoned')
    await user.click(open)
    await waitFor(() => expect(svc.openRequest).toHaveBeenCalledWith('FLT-1001', 'Too short — airline cancelled the flight, customer phoned'))
    await waitFor(() => expect(router.state.location.pathname).toBe(`${QUEUE}/FC-0010`))
  })

  it('a second request is refused with the server message', async () => {
    svc.preview.mockResolvedValue({ mode: 'STAFF_REQUEST', preview: null, problem: null })
    svc.openRequest.mockRejectedValue(httpError(409, 'There is already a cancellation in progress for this booking.'))
    const { user } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel this booking' }))
    const dlg = screen.getByRole('dialog')
    await user.type(within(dlg).getByLabelText('Why is this being cancelled?'), 'Airline cancelled the flight')
    await user.click(within(dlg).getByRole('button', { name: 'Open cancellation' }))
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('already a cancellation in progress')
  })

  it('a live cancellation: shows the server reason and no cancel button', async () => {
    svc.preview.mockResolvedValue({ mode: 'STAFF_REQUEST', preview: null, problem: 'A cancellation is already in progress for this booking.' })
    renderAt(BOOKING)
    expect(await screen.findByText('A cancellation is already in progress for this booking.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Cancel/ })).not.toBeInTheDocument()
  })
})

describe('booking page: an open cancellation', () => {
  const NO_CHANGE = "A date change can't be requested while a cancellation is open."
  const changeButton = () => screen.queryByRole('button', { name: 'Request date change' })
  const cancelButton = () => screen.queryByRole('button', { name: 'Cancel this booking' })

  beforeEach(() => svc.preview.mockResolvedValue({ mode: 'STAFF_REQUEST', preview: null, problem: null }))

  it.each([
    ['REQUESTED', 'Requested — not cancelled yet'],
    ['STARTING', 'Starting'],
    ['IN_PROGRESS', 'In progress with the airline'],
    ['UNCONFIRMED', 'Unconfirmed'],
  ] as const)('%s: banner, link and badge; no date change, and no preview', async (status, label) => {
    bookingSvc.getDetail.mockResolvedValue(booking({ cancellation: { reference: 'CXL-1', status } }))
    renderAt(BOOKING)
    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent(`Cancellation CXL-1 is open: ${label}.`)
    expect(within(banner).getByRole('link', { name: 'CXL-1' })).toHaveAttribute('href', `${QUEUE}/CXL-1`)
    expect(within(screen.getByRole('banner')).getByText(label)).toBeInTheDocument()
    // Above the note about the final status.
    expect(banner.compareDocumentPosition(screen.getByText('Final.')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText(NO_CHANGE)).toBeInTheDocument()
    expect(screen.getByText(/is already open$/)).toHaveTextContent('Cancellation CXL-1 is already open')
    expect(screen.getAllByRole('link', { name: 'CXL-1' })).toHaveLength(2)
    expect(changeButton()).not.toBeInTheDocument()
    expect(cancelButton()).not.toBeInTheDocument()
    expect(svc.preview).not.toHaveBeenCalled()
  })

  it.each([
    ['REJECTED', { cancellation: { reference: 'CXL-1', status: 'REJECTED' as const } }],
    ['WITHDRAWN', { cancellation: { reference: 'CXL-1', status: 'WITHDRAWN' as const } }],
    ['null', { cancellation: null }],
    ['missing', {}],
  ])('%s: no banner, both actions as before', async (_name, over) => {
    bookingSvc.getDetail.mockResolvedValue(booking(over))
    renderAt(BOOKING)
    await waitFor(() => expect(cancelButton()).toBeInTheDocument())
    expect(changeButton()).toBeInTheDocument()
    expect(screen.queryByText(/is open:/)).not.toBeInTheDocument()
    expect(screen.queryByText(NO_CHANGE)).not.toBeInTheDocument()
    expect(svc.preview).toHaveBeenCalledWith('FLT-1001')
  })

  it('the booking shows the cancellation right after it is opened, without a reload', async () => {
    svc.openRequest.mockImplementation(async () => {
      bookingSvc.getDetail.mockResolvedValue(booking({ cancellation: { reference: 'FC-0010', status: 'REQUESTED' } }))
      return { reference: undefined } // stays on the booking page
    })
    const { user } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel this booking' }))
    await user.type(within(screen.getByRole('dialog')).getByLabelText('Why is this being cancelled?'), 'Customer phoned to cancel')
    await user.click(screen.getByRole('button', { name: 'Open cancellation' }))
    expect(await screen.findByText(/is open:/)).toBeInTheDocument()
    expect(changeButton()).not.toBeInTheDocument()
  })

  it("keeps the server's refusal on screen when someone else opened one first", async () => {
    svc.openRequest.mockImplementation(async () => {
      bookingSvc.getDetail.mockResolvedValue(booking({ cancellation: { reference: 'FC-0010', status: 'REQUESTED' } }))
      throw httpError(409, 'There is already a cancellation in progress for this booking.')
    })
    const { user } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Cancel this booking' }))
    await user.type(within(screen.getByRole('dialog')).getByLabelText('Why is this being cancelled?'), 'Customer phoned to cancel')
    await user.click(screen.getByRole('button', { name: 'Open cancellation' }))
    expect(await screen.findByText(/is open:/)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent('already a cancellation in progress')
  })
})

describe("the airline's name", () => {
  const NAMED = { airlineName: 'Air Asia', airlineCode: 'AK', supplier: 'airasiaarms' }
  const queue = (row: FlightCancellation) =>
    svc.list.mockImplementation(async (p: Record<string, unknown>) => (p.status === 'REQUESTED' && p.limit !== 1 ? listOf([row]) : listOf([])))
  const wide = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }))
  afterEach(() => vi.unstubAllGlobals())

  it.each(['card', 'table'])('%s: name and code with the supplier under it, or the supplier alone', async (form) => {
    if (form === 'table') wide()
    queue(cancellation(NAMED))
    renderAt(QUEUE)
    expect(await screen.findByText('Air Asia (AK)')).toBeInTheDocument()
    expect(screen.getByText('airasiaarms')).toBeInTheDocument()
    expect(screen.queryAllByRole('table')).toHaveLength(form === 'table' ? 1 : 0)
    cleanup()
    queue(cancellation({ supplier: 'airasiaarms' }))
    renderAt(QUEUE)
    expect(await screen.findByText(/airasiaarms/)).toBeInTheDocument()
    expect(screen.queryByText(/Air Asia/)).not.toBeInTheDocument()
  })

  it('detail page', async () => {
    svc.get.mockResolvedValue(cancellation(NAMED))
    renderAt(`${QUEUE}/FC-0001`)
    expect((await screen.findByText('Airline')).parentElement).toHaveTextContent('AirlineAir Asia (AK)airasiaarms')
    cleanup()
    svc.get.mockResolvedValue(cancellation({ supplier: 'airasiaarms' }))
    renderAt(`${QUEUE}/FC-0001`)
    expect((await screen.findByText('Supplier')).parentElement).toHaveTextContent('airasiaarms')
  })
})
