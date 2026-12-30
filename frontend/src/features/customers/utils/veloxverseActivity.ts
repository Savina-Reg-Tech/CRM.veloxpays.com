import type { VVAdminUserDetail } from '@/features/veloxverse-admin/types'
import type {
  AdminBillingLineItem,
  AdminTransferBooking,
  FlightBookingRow,
  LoungeVisit,
  VVSupportTicket,
  ClubMembershipDetail,
} from '@/features/veloxverse-admin/types'
import { cardChargeForPayment, formatDate, ownCardCharge, type CardCharge } from '@/features/veloxverse-admin/utils'
import type { Lead } from '@/features/forms/types'

export type CustomerActivityKind = 'ESIM' | 'LOUNGE' | 'TRANSFER' | 'FLIGHT' | 'SUPPORT' | 'FORM' | 'CLUB'

export interface CustomerActivityItem {
  id: string
  kind: CustomerActivityKind
  title: string
  subtitle?: string
  status: string
  amountUsd?: number
  /** Real currency `amountUsd` is denominated in — "Usd" in that field's name is legacy, not a
   * guarantee. Undefined only for kinds that carry no amountUsd (SUPPORT, FORM). */
  currency?: string
  /** What Mint actually charged the card for this booking (AUD), from the billing ledger.
   * `null` = no card charge; undefined = not known for this item. */
  cardChargeAmount?: number | null
  cardChargeCurrency?: string | null
  isPending: boolean
  isCancelled: boolean
  at: string
}

const PENDING_STATUSES = new Set([
  'PENDING',
  'OPEN',
  'IN_PROGRESS',
  'CONFIRMED',
  'DRAFT',
  'ACTIVE',
  // Lead statuses (Form Builder submissions, e.g. Meet & Greet requests) — see models/Lead.js.
  'NEW',
  'REVIEW',
  // VeloxClub membership status meaning a renewal payment failed — needs admin follow-up.
  'PAST_DUE',
])

const CANCELLED_STATUSES = new Set([
  'CANCELLED',
  'CANCELED',
  'FAILED',
  'REFUNDED',
  'CLOSED',
  'NO_SHOW',
  'ARCHIVED',
  // Lead status meaning "marked as spam" — treat like a dead/closed item, not an open action.
  'SPAM',
  // VeloxClub membership status meaning the billing cycle lapsed without renewal.
  'EXPIRED',
])

function isPendingStatus(status: string): boolean {
  return PENDING_STATUSES.has(status.toUpperCase())
}

function isCancelledStatus(status: string): boolean {
  return CANCELLED_STATUSES.has(status.toUpperCase())
}

