import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import ToastProvider from '@/app/providers/ToastProvider'
import SidebarNavItem from '@/components/layout/SidebarNavItem'
import { SIDEBAR_CONFIG } from '@/config/sidebarConfig'
import { canAccess } from '@/config/routeAccess'
import { BILLING_SERVICES, serviceLabel } from '../../billingReports'
import { reviewReasonInfo } from '../../flightBookings'
import type { FlightBookingDetail, FlightChange, FlightChangeQuote } from '../../types'

const svc = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), quote: vi.fn(), complete: vi.fn(), reject: vi.fn(), open: vi.fn() }))
const bookingSvc = vi.hoisted(() => ({ list: vi.fn(), getDetail: vi.fn() }))

vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../vvAdminService', () => ({
  vvFlightChangeService: svc,
  vvFlightBookingService: bookingSvc,
  vvFlightCancellationService: { list: async () => ({ rows: [], total: 0 }), preview: async () => ({ mode: 'STAFF_REQUEST', problem: 'A paid date change is open.' }) },
  pickdropEmailsService: {},
}))

const { default: QueuePage } = await import('../../pages/VVFlightChangesPage')
const { default: DetailPage } = await import('../../pages/VVFlightChangeDetailPage')
const { default: BookingPage } = await import('../../pages/VVFlightBookingDetailPage')

const QUEUE = '/dashboard/veloxverse/flight-changes'
const DETAIL = `${QUEUE}/CHG-1`
const BOOKING = '/dashboard/veloxverse/flight-bookings/FLT-1001'
const NOTE = 'Agent confirmed by phone, ref 9'
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

const quote = (over: Partial<FlightChangeQuote> = {}): FlightChangeQuote => ({
  version: 1, departureDate: '2030-02-03', returnDate: '2030-02-12', flights: 'AK 702; return AK 709', airlineCents: 3_380, feeCents: 1_352, veloxPaidCents: 0,
  totalCents: 3_380, currency: 'AUD', expiresAt: '2030-01-11T08:00:00Z', expired: false, ...over,
})

function change(over: Partial<FlightChange> = {}): FlightChange {
  return {
    id: 'c1', reference: 'CHG-1', orderNo: 'FLT-1001', bookingStatus: 'SUCCEEDED', route: 'KUL → SIN', airline: 'AirAsia', pnr: 'OLD123', supplier: 'airasia',
    tfBookingReference: 'TFB-77', status: 'REQUESTED', message: null, requestedAt: ago(2), refundStatus: 'NONE', payable: false, paymentId: null, mode: 'STAFF_REQUEST',
    underReview: false, reviewReason: null, sentAt: null, newTfBookingReference: null, lastAirlineStatus: null, outcome: null,
    oldDates: { departureDate: '2030-01-20', returnDate: '2030-01-28' }, newDates: { departureDate: '2030-02-03', returnDate: '2030-02-12' },
    quote: null, quoteDetail: null, customerNote: 'Wedding moved', staffNote: null, handledBy: null,
    history: [{ at: ago(2), event: 'requested', by: 'customer', note: 'Wedding moved' }], ...over,
  }
}
const quoted = (over: Partial<FlightChange> = {}) =>
  change({ status: 'QUOTED', quote: quote(), quoteDetail: { airline: { dueCents: 10_000, feeCents: 4_000, currency: 'MYR' }, fx: { rate: 0.338, provider: 'ecb', at: ago(0) } }, ...over })
const paid = (over: Partial<FlightChange> = {}) => quoted({ status: 'PAID', paymentId: 'pay-2', ...over })
const online = (over: Partial<FlightChange> = {}) => paid({ mode: 'API', sentAt: ago(0), newTfBookingReference: 'TFB-NEW', ...over })
const inReview = () => online({ reviewReason: 'airline_Unconfirmed', underReview: true })

const listOf = (rows: FlightChange[], total = rows.length) => ({ rows, total, page: 1, limit: 100 })
const httpError = (status: number, message: string) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { message } } })

