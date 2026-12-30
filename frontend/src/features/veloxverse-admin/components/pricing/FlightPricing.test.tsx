import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import ToastProvider from '@/app/providers/ToastProvider'
import type { FlightMarginPreview, PricingRule } from '../../types'

const svc = vi.hoisted(() => ({
  list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), publish: vi.fn(), archive: vi.fn(),
  duplicate: vi.fn(), remove: vi.fn(), globalAudit: vi.fn(), flightPreview: vi.fn(),
}))
// jsdom has no layout, so focus-trap can't find tabbable nodes.
vi.mock('focus-trap-react', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('../../vvAdminService', () => ({ vvPricingService: svc }))

const { default: PricingPage } = await import('../../pages/VVPricingPage')

const rule = (id: string, config: Record<string, unknown>, over: Partial<PricingRule> = {}): PricingRule => ({
  id, serviceType: 'FLIGHT', ruleType: 'FLIGHT_MARGIN', config, currency: 'AUD', isActive: true, priority: 0, status: 'DRAFT',
  createdAt: '2026-12-28T00:00:00.000Z', updatedAt: '2026-12-28T00:00:00.000Z', ...over,
})
const seed = 'client-2026-12-28'
const DOMESTIC = { tier: 'SAVER', trip: 'DOMESTIC', type: 'FIXED', amountCents: 1500, countInfants: false, perDirection: false, seed }
const DRAFTS = [
  rule('d1', { tier: 'VV_SPECIAL', trip: 'INTERNATIONAL', type: 'PERCENT', percent: 4, seed }),
  rule('d2', { ...DOMESTIC, tier: 'VV_SPECIAL', amountCents: 1200 }),
  rule('d3', { tier: 'SAVER', trip: 'INTERNATIONAL', type: 'PERCENT', percent: 5, seed }),
  rule('d4', DOMESTIC),
  rule('d5', { tier: 'FLEXI', trip: 'INTERNATIONAL', type: 'PERCENT', percent: 7, seed }),
  rule('d6', { ...DOMESTIC, tier: 'FLEXI', amountCents: 2000 }),
]
const badRequest = (message: string) => Object.assign(new Error('Request failed with status code 400'), { response: { status: 400, data: { message } } })

let router: ReturnType<typeof createMemoryRouter>
function open(rules: PricingRule[] = [], search = '', failure?: Error) {
  if (failure) svc.list.mockRejectedValue(failure)
  else svc.list.mockResolvedValue(rules)
  router = createMemoryRouter([{ path: '/', element: <PricingPage /> }], { initialEntries: [`/${search}`] })
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}
async function openCreate(service?: string) {
  const user = open()
  await user.click(screen.getByRole('button', { name: /create rule/i }))
  if (service) await user.selectOptions(screen.getByLabelText('Service Type'), service)
  return user
}
const optionsOf = (label: string) => within(screen.getByLabelText(label)).getAllByRole('option').map((o) => o.textContent)
const save = /save as draft/i

beforeEach(() => {
  vi.resetAllMocks()
  svc.globalAudit.mockResolvedValue([])
  svc.create.mockResolvedValue({})
  svc.update.mockResolvedValue({})
})

describe('flight rule cards', () => {
  it('reads the six drafts correctly', async () => {
    open(DRAFTS)
    for (const text of [
      'VV Special · International · 4% of the airline fare', 'VV Special · Domestic · AUD 12.00 per passenger',
      'Saver · International · 5% of the airline fare', 'Saver · Domestic · AUD 15.00 per passenger',
      'Flexi · International · 7% of the airline fare', 'Flexi · Domestic · AUD 20.00 per passenger',
    ]) expect(await screen.findByText(text)).toBeInTheDocument()
  })

  it('shows conditions, and Preview only on margin rules that are not archived', async () => {
    open([
      rule('a', { ...DOMESTIC, airlines: ['QF', 'JQ'], origin: 'SYD', destination: 'MEL' }, { status: 'PUBLISHED' }),
      rule('b', DOMESTIC, { status: 'ARCHIVED' }),
      rule('c', { option: 'C' }, { ruleType: 'FLIGHT_REFUND_POLICY' }),
    ])
    expect(await screen.findByText('Saver · Domestic · AUD 15.00 per passenger · Airlines: QF, JQ · SYD ⇄ MEL')).toBeInTheDocument()
    expect(screen.getByText('Option C · Margin and Flexi add-on both kept')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Preview' })).toHaveLength(1)
  })
})

describe('flight rule form', () => {
  it('offers only the flight rule types for flights, and never for other services', async () => {
    const user = await openCreate('FLIGHT')
    expect(optionsOf('Rule Type')).toEqual(['Flight margin', 'Flexi add-on', 'Flight fare cards', 'Flight refund option'])
    expect(screen.queryByLabelText('Currency')).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Service Type'), 'LOUNGE')
    expect(optionsOf('Rule Type')).toEqual(['PROFIT MARGIN', 'SURGE PRICING', 'REFUND PROTECTION'])
    expect(screen.getByLabelText('Currency')).toHaveValue('USD')
  })

  it('saves AUD 15.00 as 1500 and refuses 12.345', async () => {
    const user = await openCreate('FLIGHT')
    await user.click(screen.getByLabelText('Fixed AUD per passenger'))
    const amount = screen.getByLabelText('Amount per passenger (AUD)')
    await user.type(amount, '12.345')
    await user.click(screen.getByRole('button', { name: save }))
    expect(await screen.findByText(/dollars and whole cents/)).toBeInTheDocument()
    await waitFor(() => expect(amount).toHaveFocus())
    expect(svc.create).not.toHaveBeenCalled()

    await user.clear(amount)
    await user.type(amount, '15.00')
    await user.click(screen.getByRole('switch', { name: 'Charge infants' }))
    await user.type(screen.getByLabelText('Airlines'), 'qf, airasiaarms')
    await user.click(screen.getByLabelText('Business'))
    await user.type(screen.getByLabelText('Departure countries'), 'au')
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0]).toMatchObject({
      serviceType: 'FLIGHT', ruleType: 'FLIGHT_MARGIN', currency: 'AUD',
      config: {
        tier: 'SAVER', trip: 'ANY', type: 'FIXED', amountCents: 1500, countInfants: true, perDirection: false,
        airlines: ['QF', 'airasiaarms'], cabins: ['BUSINESS'], countries: ['AU'],
      },
    })
  })

  it('sends the whole config back when one field is edited', async () => {
    const config = { ...DOMESTIC, perDirection: true, airlines: ['QF'], cabins: ['ECONOMY'], origin: 'SYD', destination: 'MEL', countries: ['AU'] }
    const user = open([rule('d4', config)])
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const amount = screen.getByLabelText('Amount per passenger (AUD)')
    expect(amount).toHaveValue('15.00')
    await user.clear(amount)
    await user.type(amount, '18')
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1))
    expect(svc.update.mock.calls[0][0]).toBe('d4')
    expect(svc.update.mock.calls[0][1].config).toEqual({ ...config, amountCents: 1800 })
  })

  it('saves the refund option, B unless changed', async () => {
    const user = await openCreate('FLIGHT')
    await user.selectOptions(screen.getByLabelText('Rule Type'), 'FLIGHT_REFUND_POLICY')
    expect(screen.getByRole('radio', { name: /^B/ })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: /^A/ }))
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0]).toMatchObject({ ruleType: 'FLIGHT_REFUND_POLICY', config: { option: 'A' } })
  })

  it("shows the server's message as it is", async () => {
    svc.create.mockRejectedValue(badRequest('effectiveTo must be after effectiveFrom.'))
    const user = await openCreate('FLIGHT')
    await user.type(screen.getByLabelText('Margin %'), '5')
    await user.click(screen.getByRole('button', { name: save }))
    expect(await screen.findByText('effectiveTo must be after effectiveFrom.')).toBeInTheDocument()
  })
})