/** Build a unified, time-sorted activity feed for a VeloxVerse customer. */
export function buildVeloxVerseActivity(input: {
  detail: VVAdminUserDetail | undefined
  transfers: AdminTransferBooking[]
  flights?: FlightBookingRow[]
  loungeVisits?: LoungeVisit[]
  tickets: VVSupportTicket[]
  leads?: Lead[]
  clubMemberships?: ClubMembershipDetail[]
  /** The customer's billing ledger — where a VeloxClub payment's AUD card charge lives. */
  billingItems?: AdminBillingLineItem[]
  /** AUD card charge for an eSIM / Pick & Drop order number (see useCardChargeByOrderNo). */
  cardChargeByOrderNo?: (orderNo: string | null | undefined, own?: CardCharge) => CardCharge | undefined
}): CustomerActivityItem[] {
  const items: CustomerActivityItem[] = []
  const cardCharge = (c: CardCharge | undefined) => (c ? { cardChargeAmount: c.amount, cardChargeCurrency: c.currency } : {})

  for (const o of input.detail?.orders ?? []) {
    items.push({
      id: `esim-${o.orderNo}`,
      kind: 'ESIM',
      title: o.packageName || 'eSIM order',
      subtitle: o.orderNo,
      status: o.status,
      amountUsd: o.priceUsd ?? 0,
      currency: o.currency,
      ...cardCharge(input.cardChargeByOrderNo?.(o.orderNo)),
      isPending: isPendingStatus(o.status),
      isCancelled: isCancelledStatus(o.status),
      at: o.createdAt ?? o.orderNo,
    })
  }

  for (const t of input.transfers) {
    items.push({
      id: `transfer-${t.orderNo}`,
      kind: 'TRANSFER',
      title: `${t.pickupName ?? 'Pickup'} → ${t.dropoffName ?? 'Drop-off'}`,
      subtitle: t.orderNo,
      status: t.status,
      amountUsd: (t.salePriceCents ?? 0) / 100,
      currency: t.currency,
      ...cardCharge(input.cardChargeByOrderNo?.(t.orderNo, ownCardCharge(t))),
      isPending: isPendingStatus(t.status),
      isCancelled: isCancelledStatus(t.status),
      at: t.createdAt ?? t.orderNo,
    })
  }

  for (const v of input.loungeVisits ?? []) {
    const status = v.status.toUpperCase()
    items.push({
      id: `lounge-${v.id}`,
      kind: 'LOUNGE',
      title: v.loungeName ?? 'Lounge booking',
      subtitle: v.orderId ?? undefined,
      status,
      amountUsd: (v.totalCost ?? 0) / 100,
      currency: v.currency,
      ...cardCharge(input.cardChargeByOrderNo?.(v.orderId ?? v.id)),
      // A confirmed visit needs nothing from staff.
      isPending: status === 'PENDING_CONFIRMATION',
      isCancelled: isCancelledStatus(status),
      at: v.createdAt,
    })
  }

  for (const f of input.flights ?? []) {
    const total = f.pricing?.approved ?? f.pricing?.airline ?? f.fare
    const card = f.pricing?.card
    items.push({
      id: `flight-${f.orderNo}`,
      kind: 'FLIGHT',
      title: `${f.origin} → ${f.destination}${f.airline ? ` · ${f.airline}` : ''}`,
      subtitle: f.pnr ? `${f.orderNo} · PNR ${f.pnr}` : f.orderNo,
      status: f.status,
      amountUsd: total.amountCents / 100,
      currency: total.currency,
      ...(card ? cardCharge({ amount: card.amountCents / 100, currency: card.currency }) : {}),
      // Only a flagged booking waits on staff.
      isPending: f.needsReview,
      isCancelled: isCancelledStatus(f.status),
      at: f.createdAt,
    })
  }

  for (const ticket of input.tickets) {
    items.push({
      id: `ticket-${ticket.id}`,
      kind: 'SUPPORT',
      title: ticket.subject,
      subtitle: ticket.caseId,
      status: ticket.status,
      isPending: isPendingStatus(ticket.status),
      isCancelled: ticket.status === 'CLOSED',
      at: ticket.updatedAt ?? ticket.createdAt,
    })
  }

  // VeloxClub memberships — purchasePriceCents is what was actually charged at purchase, not
  // the tier's current list price (tiers can change price after someone already joined).
  for (const m of input.clubMemberships ?? []) {
    items.push({
      id: `club-${m.id}`,
      kind: 'CLUB',
      title: `${m.tier} VeloxClub membership`,
      subtitle: `Renews ${formatDate(m.billingCycleEnd)}`,
      status: m.status,
      amountUsd: m.purchasePriceCents / 100,
      currency: m.currency,
      ...cardCharge(ownCardCharge(m) ?? cardChargeForPayment(input.billingItems, m.paymentReferenceId)),
      isPending: isPendingStatus(m.status),
      isCancelled: isCancelledStatus(m.status),
      at: m.purchasedAt,
    })
  }

  // Form Builder submissions tied to this customer's email — e.g. Meet & Greet requests, or
  // any other public form (see features/forms). Not just Meet & Greet: any form this
  // customer's email has submitted shows up here, so "everything they've done" is complete.
  for (const lead of input.leads ?? []) {
    items.push({
      id: `lead-${lead.id}`,
      kind: 'FORM',
      title: lead.form_name ? `${lead.form_name} request` : 'Form request',
      subtitle: lead.phone ?? undefined,
      status: lead.status,
      isPending: isPendingStatus(lead.status),
      isCancelled: isCancelledStatus(lead.status),
      at: lead.created_at,
    })
  }

  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function countPendingActivity(items: CustomerActivityItem[]): number {
  return items.filter((i) => i.isPending && !i.isCancelled).length
}
