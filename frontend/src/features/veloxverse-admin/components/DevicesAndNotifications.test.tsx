import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { ReactNode } from 'react'
import ToastProvider from '@/app/providers/ToastProvider'
import type { EsimDeviceGuide } from '../types'

vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: ReactNode }) => children }))
const devices = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }))
const notify = vi.hoisted(() => ({ audience: vi.fn(), sends: vi.fn(), send: vi.fn() }))
const users = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('../vvAdminService', async (orig) => ({ ...(await orig<object>()), vvEsimDeviceService: devices, vvNotificationService: notify, vvUsersService: users }))

const { default: DevicesPage } = await import('../pages/VVEsimDevicesPage')
const { default: NotificationsPage } = await import('../pages/VVNotificationsPage')
const { brandSlug, guideInput, draftFromGuide } = await import('../esimDevices')

const apple: EsimDeviceGuide = { id: 'g1', brand: 'Apple', slug: 'apple', sortOrder: 1, hasSteps: true, steps: ['Open Settings'], supportedModels: ['iPhone 11 & later'], isActive: true, updatedAt: '2026-12-30T00:00:00Z' }
const pixel: EsimDeviceGuide = { ...apple, id: 'g2', brand: 'Google Pixel', slug: 'google-pixel', sortOrder: 3, hasSteps: false, steps: [], supportedModels: ['Pixel 4 & later'], isActive: false }
const httpError = (status: number, message: string) => Object.assign(new Error('x'), { response: { status, data: { message } } })

function show(page: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider><MemoryRouter>{page}</MemoryRouter></ToastProvider>
    </QueryClientProvider>
  )
  return userEvent.setup()
}

beforeEach(() => {
  vi.resetAllMocks()
  devices.list.mockResolvedValue([apple, pixel])
  notify.audience.mockResolvedValue({ customers: 1200 })
  notify.sends.mockResolvedValue({ sends: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } })
  users.list.mockResolvedValue({ users: [{ id: 'u1', email: 'asha@example.com', fullName: 'Asha Rao', role: 'USER' }] })
})

