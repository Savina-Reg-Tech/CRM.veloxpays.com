import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import ToastProvider from '@/app/providers/ToastProvider'
import { SERVICE_OPTIONS, USAGE_SERVICE_OPTIONS, serviceLabel } from './promo'
import type { CreatePromoCodeInput, PromoCode } from './types'

const svc = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }))
vi.mock('./vvAdminService', () => ({ vvPromoService: svc }))

const { PromoForm, PROMO_FORM_ID } = await import('./pages/VVPromoCodesPage')

const WARNING = /No maximum discount/

function open(promo?: PromoCode) {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <PromoForm promo={promo} onClose={() => {}} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...view, user: userEvent.setup() }
}

const setValue = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const submit = () => fireEvent.submit(document.getElementById(PROMO_FORM_ID)!)
const service = (name: string) => screen.getByRole('button', { name })

function fillBasics() {
  fireEvent.change(screen.getByPlaceholderText('WELCOME10'), { target: { value: 'FLY20' } })
  setValue('Discount in USD', '20')
}

async function created(): Promise<CreatePromoCodeInput> {
  await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
  return svc.create.mock.calls[0][0]
}

const saved = (over: Partial<PromoCode> = {}): PromoCode => ({
  id: 'p1', code: 'FLY20', discountType: 'FIXED', discountValue: 2_000, applicableServices: ['FLIGHT'], isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z', ...over,
})

beforeEach(() => {
  vi.resetAllMocks()
  svc.create.mockResolvedValue({})
  svc.update.mockResolvedValue({})
})

describe('service options', () => {
  it('lists Flights once in each list, and says that ALL leaves flights out', () => {
    for (const list of [SERVICE_OPTIONS, USAGE_SERVICE_OPTIONS]) expect(list.filter((o) => o.value === 'FLIGHT')).toHaveLength(1)
    expect(serviceLabel('ALL')).toBe('All services except flights')
  })
})

describe('promo form', () => {
  it('"All services except flights" sends ALL alone, and needs no dates', async () => {
    open()
    fillBasics()
    expect(service('All services except flights')).toHaveAttribute('aria-pressed', 'true')
    submit()
    const sent = await created()
    expect(sent.applicableServices).toEqual(['ALL'])
    expect(sent.startsAt).toBeUndefined()
    expect(sent.expiresAt).toBeUndefined()
  })

  it('Flights needs both dates, in order; a one-day offer is fine', async () => {
    const { user } = open()
    fillBasics()
    await user.click(service('Flights'))
    for (const [start, end, message] of [
      ['', '', 'needs both a start date and an end date'],
      ['2027-01-10', '', 'needs both a start date and an end date'],
      ['', '2027-01-10', 'needs both a start date and an end date'],
      ['2027-01-11', '2027-01-10', 'must be on or after the start date'],
    ]) {
      setValue('Starts on', start)
      setValue('Expires on', end)
      submit()
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))
    }
    expect(svc.create).not.toHaveBeenCalled()

    setValue('Starts on', '2027-01-10')
    submit()
    const sent = await created()
    expect(sent.applicableServices).toEqual(['ALL', 'FLIGHT'])
    expect(Date.parse(sent.expiresAt!)).toBeGreaterThan(Date.parse(sent.startsAt!))
  })

  it('warns about an uncapped percentage on flights without blocking it', async () => {
    const { user } = open(saved({ discountType: 'PERCENTAGE', startsAt: '2027-01-10T00:00:00.000Z', expiresAt: '2027-01-20T12:00:00.000Z' }))
    expect(screen.getByText(WARNING)).toBeInTheDocument()
    setValue('Maximum discount in USD', '50')
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument()
    setValue('Maximum discount in USD', '')
    await user.click(service('Flights'))
    expect(screen.queryByText(WARNING)).not.toBeInTheDocument()
    await user.click(service('Flights'))
    expect(screen.getByText(WARNING)).toBeInTheDocument()
    submit()
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1))
  })

  it("shows the server's own words when a code is refused", async () => {
    const message = 'A promo code for flights needs a start date and a later end date.'
    svc.create.mockRejectedValue(Object.assign(new Error('Request failed with status code 400'), { response: { status: 400, data: { message } } }))
    open()
    fillBasics()
    submit()
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('sends an emptied date as null when editing', async () => {
    open(saved({ applicableServices: ['ESIM'], startsAt: '2027-01-10T00:00:00.000Z', expiresAt: '2027-01-20T12:00:00.000Z' }))
    setValue('Starts on', '')
    setValue('Expires on', '')
    submit()
    await waitFor(() => expect(svc.update).toHaveBeenCalledWith('p1', expect.objectContaining({ startsAt: null, expiresAt: null })))
  })
})

describe('offer dates are whole local days', () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ['Asia/Kolkata', '2027-01-09T18:30:00.000Z', '2027-01-20T18:29:59.000Z'],
    ['America/Los_Angeles', '2027-01-10T08:00:00.000Z', '2027-01-21T07:59:59.000Z'],
  ])('survive create → edit → save in %s', async (tz, startsAt, expiresAt) => {
    vi.stubEnv('TZ', tz)
    const { unmount, user } = open()
    fillBasics()
    await user.click(service('Flights'))
    setValue('Starts on', '2027-01-10')
    setValue('Expires on', '2027-01-20')
    submit()
    const sent = await created()
    expect(sent).toMatchObject({ startsAt, expiresAt })
    unmount()

    open(saved({ startsAt: sent.startsAt, expiresAt: sent.expiresAt }))
    expect(screen.getByLabelText('Starts on')).toHaveValue('2027-01-10')
    expect(screen.getByLabelText('Expires on')).toHaveValue('2027-01-20')
    submit()
    await waitFor(() => expect(svc.update).toHaveBeenCalledWith('p1', expect.objectContaining({ startsAt, expiresAt })))
  })
})