describe('other services', () => {
  it('creates a lounge rule with the same body as before', async () => {
    const user = await openCreate()
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0]).toEqual({
      serviceType: 'LOUNGE', ruleType: 'PROFIT_MARGIN', config: { percent: 0 }, currency: 'USD', priority: 0, isActive: true,
      effectiveFrom: null, effectiveTo: null, changeReason: undefined,
    })
  })

  it('edits a lounge rule with the same body as before', async () => {
    const user = open([rule('l1', { feeCents: 800, feeLabel: 'Flex', standardLabel: 'Std' }, { serviceType: 'LOUNGE', ruleType: 'REFUND_PROTECTION', currency: 'GBP' })])
    expect(await screen.findByText('Refund fee: £8.00')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1))
    expect(svc.update.mock.calls[0][1]).toEqual({
      config: { feeCents: 800, feeLabel: 'Flex', standardLabel: 'Std' }, currency: 'GBP', priority: 0, isActive: true,
      effectiveFrom: null, effectiveTo: null, changeReason: undefined,
    })
  })
})

describe('preview', () => {
  const result = (over: Partial<FlightMarginPreview> = {}): FlightMarginPreview => ({
    trip: 'DOMESTIC', tier: 'SAVER', currency: 'AUD', fareCents: 20_000, marginCents: 4_500, totalCents: 24_500, ruleId: 'd4',
    rule: { id: 'd4', tier: 'SAVER', trip: 'DOMESTIC', type: 'FIXED', amountCents: 1500 }, previewedRuleApplies: true, refundOption: 'B', ...over,
  })
  async function preview(to: string) {
    const user = open([rule('d4', DOMESTIC)])
    await user.click(await screen.findByRole('button', { name: 'Preview' }))
    await user.type(screen.getByLabelText('From'), 'syd')
    await user.type(screen.getByLabelText('To'), to)
    await user.type(screen.getByLabelText('Airline fare (AUD)'), '200')
    return user
  }
  const show = () => screen.getByRole('button', { name: 'Show price' })

  it('sends the rule and its tier, and shows the server amounts until the flight changes', async () => {
    svc.flightPreview.mockResolvedValue(result())
    const user = await preview('mel')
    for (const [label, n] of [['Adults', '2'], ['Children', '1'], ['Infants', '1']]) {
      await user.clear(screen.getByLabelText(label))
      await user.type(screen.getByLabelText(label), n)
    }
    await user.click(show())
    expect(await screen.findByText('+ AUD 45.00')).toBeInTheDocument()
    expect(screen.getByText('= AUD 245.00')).toBeInTheDocument()
    expect(svc.flightPreview).toHaveBeenCalledWith({
      origin: 'SYD', destination: 'MEL', cabinClass: 'ECONOMY', tier: 'SAVER', fareCents: 20_000, adults: 2, children: 1, infants: 1, roundTrip: false, ruleId: 'd4',
    })
    await user.type(screen.getByLabelText('Airline (optional)'), 'QF')
    expect(screen.queryByText('= AUD 245.00')).not.toBeInTheDocument()
  })

  it('says when the rule does not apply and which one did', async () => {
    svc.flightPreview.mockResolvedValue(result({
      trip: 'INTERNATIONAL', marginCents: 1_000, totalCents: 21_000, ruleId: 'd3', previewedRuleApplies: false,
      rule: { id: 'd3', tier: 'SAVER', trip: 'INTERNATIONAL', type: 'PERCENT', percent: 5 },
    }))
    const user = await preview('sin')
    await user.click(show())
    expect(await screen.findByText('This rule does not apply to this flight')).toBeInTheDocument()
    expect(screen.getByText('The rule that applies: Saver · International · 5% of the airline fare')).toBeInTheDocument()
  })

  it("shows the server's message when refused", async () => {
    svc.flightPreview.mockRejectedValue(badRequest('Choose a flight margin rule to preview.'))
    const user = await preview('mel')
    await user.click(show())
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a flight margin rule to preview.')
  })
})