describe('eSIM devices', () => {
  it('lists brands, marks hidden ones and searches by device', async () => {
    const user = show(<DevicesPage />)
    expect(await screen.findByText('Apple')).toBeInTheDocument()
    expect(screen.getByText('Hidden')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Search brands and devices'), 'pixel 4')
    expect(screen.queryByText('Apple')).not.toBeInTheDocument()
    expect(screen.getByText('Google Pixel')).toBeInTheDocument()
  })

  it('adds a brand with one device per line, next in the order', async () => {
    devices.create.mockResolvedValue({ ...apple, brand: 'Nothing Phone' })
    const user = show(<DevicesPage />)
    await screen.findByText('Apple')
    await user.click(screen.getByRole('button', { name: /Add brand/ }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add brand' }))
    expect(within(dialog).getByText('Enter the brand name.')).toBeInTheDocument()
    expect(devices.create).not.toHaveBeenCalled()
    await user.type(within(dialog).getByLabelText('Brand'), 'Nothing Phone')
    await user.type(within(dialog).getByLabelText('Supported devices'), 'Phone 2{Enter} {Enter}Phone 2{Enter}Phone 3')
    await user.click(within(dialog).getByRole('button', { name: 'Add brand' }))
    await waitFor(() => expect(devices.create).toHaveBeenCalledWith({ brand: 'Nothing Phone', slug: 'nothing-phone', sortOrder: 4, hasSteps: false, steps: [], supportedModels: ['Phone 2', 'Phone 3'], isActive: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('refuses a brand already listed, and shows VeloxVerse’s own answer', async () => {
    devices.update.mockRejectedValue(httpError(409, 'This brand is already in the list.'))
    const user = show(<DevicesPage />)
    await user.click(await screen.findByRole('button', { name: 'Edit Apple' }))
    const brand = screen.getByLabelText('Brand')
    await user.clear(brand)
    await user.type(brand, 'google pixel')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(devices.update).not.toHaveBeenCalled()
    await user.type(brand, 's')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already in the list')
  })

  it('deletes only after a confirmation', async () => {
    devices.remove.mockResolvedValue(undefined)
    const user = show(<DevicesPage />)
    await user.click(await screen.findByRole('button', { name: 'Delete Apple' }))
    expect(devices.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(devices.remove).toHaveBeenCalledWith('g1'))
  })

  it('renaming a brand keeps its slug', () => {
    expect(brandSlug(' Café & Co. ')).toBe('cafe-co')
    expect(guideInput({ ...draftFromGuide(apple, [apple]), brand: 'Apple Inc' }, apple).slug).toBe('apple')
  })
})

describe('Notifications', () => {
  const write = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText('Title'), 'Hello')
    await user.type(screen.getByLabelText('Message'), 'Lounge news')
  }

  it('sends to one chosen customer after a review', async () => {
    notify.send.mockResolvedValue({ recipients: 1, alreadySent: false })
    const user = show(<NotificationsPage />)
    await user.click(screen.getByRole('button', { name: 'Review before sending' }))
    expect(screen.getByText('Choose a customer.')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Customer'), 'asha')
    await user.click(await screen.findByRole('button', { name: /Asha Rao/ }))
    expect(users.list).toHaveBeenCalledWith(1, { search: 'asha', status: 'active', roles: ['USER', 'GUEST'] })
    await write(user)
    await user.click(screen.getByRole('button', { name: 'Review before sending' }))
    expect(notify.send).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Asha Rao (asha@example.com)')
    await user.click(within(dialog).getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(notify.send.mock.calls[0][0]).toMatchObject({ userId: 'u1', title: 'Hello', message: 'Lounge news', type: 'INFO' }))
    expect(await screen.findByText('Sent to 1 customer.')).toBeInTheDocument()
  })

  it('everyone needs the checkbox; trying again after a lost reply reuses the same id', async () => {
    notify.send.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValue({ recipients: 1200, alreadySent: true })
    const user = show(<NotificationsPage />)
    await screen.findByText('1,200 customers')
    await user.click(screen.getByRole('radio', { name: /All active customers/ }))
    await write(user)
    await user.click(screen.getByRole('button', { name: 'Review before sending' }))
    const send = screen.getByRole('button', { name: 'Send to 1,200 customers' })
    expect(send).toBeDisabled()
    await user.click(screen.getByRole('checkbox'))
    await user.click(send)
    expect(await screen.findByRole('alert')).toHaveTextContent('will not be sent twice')
    await user.click(send)
    expect(await screen.findByText('Already sent')).toBeInTheDocument()
    const [first, second] = notify.send.mock.calls.map((c) => c[0])
    expect(first.userId).toBeNull()
    expect(second.requestId).toBe(first.requestId)
  })

  it('can’t send to everyone when they can’t be counted', async () => {
    notify.audience.mockRejectedValue(httpError(500, 'down'))
    const user = show(<NotificationsPage />)
    await user.click(screen.getByRole('radio', { name: /All active customers/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('down')
    expect(screen.getByRole('button', { name: 'Review before sending' })).toBeDisabled()
  })

  it('shows what was sent and by whom', async () => {
    notify.sends.mockResolvedValue({ sends: [{ id: 's1', audience: 'ALL', customer: null, title: 'Sale', message: 'Now on', type: 'SUCCESS', recipients: 1200, sentByEmail: 'ops@example.com', createdAt: '2026-12-30T00:00:00Z' }], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } })
    show(<NotificationsPage />)
    expect(await screen.findByText('Sale')).toBeInTheDocument()
    expect(screen.getByText('All customers · 1,200')).toBeInTheDocument()
    expect(screen.getByText(/by ops@example.com/)).toBeInTheDocument()
  })
})
