import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const get = vi.fn()
const post = vi.fn()
const patch = vi.fn()
vi.mock('@/lib/axios', () => ({
  default: {
    get: (...a: unknown[]) => get(...a),
    post: (...a: unknown[]) => post(...a),
    patch: (...a: unknown[]) => patch(...a),
  },
}))
vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

import ToastProvider from '@/app/providers/ToastProvider'
import ServicesPage from './pages/ServicesPage'

const ESIM = { id: 4, code: 'ESIM', name: 'eSIM', description: null, vendor: 'Velox', is_enabled: true, created_at: '' }

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ServicesPage />
      </ToastProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: { data: [ESIM] } })
  post.mockReset().mockResolvedValue({ data: { data: ESIM } })
  patch.mockReset().mockResolvedValue({ data: { data: ESIM } })
})

async function openAddForm() {
  renderPage()
  await screen.findByText('eSIM')
  await userEvent.click(screen.getByRole('button', { name: 'Add service' }))
  return within(screen.getByRole('dialog'))
}

describe('ServicesPage', () => {
  it('lists services including the ones that are off', async () => {
    renderPage()
    await screen.findByText('eSIM')
    expect(get).toHaveBeenCalledWith('/services', { params: { includeDisabled: true } })
  })

  it('adds a service with a code made from its name', async () => {
    const form = await openAddForm()
    expect(form.getByRole('button', { name: 'Add service' })).toBeDisabled()
    await userEvent.type(form.getByLabelText('Name'), 'Car hire')
    expect(form.getByLabelText('Code')).toHaveValue('CAR_HIRE')
    await userEvent.click(form.getByRole('button', { name: 'Add service' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(post).toHaveBeenCalledWith('/services', { code: 'CAR_HIRE', name: 'Car hire', description: null, vendor: null })
  })

  it('keeps the form open and shows the reason when saving fails', async () => {
    post.mockRejectedValue({ response: { data: { message: 'A service with the code CAR already exists' } } })
    const form = await openAddForm()
    await userEvent.type(form.getByLabelText('Name'), 'Car')
    await userEvent.click(form.getByRole('button', { name: 'Add service' }))
    expect(await form.findByRole('alert')).toHaveTextContent('already exists')
  })

  it('switches a service off, and edits without touching the code', async () => {
    renderPage()
    await screen.findByText('eSIM')
    await userEvent.click(screen.getByRole('switch'))
    expect(patch).toHaveBeenCalledWith('/services/4', { is_enabled: false })

    await userEvent.click(screen.getByRole('button', { name: 'Edit eSIM' }))
    const form = within(screen.getByRole('dialog'))
    expect(form.getByLabelText('Code')).toBeDisabled()
    await userEvent.type(form.getByLabelText('Name'), ' plans')
    await userEvent.click(form.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(patch).toHaveBeenLastCalledWith('/services/4', { name: 'eSIM plans', description: null, vendor: 'Velox' }))
  })
})