describe('fare cards', () => {
  const CARDS = {
    seed: 'cards-2026-12-28',
    mode: 'VELOX',
    cards: [
      { tier: 'VV_SPECIAL', name: 'VV Special', badge: 'VV Special', description: 'Our best price for this flight', bullets: [], enabled: true, strikeThrough: true },
      { tier: 'SAVER', name: 'Saver', description: "The airline's standard fare", bullets: [], enabled: true },
      { tier: 'FLEXI', name: 'Flexi', badge: 'Flexi', description: 'Easier changes and extras', bullets: [], enabled: false },
    ],
  }
  const cardsRule = (config: Record<string, unknown> = CARDS, over: Partial<PricingRule> = {}) => rule('c1', config, { ruleType: 'FLIGHT_CARDS', ...over })
  const panels = () => screen.getAllByRole('group', { name: /^Card \d/ })
  const saveChanges = { name: /save changes/i }
  async function edit(r = cardsRule()) {
    const user = open([r])
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    return user
  }
  const sent = async () => {
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1))
    return svc.update.mock.calls[0][1].config
  }

  it('describes both kinds of rule', async () => {
    open([cardsRule(), cardsRule({ mode: 'AIRLINE', airlines: ['IX', '6E'] }, { id: 'c2' })])
    expect(await screen.findByText('All airlines · our cards: VV Special, Saver')).toBeInTheDocument()
    expect(screen.getByText("IX, 6E · the airline's own fares")).toBeInTheDocument()
  })

  it('opens the seeded draft with three cards, Flexi off, and saves it unchanged', async () => {
    const user = await edit()
    expect(panels()).toHaveLength(3)
    const flexi = screen.getByRole('switch', { name: 'Show the Flexi card' })
    expect(flexi).not.toBeChecked()
    expect(flexi).toBeEnabled()
    expect(screen.getByText(/Shown only on flights where a published Flexi rule applies/)).toBeInTheDocument()
    expect(within(panels()[2]).getByLabelText('Name')).toBeEnabled()
    await user.click(screen.getByRole('button', saveChanges))
    expect(await sent()).toEqual(CARDS)
  })

  it('renames and reorders with the keyboard, keeping the focus', async () => {
    const user = await edit()
    const name = within(panels()[1]).getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Everyday')
    await user.type(within(panels()[1]).getByLabelText('Bullets (optional)'), 'Seat included{Enter}{Enter}  Cabin   bag ')
    screen.getByRole('button', { name: 'Move Saver up' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Move Saver up' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move Saver down' })).toHaveFocus()
    expect(screen.getByText('Saver is now card 1 of 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', saveChanges))
    const { cards } = await sent()
    expect(cards.map((c: { name: string }) => c.name)).toEqual(['Everyday', 'VV Special', 'Flexi'])
    expect(cards[0].bullets).toEqual(['Seat included', 'Cabin bag'])
  })

  it("creates a named airline's own fares without cards, and needs an airline", async () => {
    const user = await openCreate('FLIGHT')
    await user.selectOptions(screen.getByLabelText('Rule Type'), 'FLIGHT_CARDS')
    await user.click(await screen.findByLabelText('Only these airlines'))
    await user.click(screen.getByLabelText("The airline's own fares"))
    await user.click(screen.getByRole('button', { name: save }))
    expect(await screen.findByText(/Name at least one airline/)).toBeInTheDocument()
    expect(svc.create).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Airlines'), 'ix')
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0]).toMatchObject({ serviceType: 'FLIGHT', ruleType: 'FLIGHT_CARDS', currency: 'AUD' })
    expect(svc.create.mock.calls[0][0].config).toEqual({ mode: 'AIRLINE', airlines: ['IX'] })
  })

  it('starts from the all-airlines cards, or uses them without copying', async () => {
    const general = { ...CARDS, cards: [{ ...CARDS.cards[1], name: 'Basic' }, CARDS.cards[0], CARDS.cards[2]] }
    const user = open([cardsRule(general, { status: 'PUBLISHED' })])
    await screen.findByText('All airlines · our cards: Basic, VV Special')
    await user.click(screen.getByRole('button', { name: /create rule/i }))
    await user.selectOptions(screen.getByLabelText('Service Type'), 'FLIGHT')
    await user.selectOptions(screen.getByLabelText('Rule Type'), 'FLIGHT_CARDS')
    expect(within(panels()[0]).getByLabelText('Name')).toHaveValue('Basic')
    await user.click(screen.getByLabelText('Only these airlines'))
    await user.type(screen.getByLabelText('Airlines'), 'EK')
    expect(screen.getByLabelText('Use the cards from the all-airlines rule')).toBeChecked()
    expect(screen.queryByRole('group', { name: /^Card \d/ })).not.toBeInTheDocument()
    await user.click(screen.getByLabelText('Different cards for these airlines'))
    expect(panels()).toHaveLength(3)
    await user.click(screen.getByLabelText('Use the cards from the all-airlines rule'))
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0].config).toEqual({ mode: 'VELOX', airlines: ['EK'] })
  })

  it("keeps the all-airlines cards when it switches to the airline's own fares", async () => {
    const user = await edit()
    await user.click(screen.getByLabelText("The airline's own fares"))
    await user.click(screen.getByRole('button', saveChanges))
    expect(await sent()).toEqual({ ...CARDS, mode: 'AIRLINE' })
  })

  it("shows the server's message when only Flexi is on", async () => {
    svc.update.mockRejectedValue(badRequest('Switch on at least one card besides Flexi.'))
    const user = await edit()
    await user.click(screen.getByRole('switch', { name: 'Show the VV Special card' }))
    await user.click(screen.getByRole('switch', { name: 'Show the Saver card' }))
    await user.click(screen.getByRole('switch', { name: 'Show the Flexi card' }))
    await user.click(screen.getByRole('button', saveChanges))
    expect(await screen.findByText('Switch on at least one card besides Flexi.')).toBeInTheDocument()
    expect(svc.update.mock.calls[0][1].config.cards.map((c: { enabled: boolean }) => c.enabled)).toEqual([false, false, true])
  })

  it('confirms every publish; the extra line is only for all airlines', async () => {
    svc.publish.mockResolvedValue({})
    const user = open([cardsRule(), cardsRule({ mode: 'AIRLINE', airlines: ['IX'] }, { id: 'c2' })])
    const [all, named] = await screen.findAllByRole('button', { name: 'Publish' })
    await user.click(all)
    expect(screen.getByText('Customers will see these cards on new searches.')).toBeInTheDocument()
    expect(svc.publish).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Publish rule' }))
    await waitFor(() => expect(svc.publish).toHaveBeenCalledWith('c1'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await user.click(named)
    expect(screen.getByRole('dialog')).not.toHaveTextContent('on new searches')
    expect(svc.publish).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Publish rule' }))
    await waitFor(() => expect(svc.publish).toHaveBeenCalledWith('c2'))
  })

  describe('preview', () => {
    const card = (i: number, marginCents: number, over = {}) => ({ ...CARDS.cards[i], marginCents, totalCents: 20_000 + marginCents, ...over }) as NonNullable<FlightMarginPreview['cards']>[number]
    const answer = (over: Partial<FlightMarginPreview>): FlightMarginPreview => ({
      trip: 'DOMESTIC', tier: 'SAVER', currency: 'AUD', fareCents: 20_000, marginCents: 1_500, totalCents: 21_500, ruleId: 'm', rule: null,
      previewedRuleApplies: false, refundOption: 'B', cardMode: 'VELOX', cards: [], ...over,
    })
    async function preview(over: Partial<FlightMarginPreview>, r = cardsRule()) {
      svc.flightPreview.mockResolvedValue(answer(over))
      const user = open([r])
      await user.click(await screen.findByRole('button', { name: 'Preview' }))
      await user.type(screen.getByLabelText('From'), 'SYD')
      await user.type(screen.getByLabelText('To'), 'MEL')
      await user.type(screen.getByLabelText('Airline fare (AUD)'), '200')
      return user
    }
    const show = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Show price' }))

    it('shows the cards as customers see them, as plain text', async () => {
      const user = await preview({ cards: [card(0, 1_200, { bullets: ['<b>Seat</b>'] }), card(1, 1_500)] })
      await show(user)
      expect(await screen.findByText('AUD 212.00')).toBeInTheDocument()
      const saver = screen.getAllByText('AUD 215.00')
      expect(saver.map((e) => e.tagName).sort()).toEqual(['S', 'SPAN'])
      expect(screen.getByText('<b>Seat</b>')).toBeInTheDocument()
      expect(screen.queryByText('This rule does not apply to this flight')).not.toBeInTheDocument()
      expect(svc.flightPreview.mock.calls[0][0]).toMatchObject({ ruleId: 'c1', fareCents: 20_000 })
      expect(svc.flightPreview.mock.calls[0][0]).not.toHaveProperty('tier')
    })

    it('shows the add-on inside the Flexi card, or why there is no Flexi card', async () => {
      const on = cardsRule({ ...CARDS, cards: CARDS.cards.map((c) => ({ ...c, enabled: true })) })
      const deal = { ruleId: 'f', addOnCents: 3_000, free: ['seat' as const], cancelPercent: 0, capCents: 6_000 }
      const user = await preview({ flexi: deal, cards: [card(1, 1_500), card(2, 2_000, { addOnCents: 3_000, totalCents: 25_000 })] }, on)
      await show(user)
      expect(await screen.findByText(/Includes the Flexi add-on of/)).toHaveTextContent('Includes the Flexi add-on of AUD 30.00: free seat · cap AUD 60.00')
      svc.flightPreview.mockResolvedValue(answer({ flexi: null, cards: [card(1, 1_500)] }))
      await show(user)
      expect(await screen.findByText(/Flexi is not sold on this flight, so its card is not shown/)).toBeInTheDocument()
    })

    it('says when no margin is published, and strikes nothing', async () => {
      const user = await preview({ cards: [card(0, 0), card(1, 0)] })
      await show(user)
      expect(await screen.findByText('No published margin applies to these cards')).toBeInTheDocument()
      expect(screen.getAllByText('AUD 200.00').every((e) => e.tagName !== 'S')).toBe(true)
    })

    it("explains the airline's own fares, and an airline the rule does not name", async () => {
      const user = await preview({ cardMode: 'AIRLINE' }, cardsRule({ mode: 'AIRLINE', airlines: ['IX'] }))
      expect(screen.getByLabelText('Airline (optional)')).toHaveValue('IX')
      await show(user)
      expect(await screen.findByText("Customers see the airline's own fares at the Saver margin")).toBeInTheDocument()
      expect(screen.queryByText(/not for this airline/)).not.toBeInTheDocument()
      await user.clear(screen.getByLabelText('Airline (optional)'))
      await user.type(screen.getByLabelText('Airline (optional)'), 'QF')
      await show(user)
      expect(await screen.findByText(/This rule is not for this airline/)).toBeInTheDocument()
    })
  })
})