const booking = (over: Partial<FlightBookingDetail> = {}): FlightBookingDetail => ({
  orderNo: 'FLT-1001', status: 'SUCCEEDED', needsReview: false, reviewReason: null, reviewFlaggedAt: null, canResolve: false, cannotResolveReason: 'Final.',
  customer: { userId: 'u1', email: 'asha@example.com', name: 'Asha Rao' }, origin: 'KUL', destination: 'SIN', departureDate: '2030-01-20', returnDate: '2030-01-28',
  airline: 'AirAsia', airlineCode: 'AK', supplier: 'airasia', cabinClass: 'ECONOMY', travellers: { adults: 1, children: 0, infants: 0 }, fare: { amountCents: 10_000, currency: 'MYR' },
  pnr: 'OLD123', supplierBookingRef: null, tfBookingId: 'TFB-77', tfRoutingId: 'R', tfStatus: 'Succeeded', sentToAirlineAt: null, refundState: null, createdAt: ago(9), updatedAt: ago(9),
  passengers: [], payment: null, charge: null, startBookingError: null, resolution: null, ...over,
})

function renderAt(path: string) {
  const navItem = SIDEBAR_CONFIG.admin.find((i) => i.badge === 'flightChanges')!
  const router = createMemoryRouter(
    [
      { path: QUEUE, element: <><nav><SidebarNavItem item={navItem} /></nav><QueuePage /></> },
      { path: `${QUEUE}/:reference`, element: <DetailPage /> },
      { path: '/dashboard/veloxverse/flight-bookings/:orderNo', element: <BookingPage /> },
    ],
    { initialEntries: [path] },
  )
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...view, router, user: userEvent.setup() }
}

const type = (label: string | RegExp, value: string, root: HTMLElement = document.body) => fireEvent.change(within(root).getByLabelText(label), { target: { value } })

