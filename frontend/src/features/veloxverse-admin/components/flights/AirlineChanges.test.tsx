import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import ToastProvider from '@/app/providers/ToastProvider'
import SidebarNavItem from '@/components/layout/SidebarNavItem'
import { canAccess } from '@/config/routeAccess'
import { SIDEBAR_CONFIG } from '@/config/sidebarConfig'
import { nextStep, outcomesFor, reasonLabel, severityMeta } from '../../airlineChanges'
import { stepLabel, stepStaffAction } from '../../audit'
import type { AirlineChange } from '../../types'

const svc = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), close: vi.fn() }))
vi.mock('../../vvAdminService', () => ({
  vvAirlineChangeService: svc,
  vvFlightBookingService: {},
  vvFlightChangeService: {},
  vvFlightCancellationService: {},
  pickdropEmailsService: {},
}))
const { default: QueuePage } = await import('../../pages/VVAirlineChangesPage')
const { default: DetailPage } = await import('../../pages/VVAirlineChangeDetailPage')
const { default: Panel } = await import('./AirlineChangePanel')

const PATH = '/dashboard/veloxverse/flight-airline-changes'
const leg = (dep: string, arr: string) => ({ direction: 'outward' as const, flightNumber: '808', flightCode: 'VA808', origin: 'SYD', destination: 'MEL', departs: `02/03/2030-${dep}`, arrives: `02/03/2030-${arr}` })
const change = (over: Partial<AirlineChange> = {}): AirlineChange => ({
  id: '1', reference: 'ACH-1', severity: 'MAJOR', status: 'WAITING_STAFF', reasons: ['time'], before: [leg('07:00', '08:35')], after: [leg('09:00', '10:35')], originalFlights: null,
  airlineStatus: 'Ticketed', airlineActions: null, foundAt: '2030-01-01T00:00:00Z', sharedAt: '2030-01-01T00:05:00Z', emailStatus: 'SENT',
  customer: { choice: 'CANCEL', note: 'Too late for my meeting', answeredAt: '2030-01-01T01:00:00Z' }, staff: { outcome: null, note: null, handledBy: null, handledAt: null },
  history: [{ at: '2030-01-01T00:00:00Z', event: 'found', by: 'system' }], orderNo: 'FLT-1', bookingStatus: 'SUCCEEDED', route: 'SYD → MEL', departureDate: '2030-03-02',
  airline: 'Virgin Australia', supplier: 'virginaustralia', pnr: 'ABC123', tfBookingReference: 'TF1', ...over,
})
const listOf = (rows: AirlineChange[], mode = 'on') => ({ rows, total: rows.length, page: 1, limit: 20, mode })

function renderAt(path: string) {
  const nav = SIDEBAR_CONFIG.admin.find((i) => i.badge === 'airlineChanges')!
  const router = createMemoryRouter(
    [
      { path: PATH, element: <><nav><SidebarNavItem item={nav} /></nav><QueuePage /></> },
      { path: `${PATH}/:reference`, element: <DetailPage /> },
      { path: '/panel', element: <Panel orderNo="FLT-1" /> },
    ],
    { initialEntries: [path] },
  )
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><ToastProvider><RouterProvider router={router} /></ToastProvider></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  svc.list.mockResolvedValue(listOf([change()]))
  svc.get.mockResolvedValue({ ...change(), mode: 'on' })
})

describe('airline changes', () => {
  it('the queue shows what changed and what the customer wants, with the count in the menu', async () => {
    renderAt(PATH)
    expect(await screen.findByText('Wants to cancel')).toBeInTheDocument()
    expect(screen.getByText('Time moved by 60 minutes or more')).toBeInTheDocument()
    expect(await screen.findByLabelText('1 need action')).toBeInTheDocument()
    expect(svc.list).toHaveBeenCalledWith({ open: true, page: 1, limit: 20 })
  })

  it('says when it is switched off or in trial', async () => {
    svc.list.mockResolvedValue(listOf([], 'off'))
    renderAt(PATH)
    expect(await screen.findByText(/switched off/)).toBeInTheDocument()
    expect(screen.getByText('No open airline changes.')).toBeInTheDocument()
  })

  it('closing needs an outcome and a note, and is sent once', async () => {
    const closed = { ...change({ status: 'DONE', staff: { outcome: 'CANCELLED_WITH_AIRLINE', note: 'Agreed by phone', handledBy: 's@x', handledAt: '2030-01-02T00:00:00Z' } }), mode: 'on' }
    svc.close.mockImplementation(async () => {
      svc.get.mockResolvedValue(closed)
      return closed
    })
    renderAt(`${PATH}/ACH-1`)
    const button = await screen.findByRole('button', { name: 'Close this change' })
    expect(button).toBeDisabled()
    await userEvent.selectOptions(screen.getByLabelText('What was agreed?'), 'CANCELLED_WITH_AIRLINE')
    await userEvent.type(screen.getByLabelText('Note'), 'short')
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Note'), ' but now long enough')
    await userEvent.click(button)
    await waitFor(() => expect(svc.close).toHaveBeenCalledTimes(1))
    expect(svc.close).toHaveBeenCalledWith('ACH-1', { outcome: 'CANCELLED_WITH_AIRLINE', note: 'short but now long enough' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close this change' })).toBeNull())
  })

  it('a refusal shows the server’s words', async () => {
    svc.close.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 409, data: { message: 'This airline change is already closed.' } } }))
    renderAt(`${PATH}/ACH-1`)
    await userEvent.selectOptions(await screen.findByLabelText('What was agreed?'), 'NO_ACTION_NEEDED')
    await userEvent.type(screen.getByLabelText('Note'), 'nothing to do here')
    await userEvent.click(screen.getByRole('button', { name: 'Close this change' }))
    expect(await screen.findByText(/already closed/)).toBeInTheDocument()
  })

  it('the booking page lists its changes', async () => {
    renderAt('/panel')
    expect(await screen.findByRole('link', { name: 'ACH-1' })).toHaveAttribute('href', `${PATH}/ACH-1`)
  })

  it('the wording and the rules', () => {
    expect(outcomesFor({ severity: 'CANCELLED' })).not.toContain('ACCEPTED_WITH_AIRLINE')
    expect(nextStep(change({ status: 'WAITING_CUSTOMER', sharedAt: null }))).toMatch(/not been told yet/)
    expect(nextStep(change({ status: 'DONE' }))).toBeNull()
    expect(reasonLabel('something_new')).toBe('something new')
    expect(severityMeta('NEW').label).toBe('NEW')
    expect(stepLabel('airline_change_found')).toMatch(/changed or cancelled/)
    expect(stepStaffAction('airline_update_stuck')).toMatch(/Travelfusion/)
  })

  it('is for admins only', () => {
    expect(canAccess('admin', PATH)).toBe(true)
    expect(canAccess('support', PATH)).toBe(false)
  })
})