describe('flexi add-on', () => {
  const SOLD = { available: true, addOnCents: 1000, per: 'PASSENGER', free: ['seat'], cancelPercent: 50, changePercent: 0, capCents: 2000, trip: 'ANY' }
  const flexiRule = (config: Record<string, unknown> = SOLD) => rule('f1', config, { ruleType: 'FLIGHT_FLEXI' })
  async function create() {
    const user = await openCreate('FLIGHT')
    await user.selectOptions(screen.getByLabelText('Rule Type'), 'FLIGHT_FLEXI')
    return user
  }

  it('starts empty, needs a price and a cap, and warns when the cap is higher', async () => {
    const user = await create()
    const [price, cap] = [screen.getByLabelText('Add-on price (AUD)'), screen.getByLabelText('Most Velox pays per booking (AUD)')]
    expect(price).toHaveValue('')
    expect(cap).toHaveValue('')
    await user.click(screen.getByRole('button', { name: save }))
    expect(await screen.findAllByText('Enter an amount in AUD.')).toHaveLength(2)
    expect(svc.create).not.toHaveBeenCalled()
    // The form moves to the first invalid field on the next frame; typing before that would lose a key.
    await waitFor(() => expect(price).toHaveFocus())
    await user.type(price, '10')
    await user.type(cap, '20')
    expect(screen.getByText('Velox can pay out more than the add-on on a booking.')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Free seat'))
    await user.type(screen.getByLabelText(/% of the airline's cancellation fee/), '50')
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0]).toMatchObject({ serviceType: 'FLIGHT', ruleType: 'FLIGHT_FLEXI', currency: 'AUD' })
    expect(svc.create.mock.calls[0][0].config).toEqual(SOLD)
  })

  it('saves a rule with only a date change share, and refuses a share of 101', async () => {
    const user = await create()
    await user.type(screen.getByLabelText('Add-on price (AUD)'), '10')
    await user.type(screen.getByLabelText('Most Velox pays per booking (AUD)'), '20')
    const share = screen.getByLabelText(/% of the airline's date change fee/)
    expect(share).toHaveValue('')
    await user.type(share, '101')
    await user.click(screen.getByRole('button', { name: save }))
    expect(await screen.findByText('Enter a percentage from 0 to 100.')).toBeInTheDocument()
    expect(svc.create).not.toHaveBeenCalled()
    await waitFor(() => expect(share).toHaveFocus())
    await user.clear(share)
    await user.type(share, '25')
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0].config).toEqual({ ...SOLD, free: [], cancelPercent: 0, changePercent: 25 })
    expect(screen.queryByText(/Free date changes are not available/)).not.toBeInTheDocument()
  })

  it('saves "do not sell" for an airline without amounts', async () => {
    const user = await create()
    await user.click(screen.getByLabelText('Do not sell Flexi here'))
    expect(screen.queryByLabelText('Add-on price (AUD)')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Airlines'), 'QF')
    await user.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1))
    expect(svc.create.mock.calls[0][0].config).toEqual({ available: false, trip: 'ANY', airlines: ['QF'] })
  })

  it('edits one field and sends the rest back', async () => {
    const config = { ...SOLD, changePercent: 25, airlines: ['QF'], cabins: ['BUSINESS'], countries: ['AU'] }
    const user = open([flexiRule(config)])
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.click(screen.getByLabelText('Per booking'))
    await user.click(screen.getByRole('button', { name: /save changes/i }))
    await waitFor(() => expect(svc.update).toHaveBeenCalledTimes(1))
    expect(svc.update.mock.calls[0][1].config).toEqual({ ...config, per: 'BOOKING' })
  })

  it('previews the add-on and benefits, or that Flexi is not sold', async () => {
    const base: FlightMarginPreview = {
      trip: 'DOMESTIC', tier: 'FLEXI', currency: 'AUD', fareCents: 20_000, marginCents: 6_000, addOnCents: 3_000, totalCents: 29_000, ruleId: 'm', rule: null,
      previewedRuleApplies: true, refundOption: 'B', flexi: { ruleId: 'f1', addOnCents: 3_000, free: ['seat'], cancelPercent: 50, capCents: 2_000 },
    }
    svc.flightPreview.mockResolvedValue(base)
    const user = open([flexiRule()])
    await user.click(await screen.findByRole('button', { name: 'Preview' }))
    await user.type(screen.getByLabelText('From'), 'SYD')
    await user.type(screen.getByLabelText('To'), 'MEL')
    await user.type(screen.getByLabelText('Airline fare (AUD)'), '200')
    await user.click(screen.getByRole('button', { name: 'Show price' }))
    expect(await screen.findByText('+ AUD 30.00')).toBeInTheDocument()
    expect(screen.getByText('= AUD 290.00')).toBeInTheDocument()
    expect(screen.getByText('Velox pays: free seat · 50% of cancellation fee · cap AUD 20.00 per booking')).toBeInTheDocument()
    expect(svc.flightPreview.mock.calls[0][0]).toMatchObject({ tier: 'FLEXI', ruleId: 'f1' })
    svc.flightPreview.mockResolvedValue({ ...base, flexi: { ...base.flexi!, changePercent: 25 } })
    await user.click(screen.getByRole('button', { name: 'Show price' }))
    expect(await screen.findByText(/50% of cancellation fee · 25% of date change fee · cap AUD 20.00/)).toBeInTheDocument()
    svc.flightPreview.mockResolvedValue({ ...base, flexi: null })
    await user.click(screen.getByRole('button', { name: 'Show price' }))
    expect(await screen.findByText('Flexi is not sold on this flight')).toBeInTheDocument()
    expect(screen.queryByText('= AUD 290.00')).not.toBeInTheDocument()
  })
})