/** Answers the list like VeloxVerse does for each filter. */
function serve(rows: FlightChange[]) {
  svc.list.mockImplementation(async (p: { status?: string; open?: boolean; review?: boolean; limit?: number }) => {
    const hit = rows.filter((r) =>
      p.review ? r.status === 'PAID' && r.reviewReason : p.status ? r.status === p.status : p.open ? ['REQUESTED', 'QUOTED', 'ACCEPTED', 'PAID'].includes(r.status) : true)
    return listOf(hit.slice(0, p.limit), hit.length)
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  serve([])
  svc.get.mockResolvedValue(change())
  bookingSvc.getDetail.mockResolvedValue(booking())
  bookingSvc.list.mockResolvedValue({ bookings: [], pagination: {}, summary: { needsReview: 0 } })
})

describe('date changes queue', () => {
  const rows = [
    change({ id: 'a', reference: 'CHG-OLD', requestedAt: ago(9) }),
    online({ id: 'b', reference: 'CHG-AUTO', requestedAt: ago(8) }),
    paid({ id: 'c', reference: 'CHG-PAID', requestedAt: ago(3) }),
    { ...inReview(), id: 'd', reference: 'CHG-REVIEW', requestedAt: ago(1) },
    change({ id: 'e', reference: 'CHG-DONE', status: 'COMPLETED' }),
  ]

  it('puts needs-review first, then paid, then the rest; the badge counts only what waits on staff', async () => {
    serve(rows)
    renderAt(QUEUE)
    await screen.findByText('CHG-OLD')
    expect(screen.getAllByText(/^CHG-/).map((n) => n.textContent)).toEqual(['CHG-REVIEW', 'CHG-PAID', 'CHG-AUTO', 'CHG-OLD'])
    expect(await screen.findByLabelText('3 need action')).toBeInTheDocument()
    expect(await screen.findByText('Needs review (1)')).toBeInTheDocument()
    expect(svc.list).toHaveBeenCalledWith({ open: true, page: 1, limit: 100 })
    expect(screen.getByText("The airline's answer is unclear (Unconfirmed)")).toBeInTheDocument()
  })

  it('"Needs review" asks for review=true; "All" sends the filters', async () => {
    serve(rows)
    const { user } = renderAt(`${QUEUE}?tab=review`)
    expect(await screen.findByText('CHG-REVIEW')).toBeInTheDocument()
    expect(screen.queryByText('CHG-PAID')).not.toBeInTheDocument()
    await user.click(screen.getByText('All date changes'))
    await user.selectOptions(await screen.findByLabelText('Status'), 'COMPLETED')
    await user.type(screen.getByLabelText('Order number'), 'FLT-1001{Enter}')
    await waitFor(() => expect(svc.list).toHaveBeenCalledWith({ status: 'COMPLETED', orderNo: 'FLT-1001', page: 1, limit: 20 }))
  })

  it('highlights a departure within 48 hours and an expired price', async () => {
    const today = new Date()
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    serve([quoted({ oldDates: { departureDate: day, returnDate: null }, quote: quote({ expired: true }) })])
    renderAt(QUEUE)
    expect(await screen.findByText('Departs within 48 hours')).toBeInTheDocument()
    expect(screen.getByText('Price expired')).toBeInTheDocument()
  })

  it('is admin-only', () => {
    expect(canAccess('support', QUEUE)).toBe(false)
    expect(canAccess('admin', DETAIL)).toBe(true)
  })
})

describe('sending a price', () => {
  function fill() {
    const form = screen.getByRole('form', { name: 'Send price' })
    type('New flights', 'AK 702, 3 Feb 09:10–10:15', form)
    type('Airline asks in total', '100', form)
    type('Change fee inside it', '40.00', form)
    type('Airline currency', 'myr', form)
    type('Price valid until', '2030-01-11T08:00', form)
    fireEvent.click(within(form).getByLabelText('The airline gave this price.'))
    return form
  }

  it('sends cents in the airline currency, and shows the converted total it gets back', async () => {
    svc.quote.mockResolvedValue(quoted())
    renderAt(DETAIL)
    await screen.findByText(/Check the flights and price/)
    svc.get.mockResolvedValue(quoted())
    fireEvent.submit(fill())
    await waitFor(() => expect(svc.quote).toHaveBeenCalledTimes(1))
    // The customer's own dates are left out.
    expect(svc.quote).toHaveBeenCalledWith('CHG-1', {
      flights: 'AK 702, 3 Feb 09:10–10:15', dueCents: 10_000, feeCents: 4_000, currency: 'MYR', expiresAt: new Date('2030-01-11T08:00').toISOString(), confirmedWithSupplier: true,
    })
    expect(await screen.findByText('Price sent')).toBeInTheDocument()
    expect(screen.getByText('Customer pays').parentElement).toHaveTextContent('33.80')
  })

  it('sends other dates when staff offer them, and nothing while the form is incomplete', async () => {
    svc.quote.mockResolvedValue(quoted())
    renderAt(DETAIL)
    await screen.findByText(/Check the flights and price/)
    fireEvent.submit(screen.getByRole('form', { name: 'Send price' }))
    expect(await screen.findByText('Describe the new flights (number, date and times).')).toBeInTheDocument()
    expect(svc.quote).not.toHaveBeenCalled()
    const form = fill()
    type('Departure', '2030-02-04', form)
    fireEvent.submit(form)
    await waitFor(() => expect(svc.quote).toHaveBeenCalledWith('CHG-1', expect.objectContaining({ departureDate: '2030-02-04', returnDate: '2030-02-12' })))
  })

  it('replacing an accepted price warns, and moves it back to "Price sent"', async () => {
    svc.get.mockResolvedValue(quoted({ status: 'ACCEPTED' }))
    renderAt(DETAIL)
    expect(await screen.findByText(/A new one asks them again/)).toBeInTheDocument()
    expect(screen.getByText(/has not paid. Do not change the ticket/)).toBeInTheDocument()
    svc.quote.mockResolvedValue(quoted({ quote: quote({ version: 2 }) }))
    svc.get.mockResolvedValue(quoted({ quote: quote({ version: 2 }) }))
    fireEvent.submit(fill())
    expect(await screen.findByText('Price sent')).toBeInTheDocument()
  })

  it.each([503, 409, 400])('shows the server message on %i', async (status) => {
    svc.quote.mockRejectedValue(httpError(status, 'The words of the server.'))
    renderAt(DETAIL)
    await screen.findByText(/Check the flights and price/)
    fireEvent.submit(fill())
    expect(await screen.findByRole('alert')).toHaveTextContent('The words of the server.')
    expect(svc.quote).toHaveBeenCalledTimes(1)
  })

  it('shows the three Flexi amounts exactly as sent, only when Velox pays a part', async () => {
    svc.get.mockResolvedValue(quoted({ quote: quote({ veloxPaidCents: 338, totalCents: 3_042 }) }))
    const { unmount } = renderAt(DETAIL)
    expect((await screen.findByText("Airline's price")).parentElement).toHaveTextContent('33.80')
    expect(screen.getByText('Paid by Velox (Flexi)').parentElement).toHaveTextContent(/−.*3\.38/)
    expect(screen.getByText('Customer pays').parentElement).toHaveTextContent('30.42')
    unmount()
    svc.get.mockResolvedValue(quoted())
    renderAt(DETAIL)
    await screen.findByText('Customer pays')
    expect(screen.queryByText('Paid by Velox (Flexi)')).not.toBeInTheDocument()
  })
})

describe('what staff may do', () => {
  const recordForm = () => screen.queryByRole('form', { name: 'Record the change' })
  const actions = () => screen.queryByRole('button', { name: /Not made|Can't be changed/ })

  it('"Record the change" appears only on a paid change', async () => {
    for (const [c, record, price] of [
      [change(), false, true],
      [quoted(), false, true],
      [quoted({ status: 'ACCEPTED' }), false, true],
      [paid(), true, false],
    ] as const) {
      svc.get.mockResolvedValue(c)
      const view = renderAt(DETAIL)
      await screen.findByText('Old dates')
      expect(!!recordForm(), c.status).toBe(record)
      expect(!!screen.queryByRole('form', { name: 'Send price' }), c.status).toBe(price)
      expect(actions(), c.status).toBeInTheDocument()
      view.unmount()
    }
  })

  it('closed changes are read only', async () => {
    for (const status of ['COMPLETED', 'FAILED', 'REJECTED', 'DECLINED', 'WITHDRAWN', 'CLOSED'] as const) {
      svc.get.mockResolvedValue(quoted({ status }))
      const view = renderAt(DETAIL)
      await screen.findByText('Old dates')
      expect(screen.queryByRole('form')).not.toBeInTheDocument()
      expect(actions()).not.toBeInTheDocument()
      view.unmount()
    }
  })

  it('an online paid change has no actions until it needs review', async () => {
    svc.get.mockResolvedValue(online())
    const view = renderAt(DETAIL)
    expect(await screen.findByText(/Being made with the airline automatically/)).toBeInTheDocument()
    expect(recordForm()).toBeNull()
    expect(actions()).toBeNull()
    view.unmount()

    svc.get.mockResolvedValue(inReview())
    renderAt(DETAIL)
    expect(await screen.findByRole('alert')).toHaveTextContent('Look up TFB-NEW in TravelFusion')
    expect(screen.getByRole('alert')).toHaveTextContent('Never refund before checking')
    expect(screen.getByLabelText(/New TravelFusion reference/)).toHaveValue('TFB-NEW')
    expect(actions()).toBeInTheDocument()
  })

  it('says "not sent" only when sentAt agrees', async () => {
    svc.get.mockResolvedValue(online({ reviewReason: 'too_late_to_send', sentAt: null }))
    const view = renderAt(DETAIL)
    expect(await screen.findByRole('alert')).toHaveTextContent('Make the change with the airline and record it')
    expect(screen.getByLabelText(/New TravelFusion reference/)).toHaveValue('')
    view.unmount()
    svc.get.mockResolvedValue(online({ reviewReason: 'too_late_to_send' }))
    renderAt(DETAIL)
    expect(await screen.findByRole('alert')).toHaveTextContent('Never refund before checking')
  })
})

describe('recording the change', () => {
  function fill(outward = '2030-02-03') {
    const form = screen.getByRole('form', { name: 'Record the change' })
    type(/^Airline reference/, 'abc123', form)
    for (const [name, number, day] of [['Outward flight', 'ak 702', outward], ['Return flight', 'AK709', '2030-02-12']]) {
      const leg = within(form).getByRole('group', { name })
      type('Flight number', number, leg)
      type('Departs (local time)', `${day}T09:10`, leg)
      type('Arrives (local time)', `${day}T10:15`, leg)
    }
    type(/^Note/, NOTE, form)
    fireEvent.click(within(form).getByLabelText('The airline has made this change.'))
    return form
  }

  it('sends local airport times, needs an answer about extras, then shows the new PNR', async () => {
    svc.get.mockResolvedValue(paid())
    renderAt(DETAIL)
    await screen.findByText(/The customer has paid/)
    const form = fill()
    for (const radio of within(form).getAllByRole('radio')) expect(radio).not.toBeChecked()
    fireEvent.submit(form)
    expect(await screen.findByText('Say whether seats, meals and bags carried over.')).toBeInTheDocument()
    expect(svc.complete).not.toHaveBeenCalled()

    const flights = [
      { direction: 'outward' as const, flightNumber: 'AK702', origin: 'KUL', destination: 'SIN', departs: '03/02/2030-09:10', arrives: '03/02/2030-10:15' },
      { direction: 'return' as const, flightNumber: 'AK709', origin: 'SIN', destination: 'KUL', departs: '12/02/2030-09:10', arrives: '12/02/2030-10:15' },
    ]
    const done = paid({ status: 'COMPLETED', pnr: 'ABC123', outcome: { pnr: 'ABC123', tfBookingReference: null, flights, extrasKept: false, previous: { departureDate: '2030-01-20', returnDate: '2030-01-28', pnr: 'OLD123' } } })
    svc.complete.mockResolvedValue(done)
    svc.get.mockResolvedValue(done)
    fireEvent.click(within(form).getByLabelText(/^No —/))
    fireEvent.submit(form)
    await waitFor(() => expect(svc.complete).toHaveBeenCalledWith('CHG-1', { pnr: 'ABC123', flights, extrasKept: false, note: NOTE, confirmedWithSupplier: true }))
    expect(await screen.findByText('The change as made')).toBeInTheDocument()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    expect(screen.getByText('PNR before').parentElement).toHaveTextContent('OLD123')
  })

  it('refuses a first flight on another date than the one paid for', async () => {
    svc.get.mockResolvedValue(paid())
    renderAt(DETAIL)
    await screen.findByText(/The customer has paid/)
    const form = fill('2030-02-05')
    fireEvent.click(within(form).getByLabelText(/^Yes/))
    fireEvent.submit(form)
    expect(await screen.findByText(/first outward flight must leave on 3 Feb 2030/)).toBeInTheDocument()
    expect(svc.complete).not.toHaveBeenCalled()
  })

  it('keeps connecting flights in order, outward before return', async () => {
    svc.get.mockResolvedValue(paid())
    const { user } = renderAt(DETAIL)
    await screen.findByText(/The customer has paid/)
    await user.click(screen.getByRole('button', { name: 'Add connecting outward flight' }))
    expect(screen.getAllByRole('group').map((g) => g.querySelector('legend')?.textContent).slice(0, 3)).toEqual(['Outward flight 1', 'Outward flight 2', 'Return flight'])
  })
})

describe('refusing a change', () => {
  it('on a paid change: says it refunds in full, needs the check, then shows "Not made" and the refund status', async () => {
    svc.get.mockResolvedValue(paid())
    const { user } = renderAt(DETAIL)
    await user.click(await screen.findByRole('button', { name: 'Not made, refund' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent(/refunds the customer's payment for the change in full.*33\.80/)
    type('Why?', 'Airline refused the change', dialog)
    const confirm = within(dialog).getByRole('button', { name: 'Not made, refund' })
    expect(confirm).toBeDisabled()
    await user.click(within(dialog).getByLabelText(/I checked/))
    const failed = paid({ status: 'FAILED', refundStatus: 'PENDING' })
    svc.reject.mockResolvedValue(failed)
    svc.get.mockResolvedValue(failed)
    await user.click(confirm)
    await waitFor(() => expect(svc.reject).toHaveBeenCalledWith('CHG-1', 'Airline refused the change'))
    expect(await screen.findByText('Not made')).toBeInTheDocument()
    expect(screen.getByText('Refund not started yet')).toBeInTheDocument()
  })

  it('never promises a refund when nothing was paid', async () => {
    svc.get.mockResolvedValue(paid({ paymentId: null, quote: quote({ totalCents: 0, veloxPaidCents: 3_380 }) }))
    const { user } = renderAt(DETAIL)
    await user.click(await screen.findByRole('button', { name: 'Not made' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('nothing to refund')
  })

  it('shows the server message when the customer is paying right now, and "may have been saved" when there is no answer', async () => {
    const { user } = renderAt(DETAIL)
    await user.click(await screen.findByRole('button', { name: "Can't be changed" }))
    const dialog = screen.getByRole('dialog')
    type('Why?', 'Fare does not allow changes', dialog)
    svc.reject.mockRejectedValue(httpError(409, 'It is being paid right now.'))
    await user.click(within(dialog).getByRole('button', { name: 'Refuse this change' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('It is being paid right now.')
    svc.reject.mockRejectedValue(new Error('Network Error'))
    await user.click(within(dialog).getByRole('button', { name: 'Refuse this change' }))
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent("couldn't confirm whether this was saved"))
  })
})

describe('booking page', () => {
  it('lists its date changes, and shows the server message when a second one is refused', async () => {
    svc.list.mockResolvedValue(listOf([quoted()]))
    svc.open.mockRejectedValue(httpError(409, 'A date change for this booking is already in progress.'))
    const { user } = renderAt(BOOKING)
    expect(await screen.findByText('CHG-1')).toBeInTheDocument()
    expect(svc.list).toHaveBeenCalledWith({ orderNo: 'FLT-1001', limit: 100 })
    await user.click(screen.getByRole('button', { name: 'Request date change' }))
    const dialog = screen.getByRole('dialog')
    type('New departure', '2030-02-03', dialog)
    type('New return', '2030-02-12', dialog)
    type('Note', 'Customer phoned', dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Open date change' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already in progress')
    expect(svc.open).toHaveBeenCalledWith('FLT-1001', { departureDate: '2030-02-03', returnDate: '2030-02-12', note: 'Customer phoned' })
  })

  it('a one-way booking sends no return date and opens the new change', async () => {
    bookingSvc.getDetail.mockResolvedValue(booking({ returnDate: null }))
    svc.open.mockResolvedValue(change())
    const { user, router } = renderAt(BOOKING)
    await user.click(await screen.findByRole('button', { name: 'Request date change' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByLabelText('New return')).not.toBeInTheDocument()
    type('New departure', '2030-02-03', dialog)
    type('Note', 'Customer phoned', dialog)
    await user.click(within(dialog).getByRole('button', { name: 'Open date change' }))
    await waitFor(() => expect(router.state.location.pathname).toBe(DETAIL))
    expect(svc.open).toHaveBeenCalledWith('FLT-1001', { departureDate: '2030-02-03', note: 'Customer phoned' })
  })

  it('offers no button on a booking that is not confirmed', async () => {
    bookingSvc.getDetail.mockResolvedValue(booking({ status: 'CANCELLED' }))
    renderAt(BOOKING)
    await screen.findByText('Supplier references')
    expect(screen.queryByRole('button', { name: 'Request date change' })).not.toBeInTheDocument()
  })
})

it('billing and cancellations know about date changes', () => {
  expect(serviceLabel('FLIGHT_CHANGE')).toBe('Flight date change')
  expect(BILLING_SERVICES).toContain('FLIGHT_CHANGE')
  expect(reviewReasonInfo('refund_dates_changed')?.label).toContain('staff work out the refund')
})