describe('publish, archive and delete ask first', () => {
  const dialog = () => screen.getByRole('dialog')
  const from = '2026-12-15T12:00:00.000Z'

  it('publish shows the rule; Cancel sends nothing; Confirm sends once', async () => {
    let finish = (_: unknown) => {}
    svc.publish.mockReturnValue(new Promise((resolve) => { finish = resolve }))
    const user = open([rule('d4', DOMESTIC, { effectiveFrom: from })])
    await user.click(await screen.findByRole('button', { name: 'Publish' }))
    expect(within(dialog()).getByText('Publish this rule?')).toBeInTheDocument()
    expect(within(dialog()).getByText('VeloxTravel — Flights · Flight margin')).toBeInTheDocument()
    expect(within(dialog()).getByText('Saver · Domestic · AUD 15.00 per passenger')).toBeInTheDocument()
    expect(within(dialog()).getByText(/^Effective: .*2026.* → No expiry$/)).toBeInTheDocument()
    expect(within(dialog()).getByText("This applies to new prices straight away. Existing bookings don't change.")).toBeInTheDocument()
    await user.click(within(dialog()).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(svc.publish).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Publish' }))
    const confirm = within(dialog()).getByRole('button', { name: 'Publish rule' })
    // Two clicks in the same moment, before the button can be drawn as disabled.
    act(() => {
      confirm.click()
      confirm.click()
    })
    await waitFor(() => expect(confirm).toBeDisabled())
    finish({})
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(svc.publish).toHaveBeenCalledTimes(1)
    expect(svc.publish).toHaveBeenCalledWith('d4')
  })

  it("stays open with the server's message when publishing is refused", async () => {
    svc.publish.mockRejectedValue(badRequest('Another rule already covers these dates.'))
    const user = open([rule('d4', DOMESTIC)])
    await user.click(await screen.findByRole('button', { name: 'Publish' }))
    await user.click(screen.getByRole('button', { name: 'Publish rule' }))
    expect(await screen.findByText('Another rule already covers these dates.')).toBeInTheDocument()
    expect(dialog()).toBeInTheDocument()
  })

  it('archives only after confirming', async () => {
    svc.archive.mockResolvedValue({})
    const user = open([rule('d4', DOMESTIC, { status: 'PUBLISHED' })])
    await user.click(await screen.findByRole('button', { name: 'Archive' }))
    expect(dialog()).toHaveTextContent('Saver · Domestic · AUD 15.00 per passenger')
    expect(svc.archive).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Archive rule' }))
    await waitFor(() => expect(svc.archive).toHaveBeenCalledWith('d4'))
  })

  it.each([['', 'Deleted draft rule'], ['Typed twice', 'Typed twice']])('deletes with the reason "%s"', async (typed, sent) => {
    svc.remove.mockResolvedValue({})
    const user = open([rule('d4', DOMESTIC)])
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    if (typed) await user.type(screen.getByLabelText('Reason for deletion (optional)'), typed)
    expect(svc.remove).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete rule' }))
    await waitFor(() => expect(svc.remove).toHaveBeenCalledWith('d4', sent))
  })
})

describe('service filter', () => {
  const at = (n: number) => ({ createdAt: `2026-12-0${n}T00:00:00.000Z` })
  const OLD = rule('old', { percent: 0 }, { ruleType: 'PROFIT_MARGIN', status: 'PUBLISHED', ...at(1) })
  const LOUNGE = rule('l1', { percent: 12 }, { serviceType: 'LOUNGE', ruleType: 'PROFIT_MARGIN', status: 'PUBLISHED' })
  const ANY_TRIP = rule('any', { tier: 'SAVER', trip: 'ANY', type: 'PERCENT', percent: 6 })
  const REFUND = rule('r1', { option: 'B' }, { ruleType: 'FLIGHT_REFUND_POLICY' })
  const FLEXI = rule('f1', { available: false, trip: 'ANY' }, { ruleType: 'FLIGHT_FLEXI' })
  const CARDS = rule('c1', { mode: 'AIRLINE' }, { ruleType: 'FLIGHT_CARDS' })
  const ALL = [OLD, LOUNGE, REFUND, CARDS, FLEXI, ANY_TRIP, ...[...DRAFTS].reverse()]
  const HEADINGS = ['Flight margin', 'Flexi add-on', 'Flight fare cards', 'Refund policy', 'Old rules']
  const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
  const margins = () =>
    within(screen.getByRole('region', { name: 'Flight margin' })).getAllByText(/of the airline fare|per passenger/).map((e) => e.textContent!.split(' · ').slice(0, 2).join(' · '))
  const ORDER = [
    'VV Special · International', 'VV Special · Domestic', 'Saver · International', 'Saver · Domestic', 'Saver · Domestic and international',
    'Flexi · International', 'Flexi · Domestic',
  ]

  it('shows only flight rules, grouped in a fixed order, and keeps the filter in the URL', async () => {
    const user = open(ALL)
    expect(await screen.findByText('Margin: 12%')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Service'), 'FLIGHT')
    expect(screen.queryByText('Margin: 12%')).not.toBeInTheDocument()
    expect(headings()).toEqual(HEADINGS)
    expect(margins()).toEqual(ORDER)
    await user.click(screen.getByRole('button', { name: 'Draft' }))
    await waitFor(() => expect(svc.list).toHaveBeenCalledWith('DRAFT'))
    expect(router.state.location.search).toBe('?service=FLIGHT&status=DRAFT')
  })

  it('opens from the URL, as after a reload', async () => {
    open(ALL, '?service=FLIGHT&status=PUBLISHED')
    expect(await screen.findByRole('region', { name: 'Flight margin' })).toBeInTheDocument()
    expect(screen.getByLabelText('Service')).toHaveValue('FLIGHT')
    expect(screen.queryByText('Margin: 12%')).not.toBeInTheDocument()
    expect(svc.list).toHaveBeenCalledWith('PUBLISHED')
  })

  it('keeps the order when a rule is published', async () => {
    svc.publish.mockImplementation(async (id: string) => {
      // The server puts what was just published first.
      const done = { ...ALL.find((r) => r.id === id)!, status: 'PUBLISHED' as const, updatedAt: '2026-12-29T09:00:00.000Z' }
      svc.list.mockResolvedValue([done, ...ALL.filter((r) => r.id !== id)])
      return done
    })
    const user = open(ALL, '?service=FLIGHT')
    const region = await screen.findByRole('region', { name: 'Flight margin' })
    expect(margins()).toEqual(ORDER)
    await user.click(within(region).getAllByRole('button', { name: 'Publish' })[3])
    await user.click(screen.getByRole('button', { name: 'Publish rule' }))
    await waitFor(() => expect(within(region).getAllByRole('button', { name: 'Publish' })).toHaveLength(ORDER.length - 1))
    expect(svc.publish).toHaveBeenCalledWith('d4')
    expect(margins()).toEqual(ORDER)
  })

  it('Create Rule starts on the chosen service', async () => {
    const user = open(ALL, '?service=FLIGHT')
    await user.click(screen.getByRole('button', { name: /create rule/i }))
    expect(screen.getByLabelText('Service Type')).toHaveValue('FLIGHT')
    expect(screen.getByLabelText('Rule Type')).toHaveValue('FLIGHT_MARGIN')
  })

  it('says when a service has no rules, and clears the filter', async () => {
    const user = open(ALL, '?service=HOTEL')
    expect(await screen.findByText('No rules for this service.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filter' }))
    expect(await screen.findByText('Margin: 12%')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
  })

  it("shows the server's message when the list fails", async () => {
    open([], '?service=FLIGHT', badRequest('Pricing is not available.'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Pricing is not available.')
    expect(screen.queryByText('No rules for this service.')).not.toBeInTheDocument()
  })
})

describe('old flight rules', () => {
  const buttons = () => screen.getAllByRole('button').map((b) => b.textContent?.trim())
  const NOTE = 'Old rule. Flights use the Flight margin rules instead.'

  it('marks a flight PROFIT_MARGIN rule "Not used", without Edit, Publish or Duplicate', async () => {
    open([rule('o1', { percent: 0 }, { ruleType: 'PROFIT_MARGIN' })])
    expect(await screen.findByText('Not used')).toBeInTheDocument()
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    for (const name of ['Edit', 'Publish', 'Duplicate']) expect(buttons()).not.toContain(name)
    for (const name of ['History', 'Delete']) expect(buttons()).toContain(name)
  })

  it('keeps Archive on a published one', async () => {
    open([rule('o1', { percent: 0 }, { ruleType: 'SURGE_PRICING', status: 'PUBLISHED' })])
    expect(await screen.findByRole('button', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.getByText('Not used')).toBeInTheDocument()
  })

  it.each(['LOUNGE', 'ALL'] as const)('leaves the same rule type alone on %s', async (serviceType) => {
    open([rule('l1', { percent: 0 }, { serviceType, ruleType: 'PROFIT_MARGIN' })])
    expect(await screen.findByText('Margin: 0%')).toBeInTheDocument()
    expect(screen.queryByText('Not used')).not.toBeInTheDocument()
    for (const name of ['Edit', 'Publish', 'Duplicate', 'History', 'Delete']) expect(buttons()).toContain(name)
  })
})
