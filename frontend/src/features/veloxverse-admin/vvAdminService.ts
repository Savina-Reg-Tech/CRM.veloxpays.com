import api from '@/lib/axios'
import type {
  FlightChange, FlightChangeListData, FlightChangeListParams, AirlineChange, AirlineChangeListData, AirlineChangeListParams, CloseAirlineChangeInput, QuoteFlightChangeInput, CompleteFlightChangeInput, OpenFlightChangeInput,
  AnalyticsOverview, RevenueSeries, GrowthSeries, PopularPackagesResult,
  RecentActivity, RecentActivityPage, OrderStats, CustomerSpendingResult, CardCharges,
  AdminOrderRow, AdminOrderDetail, VVPagination, EsimCancelResult,
  LoungeVisit, LoungeVisitDetail, AdminLoungeMembership, LoungeStats, Paginated,
  LoungeBookingTypeFilter, LoungeResourceType, LoungeCatalogueFilters, LoungeCataloguePage, CatalogueCountry,
  AdminTransferBooking, TransferCancelReason, TransferCancelResult,
  PromoCode, PromoCodeStats, CreatePromoCodeInput, PromoUsagesPage, PromoUsageFilters,
  PricingRule, PricingAuditEntry, FlightMarginPreview, FlightMarginPreviewInput,
  VVAdminUser, VVAdminUsersPage, VVAdminUserDetail, VVUserRole,
  VVSupportTicket, VVSupportStatistics, VVAdminTicketFilters, VVAdminSearchResult,
  VVAdminSettings, VVEsimApiTestResult, VVApiTestResult,
  PointsConfigRow, PointsSettings, PointsSettingsUpdate, AdminPointsUsersPage, AdminUserPoints,
  ReferralPointsConfigRow, RedemptionRateSuggestions, CreatePointsServiceInput,
  ReferralOverview, ReferralsPage, ReferralListFilters, ReferralDetail, ReferralCodesPage, ReferralCodeFilters,
  ReferralCodePatch, AdminReferralCode,
  PointsAuditPage, PointsDashboard,
  ClubTierRow, ClubBenefitVersion, ClubBenefits, ClubMembersPage, ClubMemberDetail,
  ClubPromoRow, ClubAnalytics, ClubChangeLogPage, ClubPromoDiscountType, ClubPriceLists, ClubPriceHistoryPage,
  AdminBillingActivity,
  AuditMeta, AuditEventPage, AuditEventDetail, AuditTrace, AuditJourney, AuditTimelinePage, AuditBookingTrail,
  AuditStuckItem, AuditErrorsSummary, AuditFunnel, AuditDailySummary, AuditAlertsPage, AuditSettings,
  AuditSettingsUpdate, AlertRecipient, AlertRecipientInput, AuditEventFilters, AuditTimelineFilters, AuditExportResult, CsvExportResult,
  ApiLogDetailResponse, ApiLogExport, ApiLogFilters, ApiLogListResponse, ApiLogStats, ApiTimelineParams, ApiTimelineResponse,
  DraftSummary, DraftDetail, DraftEdit, DraftListParams, InboxSummary, InboxDetail, InboxListParams, InboxAttachment,
  InboxPollSummary, PickdropList, BookingSummary, TimelineItem, EmailTemplate, EmailTemplateVersion, Placeholder,
  TemplatePreview, TemplateUpdate,
  BillingPaymentRow, BillingPaymentsSummary, BillingPaymentDetail, BillingPaymentFilters,
  BillingRefundRow, BillingRefundsSummary, BillingRefundFilters,
  SystemHealth, ReconSummaryResponse, ReconRowsResponse, ReconRowFilters, ReconSupplier,
  AvailabilityOverview, AvailabilityRule, AvailabilityRuleInput, AvailabilityPreview, AvailabilityChange,
  AvailabilityChangeParams, CustomerCountry,
  FlightBookingDetail, FlightBookingListData, FlightBookingListParams, ResolveFlightBookingInput,
  CancelThroughApiInput, CancellationPreviewData, FlightCancellation, FlightCancellationListData, FlightCancellationListParams,
  RecordCancellationOutcomeInput,
  EsimDeviceGuide, EsimDeviceGuideInput, NotificationSendsPage, SendNotificationInput,
} from './types'
import { limitOrZero } from './pointsLimits'
import { billingParams } from './billingReports'
import { catalogueParams } from './loungeCatalogue'

/** An older VeloxVerse doesn't send the per-order limits — a missing one means "no limit" (0). */
function normalizePointsSettings(settings: PointsSettings): PointsSettings {
  return {
    ...settings,
    maxRedeemPointsPerOrder: limitOrZero(settings.maxRedeemPointsPerOrder),
    maxRedeemPercentPerOrder: limitOrZero(settings.maxRedeemPercentPerOrder),
  }
}

/** An older VeloxVerse doesn't send the block fields — a missing `isBlocked` means not blocked. */
export function normalizeVVUser<T extends VVAdminUser>(user: T): T {
  return { ...user, isBlocked: user?.isBlocked === true, blockedAt: user?.blockedAt ?? null }
}

// Standard VeloxVerse API envelope
interface VVResponse<T> { success: boolean; message: string; data: T }

const VV = '/vv-admin'

/**
 * Downloads one of VeloxVerse's own CSV exports (formula-safe, max 10,000 rows) through the CRM
 * proxy and saves it. `path` is under /vv-admin and ends in `export.csv`; the rows / truncated
 * figures come from VeloxVerse's X-Export-Rows / X-Export-Truncated headers.
 */
export async function downloadVVCsv(path: string, params: object, fallbackName: string): Promise<CsvExportResult> {
  let res
  try {
    res = await api.get<Blob>(path, { params, responseType: 'blob' })
  } catch (err) {
    // With responseType 'blob' the JSON error body arrives as a Blob — decode it so callers can
    // read `message` / `requestId` exactly like every other call.
    const r = (err as { response?: { data?: unknown } }).response
    if (r?.data instanceof Blob) {
      try {
        r.data = JSON.parse(await r.data.text())
      } catch {
        /* leave as-is */
      }
    }
    throw err
  }
  const disposition = String(res.headers['content-disposition'] ?? '')
  const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `${fallbackName}-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.csv`
  const url = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
  return {
    filename,
    rows: Number(res.headers['x-export-rows'] ?? 0),
    truncated: String(res.headers['x-export-truncated']) === 'true',
  }
}

// ── Analytics ───────────────────────────────────────────────────────
export const vvAnalyticsService = {
  async getOverview(currency?: string) {
    const { data } = await api.get<VVResponse<{ overview: AnalyticsOverview }>>(`${VV}/admin/analytics/overview`, { params: { currency } })
    return data.data.overview
  },
  async getRevenue(period: string, currency?: string) {
    const { data } = await api.get<VVResponse<{ revenue: RevenueSeries }>>(`${VV}/admin/analytics/revenue`, { params: { period, currency } })
    return data.data.revenue
  },
  async getGrowth(period: string) {
    const { data } = await api.get<VVResponse<{ growth: GrowthSeries }>>(`${VV}/admin/analytics/growth`, { params: { period } })
    return data.data.growth
  },
  async getPopularPackages(limit = 10, currency?: string) {
    const { data } = await api.get<VVResponse<{ packages: PopularPackagesResult['packages']; currency: string; fxSkippedCurrencies: string[] }>>(
      `${VV}/admin/analytics/popular-packages`,
      { params: { limit, currency } }
    )
    return data.data
  },
  async getRecentOrders(limit = 10) {
    const { data } = await api.get<VVResponse<{ orders: RecentActivity[] }>>(`${VV}/admin/analytics/recent-orders`, { params: { limit } })
    return data.data.orders
  },
  /** One page of the feed, paged by time: `before` = the previous page's `nextBefore`. */
  async getRecentOrdersPage(limit = 50, before?: string): Promise<RecentActivityPage> {
    const { data } = await api.get<VVResponse<{ orders: RecentActivity[]; nextBefore?: string | null }>>(
      `${VV}/admin/analytics/recent-orders`,
      { params: { limit, ...(before ? { before } : {}) } }
    )
    // An older VeloxVerse doesn't page — no `nextBefore` means there is nothing more to load.
    return { orders: data.data.orders, nextBefore: data.data.nextBefore ?? null }
  },
  async getOrderStats() {
    const { data } = await api.get<VVResponse<{ stats: OrderStats }>>(`${VV}/admin/analytics/order-stats`)
    return data.data.stats
  },
  async getCustomerSpending(limit = 20, currency?: string) {
    const { data } = await api.get<VVResponse<{ customers: CustomerSpendingResult['customers']; currency: string; fxSkippedCurrencies: string[] }>>(
      `${VV}/admin/analytics/customer-spending`,
      { params: { limit, currency } }
    )
    return data.data
  },
  /** Real AUD collected through Mint, for a rolling period or a calendar range (see `cardChargeParams`). */
  async getCardCharges(params: Record<string, string> = {}) {
    const { data } = await api.get<VVResponse<{ cardCharges: CardCharges }>>(`${VV}/admin/analytics/card-charges`, { params })
    return data.data.cardCharges
  },
}

// ── Billing reports: Payments + Refunds (admins only) ───────────────
const BILLING = `${VV}/admin/billing`

export const vvBillingReportsService = {
  /** Every payment matching the filters; `summary` covers all matches, not just this page. */
  async listPayments(page = 1, limit = 20, filters: BillingPaymentFilters = {}) {
    const { data } = await api.get<VVResponse<{ payments: BillingPaymentRow[]; pagination: VVPagination; summary: BillingPaymentsSummary }>>(
      `${BILLING}/payments`,
      { params: { page, limit, ...billingParams(filters) } }
    )
    return data.data
  },
  async getPayment(id: string) {
    const { data } = await api.get<VVResponse<BillingPaymentDetail>>(`${BILLING}/payments/${encodeURIComponent(id)}`)
    return data.data
  },
  exportPayments(filters: BillingPaymentFilters = {}) {
    return downloadVVCsv(`${BILLING}/payments/export.csv`, billingParams(filters), 'payments')
  },
  async listRefunds(page = 1, limit = 20, filters: BillingRefundFilters = {}) {
    const { data } = await api.get<VVResponse<{ refunds: BillingRefundRow[]; pagination: VVPagination; summary: BillingRefundsSummary }>>(
      `${BILLING}/refunds`,
      { params: { page, limit, ...billingParams(filters) } }
    )
    return data.data
  },
  exportRefunds(filters: BillingRefundFilters = {}) {
    return downloadVVCsv(`${BILLING}/refunds/export.csv`, billingParams(filters), 'refunds')
  },
}

// ── System health + supplier reconciliation (admins only) ───────────
export const vvSupplierReportsService = {
  /** Status of the database, suppliers, background jobs and email. `fresh` skips VeloxVerse's 30 s cache. */
  async getHealth(fresh = false) {
    const { data } = await api.get<VVResponse<SystemHealth>>(`${VV}/admin/health`, { params: fresh ? { fresh: 'true' } : undefined })
    return data.data
  },
  async getReconciliation(range: { from?: string; to?: string }) {
    const { data } = await api.get<VVResponse<ReconSummaryResponse>>(`${VV}/admin/reconciliation`, { params: range })
    return data.data
  },
  async getReconciliationRows(supplier: ReconSupplier, page = 1, limit = 20, filters: ReconRowFilters = {}) {
    const { data } = await api.get<VVResponse<ReconRowsResponse>>(`${VV}/admin/reconciliation/${supplier}`, {
      params: { page, limit, ...billingParams(filters) },
    })
    return data.data
  },
  exportReconciliation(supplier: ReconSupplier, filters: ReconRowFilters = {}) {
    return downloadVVCsv(`${VV}/admin/reconciliation/${supplier}/export.csv`, billingParams(filters), `reconciliation-${supplier}`)
  },
}

// ── eSIM Orders ─────────────────────────────────────────────────────
export type EsimOrderFilters = { search?: string; status?: string; from?: string; to?: string }

/** Only the filters that are set — blank ones are left off the query string. */
function esimOrderParams(f: EsimOrderFilters) {
  return {
    ...(f.search ? { search: f.search } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
  }
}

export const vvEsimService = {
  /** Search (order no., ICCID, package, customer email/name), status and created-at range are
   * applied by VeloxVerse across all orders, not just the page shown. */
  async getOrders(page = 1, limit = 20, filters: EsimOrderFilters = {}) {
    const { data } = await api.get<VVResponse<{ orders: AdminOrderRow[]; pagination: VVPagination }>>(`${VV}/admin/esims/orders`, {
      params: { page, limit, ...esimOrderParams(filters) },
    })
    return data.data
  },
  /** CSV of every order matching the filters (max 10,000 rows). */
  exportOrders(filters: EsimOrderFilters = {}) {
    return downloadVVCsv(`${VV}/admin/esims/orders/export.csv`, esimOrderParams(filters), 'esim-orders')
  },
  async getOrderDetail(orderNo: string) {
    const { data } = await api.get<VVResponse<{ order: AdminOrderDetail }>>(`${VV}/admin/esims/orders/${encodeURIComponent(orderNo)}`)
    return data.data.order
  },
  async cancelEsim(orderNo: string) {
    const { data } = await api.post<VVResponse<EsimCancelResult>>(`${VV}/admin/esims/orders/${encodeURIComponent(orderNo)}/cancel`)
    return data.data
  },
  async suspendEsim(orderNo: string) {
    const { data } = await api.post<VVResponse<{ orderNo: string; status: string; iccid: string }>>(`${VV}/admin/esims/orders/${encodeURIComponent(orderNo)}/suspend`)
    return data.data
  },
  async unsuspendEsim(orderNo: string) {
    const { data } = await api.post<VVResponse<{ orderNo: string; status: string; iccid: string }>>(`${VV}/admin/esims/orders/${encodeURIComponent(orderNo)}/unsuspend`)
    return data.data
  },
}

// ── Lounge ───────────────────────────────────────────────────────────
// CRM tokens are only accepted on /lounge/admin/* — never call the customer /lounge/* routes
// (visits, benefits, resources) from the CRM; they return 401 for a CRM token.
export interface LoungeVisitsParams {
  page?: number
  /** ≤ 100 */
  limit?: number
  airport?: string
  status?: string
  bookingType?: LoungeBookingTypeFilter
  resourceType?: LoungeResourceType
  /** Order no., DragonPass reference / order id, ePass ID, contact email, or account email / name. */
  search?: string
  /** Booking created-at range as ISO instants (`to` exclusive) — see `rangeParams`. */
  from?: string
  to?: string
}

export const vvLoungeService = {
  async getVisits(params: LoungeVisitsParams = {}) {
    const { data } = await api.get<VVResponse<{ visits: LoungeVisit[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>>(`${VV}/lounge/admin/visits`, { params })
    // Map backend shape { visits, pagination } → Paginated<LoungeVisit> { items, total, page, totalPages }
    const d = data.data
    return { items: d.visits, total: d.pagination.total, page: d.pagination.page, totalPages: d.pagination.totalPages } as Paginated<LoungeVisit>
  },
  /** CSV of every booking matching the list filters (max 10,000 rows). */
  exportVisits({ page: _page, limit: _limit, ...filters }: LoungeVisitsParams = {}) {
    return downloadVVCsv(`${VV}/lounge/admin/visits/export.csv`, filters, 'lounge-bookings')
  },
  async getMemberships() {
    const { data } = await api.get<VVResponse<{ memberships: AdminLoungeMembership[] }>>(`${VV}/lounge/admin/memberships`)
    return data.data.memberships
  },
  async getStats() {
    const { data } = await api.get<VVResponse<{ stats: LoungeStats }>>(`${VV}/lounge/admin/stats`)
    return data.data.stats
  },
  async getVisitDetail(visitId: string) {
    const { data } = await api.get<VVResponse<{ visit: LoungeVisitDetail }>>(`${VV}/lounge/admin/visits/${visitId}`)
    return data.data.visit
  },
  /** Every venue VeloxVerse offers (its stored DragonPass catalogue), not bookings. */
  async getCatalogue({ page, limit, ...filters }: LoungeCatalogueFilters & { page: number; limit: number }) {
    const { data } = await api.get<VVResponse<LoungeCataloguePage>>(`${VV}/lounge/admin/catalogue`, {
      params: { ...catalogueParams(filters), page, limit },
    })
    return data.data
  },
  async getCatalogueFacets(type: LoungeCatalogueFilters['type']) {
    const { data } = await api.get<VVResponse<{ countries: CatalogueCountry[] }>>(`${VV}/lounge/admin/catalogue/facets`, { params: { type } })
    return data.data
  },
  /** CSV of every venue matching the list filters (not just the page on screen). */
  exportCatalogue(filters: LoungeCatalogueFilters) {
    return downloadVVCsv(`${VV}/lounge/admin/catalogue/export.csv`, catalogueParams(filters), 'lounge-catalogue')
  },
}

// ── Transfers (VeloxAssist Pick & Drop) ───────────────────────────────
export type TransferBookingFilters = { status?: string; search?: string; from?: string; to?: string }

/** Only the filters that are set — blank ones are left off the query string. */
function transferParams(f: TransferBookingFilters) {
  return {
    ...(f.status ? { status: f.status } : {}),
    ...(f.search ? { search: f.search } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
  }
}

export const vvTransferService = {
  /** Every booking matching the filters (not paged — the page totals them). Search covers order /
   * reservation no. and the customer's email / name; `from` / `to` is the booking created-at range. */
  async getBookings(filters: TransferBookingFilters = {}) {
    const { data } = await api.get<VVResponse<{ bookings: AdminTransferBooking[] }>>(`${VV}/admin/assist/transfer/bookings`, { params: transferParams(filters) })
    return data.data.bookings
  },
  /** CSV of every booking matching the filters (max 10,000 rows). */
  exportBookings(filters: TransferBookingFilters = {}) {
    return downloadVVCsv(`${VV}/admin/assist/transfer/bookings/export.csv`, transferParams(filters), 'pickdrop-bookings')
  },
  async getCancelReasons() {
    const { data } = await api.get<VVResponse<{ reasons: TransferCancelReason[] }>>(`${VV}/admin/assist/transfer/cancel-reasons`)
    return data.data.reasons
  },
  /** `confirmNoRideAtSupplier` is only ever sent from the dedicated "No ride at ViaTovia"
   * action — it states that staff checked the ViaTovia panel. Never from the plain Cancel. */
  async cancelBooking(orderNo: string, cancellationId: number, opts: { confirmNoRideAtSupplier?: boolean } = {}) {
    const { data } = await api.post<VVResponse<TransferCancelResult>>(
      `${VV}/admin/assist/transfer/bookings/${encodeURIComponent(orderNo)}/cancel`,
      { cancellationId, ...(opts.confirmNoRideAtSupplier === true ? { confirmNoRideAtSupplier: true } : {}) }
    )
    return data.data
  },
  /** Attach the reservation number found in the ViaTovia panel to a ride that was paid but
   * never confirmed. Returns the updated booking (which may already have been cancelled and
   * refunded by the status sync, if ViaTovia had declined it). */
  async linkReservation(orderNo: string, reservationNo: string) {
    const { data } = await api.post<VVResponse<TransferCancelResult | { booking: TransferCancelResult }>>(
      `${VV}/admin/assist/transfer/bookings/${encodeURIComponent(orderNo)}/link-reservation`,
      { reservationNo }
    )
    const d = data.data
    return 'booking' in d && d.booking ? d.booking : (d as TransferCancelResult)
  },
}

// ── Flight bookings (TravelFusion) — review queue + staff close ─────
const FLIGHTS = `${VV}/admin/travel/flight-bookings`

export const vvFlightBookingService = {
  /** `needsReview` → the review queue, oldest first; otherwise every booking, newest first. */
  async list(params: FlightBookingListParams = {}) {
    const { data } = await api.get<VVResponse<FlightBookingListData>>(FLIGHTS, { params: cleanParams(params) })
    return data.data
  },
  async getDetail(orderNo: string) {
    const { data } = await api.get<VVResponse<FlightBookingDetail>>(`${FLIGHTS}/${encodeURIComponent(orderNo)}`)
    return data.data
  },
  /** Records the final outcome (FAILED refunds the customer). Irreversible — never retried. */
  async resolve(orderNo: string, input: ResolveFlightBookingInput) {
    const { data } = await api.post<VVResponse<FlightBookingDetail>>(`${FLIGHTS}/${encodeURIComponent(orderNo)}/resolve`, input)
    return data.data
  },
}

// ── Promo Codes ─────────────────────────────────────────────────────
export const vvPromoService = {
  async list(params: { status?: string; page?: number; limit?: number } = {}) {
    const { data } = await api.get<VVResponse<{ promoCodes: PromoCode[]; pagination: VVPagination }>>(`${VV}/admin/promo-codes`, { params })
    return data.data
  },
  async create(input: CreatePromoCodeInput) {
    const { data } = await api.post<VVResponse<{ promoCode: PromoCode }>>(`${VV}/admin/promo-codes`, input)
    return data.data.promoCode
  },
  async update(id: string, patch: Partial<CreatePromoCodeInput>) {
    const { data } = await api.patch<VVResponse<{ promoCode: PromoCode }>>(`${VV}/admin/promo-codes/${id}`, patch)
    return data.data.promoCode
  },
  async get(id: string) {
    const { data } = await api.get<VVResponse<{ promoCode: PromoCode }>>(`${VV}/admin/promo-codes/${id}`)
    return data.data.promoCode
  },
  async getStats(id: string) {
    const { data } = await api.get<VVResponse<PromoCodeStats>>(`${VV}/admin/promo-codes/${id}/stats`)
    return data.data
  },
  async getUsages(id: string, params: PromoUsageFilters = {}) {
    const { data } = await api.get<VVResponse<PromoUsagesPage>>(`${VV}/admin/promo-codes/${id}/usages`, {
      params: cleanParams(params),
    })
    return data.data
  },
}

// ── Flight cancellations ────────────────────────────────────────────
const TRAVEL = `${VV}/admin/travel`

export const vvFlightCancellationService = {
  async list(params: FlightCancellationListParams = {}) {
    const { data } = await api.get<VVResponse<FlightCancellationListData>>(`${TRAVEL}/flight-cancellations`, { params: cleanParams(params) })
    return data.data
  },
  async get(reference: string) {
    const { data } = await api.get<VVResponse<FlightCancellation>>(`${TRAVEL}/flight-cancellations/${encodeURIComponent(reference)}`)
    return data.data
  },
  /** What the airline decided. Irreversible — never retried. */
  async recordOutcome(reference: string, input: RecordCancellationOutcomeInput) {
    const { data } = await api.post<VVResponse<FlightCancellation>>(
      `${TRAVEL}/flight-cancellations/${encodeURIComponent(reference)}/outcome`,
      input,
    )
    return data.data
  },
  /** Read-only quote for a booking on an airline that can be cancelled through TravelFusion. */
  async preview(orderNo: string) {
    const { data } = await api.get<VVResponse<CancellationPreviewData>>(
      `${TRAVEL}/flight-bookings/${encodeURIComponent(orderNo)}/cancellation-preview`,
    )
    return data.data
  },
  /** Cancels through TravelFusion with the quote staff just saw. Irreversible — never retried. */
  async cancelThroughApi(orderNo: string, input: CancelThroughApiInput) {
    const { data } = await api.post<VVResponse<FlightCancellation | null>>(
      `${TRAVEL}/flight-bookings/${encodeURIComponent(orderNo)}/cancel`,
      input,
    )
    return data.data
  },
  /** Opens a tracked request for staff to cancel with the airline. The booking stays active. */
  async openRequest(orderNo: string, note: string) {
    const { data } = await api.post<VVResponse<FlightCancellation>>(
      `${TRAVEL}/flight-bookings/${encodeURIComponent(orderNo)}/cancellation-request`,
      { note },
    )
    return data.data
  },
}

// ── Flight date changes ─────────────────────────────────────────────
const changePath = (reference: string) => `${TRAVEL}/flight-changes/${encodeURIComponent(reference)}`

export const vvFlightChangeService = {
  async list(params: FlightChangeListParams = {}) {
    const { data } = await api.get<VVResponse<FlightChangeListData>>(`${TRAVEL}/flight-changes`, { params: cleanParams(params) })
    return data.data
  },
  async get(reference: string) {
    const { data } = await api.get<VVResponse<FlightChange>>(changePath(reference))
    return data.data
  },
  /** Sends or replaces the price; VeloxVerse converts it and emails the customer. */
  async quote(reference: string, input: QuoteFlightChangeInput) {
    const { data } = await api.post<VVResponse<FlightChange>>(`${changePath(reference)}/quote`, input)
    return data.data
  },
  /** The airline made the change. Irreversible — never retried. */
  async complete(reference: string, input: CompleteFlightChangeInput) {
    const { data } = await api.post<VVResponse<FlightChange>>(`${changePath(reference)}/complete`, input)
    return data.data
  },
  /** Refuses the change; a paid one is refunded in full. Irreversible — never retried. */
  async reject(reference: string, note: string) {
    const { data } = await api.post<VVResponse<FlightChange>>(`${changePath(reference)}/reject`, { note })
    return data.data
  },
  /** Staff open one for a customer who phoned. */
  async open(orderNo: string, input: OpenFlightChangeInput) {
    const { data } = await api.post<VVResponse<FlightChange>>(`${TRAVEL}/flight-bookings/${encodeURIComponent(orderNo)}/change-request`, input)
    return data.data
  },
}

// ── Changes and cancellations made by airlines ──────────────────────
const airlineChangeUrl = (reference: string) => `${TRAVEL}/airline-changes/${encodeURIComponent(reference)}`

export const vvAirlineChangeService = {
  async list(params: AirlineChangeListParams = {}) {
    const { data } = await api.get<VVResponse<AirlineChangeListData>>(`${TRAVEL}/airline-changes`, { params: cleanParams(params) })
    return data.data
  },
  async get(reference: string) {
    const { data } = await api.get<VVResponse<AirlineChange>>(airlineChangeUrl(reference))
    return data.data
  },
  /** Records what was agreed with the airline. Moves no money and changes no ticket. */
  async close(reference: string, input: CloseAirlineChangeInput) {
    const { data } = await api.post<VVResponse<AirlineChange>>(`${airlineChangeUrl(reference)}/close`, input)
    return data.data
  },
}

/** Drops empty filter values so they aren't sent as `?search=`. */
function cleanParams<T extends object>(params: T): Partial<T> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>
}

// ── Pricing Rules ───────────────────────────────────────────────────
export const vvPricingService = {
  async list(status?: string) {
    const { data } = await api.get<VVResponse<{ rules: PricingRule[] }>>(`${VV}/admin/pricing-rules`, { params: status ? { status } : undefined })
    return data.data.rules
  },
  async get(id: string) {
    const { data } = await api.get<VVResponse<{ rule: PricingRule; audits: PricingAuditEntry[] }>>(`${VV}/admin/pricing-rules/${id}`)
    return data.data
  },
  async create(rule: Partial<PricingRule> & { changeReason?: string }) {
    const { data } = await api.post<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules`, rule)
    return data.data.rule
  },
  async update(id: string, rule: Partial<PricingRule> & { changeReason?: string }) {
    const { data } = await api.put<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules/${id}`, rule)
    return data.data.rule
  },
  async publish(id: string) {
    const { data } = await api.post<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules/${id}/publish`)
    return data.data.rule
  },
  async archive(id: string) {
    const { data } = await api.post<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules/${id}/archive`)
    return data.data.rule
  },
  async duplicate(id: string) {
    const { data } = await api.post<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules/${id}/duplicate`)
    return data.data.rule
  },
  async remove(id: string, changeReason: string) {
    const { data } = await api.delete<VVResponse<{ rule: PricingRule }>>(`${VV}/admin/pricing-rules/${id}`, { data: { changeReason } })
    return data.data.rule
  },
  /** What a fare would sell for (AUD). Read only. */
  async flightPreview(input: FlightMarginPreviewInput) {
    const { data } = await api.post<VVResponse<FlightMarginPreview>>(`${VV}/admin/pricing-rules/flight-preview`, input)
    return data.data
  },
  async ruleAudit(id: string) {
    const { data } = await api.get<VVResponse<{ audits: PricingAuditEntry[] }>>(`${VV}/admin/pricing-rules/${id}/audit`)
    return data.data.audits
  },
  async globalAudit(limit = 20) {
    const { data } = await api.get<VVResponse<{ audits: PricingAuditEntry[] }>>(`${VV}/admin/pricing-audit`, { params: { limit } })
    return data.data.audits
  },
}

// ── Users ───────────────────────────────────────────────────────────
/** Admin users list filters — all applied by VeloxVerse across every account, not just one page. */
export type VVUserListFilters = {
  /** Email, first or last name (or an exact user id). */
  search?: string
  status?: 'active' | 'inactive' | 'blocked'
  /** One or more roles, e.g. ['USER', 'GUEST'] for customers only. */
  roles?: VVUserRole[]
  /** Account created-at range as ISO instants (`to` exclusive) — see `rangeParams`. */
  from?: string
  to?: string
}

function userListParams(f: VVUserListFilters) {
  return {
    ...(f.search ? { search: f.search } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.roles?.length ? { role: f.roles.join(',') } : {}),
    ...(f.from ? { from: f.from } : {}),
    ...(f.to ? { to: f.to } : {}),
  }
}

export const vvUsersService = {
  async list(page = 1, filters: VVUserListFilters = {}, limit = 20) {
    const { data } = await api.get<VVResponse<VVAdminUsersPage>>(`${VV}/admin/users`, { params: { page, limit, ...userListParams(filters) } })
    return { ...data.data, users: (data.data.users ?? []).map(normalizeVVUser) }
  },
  /** CSV of every account matching the filters (max 10,000 rows; never passwords or tokens). */
  exportCsv(filters: VVUserListFilters = {}) {
    return downloadVVCsv(`${VV}/admin/users/export.csv`, userListParams(filters), 'users')
  },
  async get(id: string) {
    const { data } = await api.get<VVResponse<VVAdminUserDetail>>(`${VV}/admin/users/${id}`)
    return { ...data.data, user: normalizeVVUser(data.data.user) }
  },
  /** `isActive: false` BLOCKS the account (VeloxVerse records it as an admin block that nothing
   * the customer does can undo); `true` unblocks. Returns the updated user. */
  async setStatus(id: string, isActive: boolean) {
    const { data } = await api.patch<VVResponse<{ user: VVAdminUser }>>(`${VV}/admin/users/${id}/status`, { isActive })
    return normalizeVVUser(data.data.user)
  },
  async setRole(id: string, role: VVUserRole) {
    const { data } = await api.patch<VVResponse<{ user: VVAdminUser }>>(`${VV}/admin/users/${id}/role`, { role })
    return normalizeVVUser(data.data.user)
  },
}

// ── Support ─────────────────────────────────────────────────────────
export const vvSupportService = {
  async list(filters: VVAdminTicketFilters = {}) {
    const { data } = await api.get<VVResponse<{ tickets: VVSupportTicket[] }>>(`${VV}/admin/support/tickets`, { params: filters })
    return data.data.tickets
  },
  /** CSV of every ticket matching the filters (admins only; max 10,000 rows; no message bodies). */
  exportCsv(filters: VVAdminTicketFilters = {}) {
    return downloadVVCsv(`${VV}/admin/support/tickets/export.csv`, filters, 'support-tickets')
  },
  async get(id: string) {
    const { data } = await api.get<VVResponse<{ ticket: VVSupportTicket }>>(`${VV}/admin/support/tickets/${encodeURIComponent(id)}`)
    return data.data.ticket
  },
  async reply(id: string, message: string) {
    const { data } = await api.post<VVResponse<{ ticket: VVSupportTicket }>>(`${VV}/admin/support/tickets/${encodeURIComponent(id)}/reply`, { message })
    return data.data.ticket
  },
  async updateStatus(id: string, status: string) {
    const { data } = await api.patch<VVResponse<{ ticket: VVSupportTicket }>>(`${VV}/admin/support/tickets/${encodeURIComponent(id)}/status`, { status })
    return data.data.ticket
  },
  async getStatistics() {
    const { data } = await api.get<VVResponse<{ statistics: VVSupportStatistics }>>(`${VV}/admin/support/statistics`)
    return data.data.statistics
  },
  async search(q: string) {
    const { data } = await api.get<VVResponse<{ results: VVAdminSearchResult[] }>>(`${VV}/admin/support/search`, { params: { q } })
    return data.data.results
  },
}

// ── Points ─────────────────────────────────────────────────────────
export const vvPointsService = {
  // Earning rules
  async getConfig() {
    const { data } = await api.get<VVResponse<{ config: PointsConfigRow[] }>>(`${VV}/admin/points/config`)
    return data.data.config
  },
  async updateConfig(id: string, patch: { pointsPerUnit?: number; isActive?: boolean; description?: string }) {
    const { data } = await api.put<VVResponse<{ config: PointsConfigRow }>>(`${VV}/admin/points/config/${id}`, patch)
    return data.data.config
  },
  /** New earning service — VeloxVerse creates a rule in every currency. */
  async createService(input: CreatePointsServiceInput) {
    const { data } = await api.post<VVResponse<{ config: PointsConfigRow[] }>>(`${VV}/admin/points/config/services`, input)
    return data.data.config
  },
  /** Delete a service's earning rules in every currency (points already earned are kept). */
  async deleteService(serviceType: string) {
    const { data } = await api.delete<VVResponse<{ serviceType: string; deleted: number }>>(
      `${VV}/admin/points/config/services/${encodeURIComponent(serviceType)}`
    )
    return data.data
  },
  // Global settings
  async getSettings() {
    const { data } = await api.get<VVResponse<{ settings: PointsSettings }>>(`${VV}/admin/points/settings`)
    return normalizePointsSettings(data.data.settings)
  },
  /** Suggested fixed redemption rates from today's exchange rates — read-only, nothing is saved. */
  async suggestRates() {
    const { data } = await api.get<VVResponse<RedemptionRateSuggestions>>(`${VV}/admin/points/settings/suggested-rates`)
    return data.data
  },
  async updateSettings(patch: PointsSettingsUpdate) {
    const { data } = await api.put<VVResponse<{ settings: PointsSettings }>>(`${VV}/admin/points/settings`, patch)
    return normalizePointsSettings(data.data.settings)
  },
  // User points
  async listUsers(page = 1, search?: string, limit = 20) {
    const { data } = await api.get<VVResponse<AdminPointsUsersPage>>(`${VV}/admin/points/users`, {
      params: { page, limit, ...(search ? { search } : {}) },
    })
    return data.data
  },
  async getUserPoints(userId: string, page = 1) {
    const { data } = await api.get<VVResponse<AdminUserPoints>>(`${VV}/admin/points/users/${userId}`, { params: { page } })
    return data.data
  },
  /** Every ledger row for a user (all pages, 100 at a time) — referral history is rebuilt from the
   * whole ledger, since award and reversal rows can sit on different pages. */
  async getUserLedgerAll(userId: string, maxPages = 50) {
    const all: AdminUserPoints['history'] = []
    for (let page = 1; page <= maxPages; page++) {
      const { data } = await api.get<VVResponse<AdminUserPoints>>(`${VV}/admin/points/users/${userId}`, { params: { page, limit: 100 } })
      all.push(...data.data.history)
      if (page >= data.data.pagination.totalPages) break
    }
    return all
  },
  async adjustPoints(userId: string, amount: number, reason: string) {
    const { data } = await api.post<VVResponse<{ entry: unknown }>>(`${VV}/admin/points/users/${userId}/adjust`, { amount, reason })
    return data.data
  },
  async recalculate(userId: string) {
    const { data } = await api.post<VVResponse<{ previousBalance: number; correctBalance: number; drift: number }>>(`${VV}/admin/points/users/${userId}/recalculate`)
    return data.data
  },
  // Audit log
  async getAuditLog(page = 1, limit = 20) {
    const { data } = await api.get<VVResponse<PointsAuditPage>>(`${VV}/admin/points/audit-log`, { params: { page, limit } })
    return data.data
  },
  // Dashboard
  async getDashboard() {
    const { data } = await api.get<VVResponse<PointsDashboard>>(`${VV}/admin/points/dashboard`)
    return data.data
  },
}

// ── Refer & Earn config (per-currency points, CRM is the source of truth) ──────────
// ── Refer & Earn (admin report) ──────────────────────────────────────
export const vvReferralService = {
  async overview(days = 30) {
    const { data } = await api.get<VVResponse<ReferralOverview>>(`${VV}/admin/referrals/overview`, { params: { days } })
    return data.data
  },
  async list(params: ReferralListFilters = {}) {
    const { data } = await api.get<VVResponse<ReferralsPage>>(`${VV}/admin/referrals`, { params: cleanParams(params) })
    return data.data
  },
  async get(id: string) {
    const { data } = await api.get<VVResponse<ReferralDetail>>(`${VV}/admin/referrals/${id}`)
    return data.data
  },
  async listCodes(params: ReferralCodeFilters = {}) {
    const { data } = await api.get<VVResponse<ReferralCodesPage>>(`${VV}/admin/referrals/codes`, { params: cleanParams(params) })
    return data.data
  },
  async updateCode(id: string, patch: ReferralCodePatch) {
    const { data } = await api.patch<VVResponse<{ code: AdminReferralCode }>>(`${VV}/admin/referrals/codes/${id}`, patch)
    return data.data.code
  },
}

export const vvReferralConfigService = {
  async getConfig() {
    const { data } = await api.get<VVResponse<{ config: ReferralPointsConfigRow[] }>>(
      `${VV}/admin/points/referral-config`
    )
    return data.data.config
  },
  async updateConfig(id: string, patch: { referrerPoints?: number; refereePoints?: number; isActive?: boolean }) {
    const { data } = await api.put<VVResponse<{ config: ReferralPointsConfigRow }>>(
      `${VV}/admin/points/referral-config/${id}`,
      patch
    )
    return data.data.config
  },
  async createConfig(input: { currency: string; referrerPoints: number; refereePoints: number }) {
    const { data } = await api.post<VVResponse<{ config: ReferralPointsConfigRow }>>(
      `${VV}/admin/points/referral-config`,
      input
    )
    return data.data.config
  },
}

// ── VeloxClub ─────────────────────────────────────────────────────
export const vvClubService = {
  // Tiers & benefits
  async getTiers() {
    const { data } = await api.get<VVResponse<ClubTierRow[]>>(`${VV}/admin/club/tiers`)
    return data.data
  },
  async getTierBenefits(tierId: string) {
    const { data } = await api.get<VVResponse<ClubBenefitVersion[]>>(`${VV}/admin/club/tiers/${tierId}/benefits`)
    return data.data
  },
  /** `annualFeeCents` is the AUD home price. */
  async updateTier(tierId: string, patch: { annualFeeCents?: number; isActive?: boolean; changeNote?: string }) {
    const { data } = await api.put<VVResponse<{ id: string; slug: string; annualFeeCents: number; isActive: boolean; homeCurrency?: string }>>(`${VV}/admin/club/tiers/${tierId}`, patch)
    return data.data
  },
  async updateTierBenefits(tierId: string, benefits: ClubBenefits, changeNote?: string) {
    const { data } = await api.put<VVResponse<{ id: string; version: number; benefits: ClubBenefits; tierSlug: string }>>(`${VV}/admin/club/tiers/${tierId}/benefits`, { benefits, changeNote })
    return data.data
  },
  // Prices by country (fixed prices per currency; AUD is edited with updateTier)
  async getPriceLists() {
    const { data } = await api.get<VVResponse<ClubPriceLists>>(`${VV}/admin/club/prices`)
    return data.data
  },
  async setPriceList(currency: string, prices: Record<string, number>, changeNote?: string) {
    const { data } = await api.put<VVResponse<ClubPriceLists>>(`${VV}/admin/club/prices/${encodeURIComponent(currency)}`, { prices, changeNote })
    return data.data
  },
  async removePriceList(currency: string, changeNote?: string) {
    const { data } = await api.delete<VVResponse<ClubPriceLists>>(`${VV}/admin/club/prices/${encodeURIComponent(currency)}`, { data: { changeNote } })
    return data.data
  },
  async getPriceHistory(page = 1, limit = 30) {
    const { data } = await api.get<VVResponse<ClubPriceHistoryPage>>(`${VV}/admin/club/prices/history`, { params: { page, limit } })
    return data.data
  },
  // Members
  async listMembers(params: { page?: number; limit?: number; tierSlug?: string; status?: string; search?: string } = {}) {
    const { data } = await api.get<VVResponse<ClubMembersPage>>(`${VV}/admin/club/members`, { params })
    return data.data
  },
  async getMember(userId: string) {
    const { data } = await api.get<VVResponse<ClubMemberDetail>>(`${VV}/admin/club/members/${userId}`)
    return data.data
  },
  async forceCancel(userId: string, reason: string) {
    const { data } = await api.post<VVResponse<{ status: string }>>(`${VV}/admin/club/members/${userId}/cancel`, { reason })
    return data.data
  },
  // Promo codes
  async listPromos() {
    const { data } = await api.get<VVResponse<ClubPromoRow[]>>(`${VV}/admin/club/promos`)
    return data.data
  },
  async createPromo(input: {
    code: string; discountType: ClubPromoDiscountType; discountValue: number;
    maxDiscountCents?: number | null; applicableTiers?: string[]; maxUses?: number | null;
    maxUsesPerUser?: number; firstPurchaseOnly?: boolean; isActive?: boolean;
    startsAt?: string | null; expiresAt?: string | null;
  }) {
    const { data } = await api.post<VVResponse<{ id: string; code: string }>>(`${VV}/admin/club/promos`, input)
    return data.data
  },
  async updatePromo(id: string, patch: Record<string, unknown>) {
    const { data } = await api.put<VVResponse<{ id: string; code: string; isActive: boolean }>>(`${VV}/admin/club/promos/${id}`, patch)
    return data.data
  },
  // Analytics & change log
  async getAnalytics() {
    const { data } = await api.get<VVResponse<ClubAnalytics>>(`${VV}/admin/club/analytics`)
    return data.data
  },
  async getChangeLog(page = 1, limit = 30) {
    const { data } = await api.get<VVResponse<ClubChangeLogPage>>(`${VV}/admin/club/change-log`, { params: { page, limit } })
    return data.data
  },
}

// ── Billing (admin, per-customer) ────────────────────────────────────
export const vvBillingService = {
  /** Every payment + refund this customer has ever made, across every VeloxVerse service, plus
   * the lifetime spend/refund/net totals — see AdminBillingActivity's doc comment in types.ts. */
  async getActivity(userId: string) {
    const { data } = await api.get<VVResponse<{ activity: AdminBillingActivity }>>(`${VV}/admin/billing/users/${encodeURIComponent(userId)}/activity`)
    return data.data.activity
  },
}

// ── Settings ────────────────────────────────────────────────────────
export const vvSettingsService = {
  async get() {
    const { data } = await api.get<VVResponse<{ settings: VVAdminSettings }>>(`${VV}/admin/settings`)
    return data.data.settings
  },
  async testSmtp() {
    const { data } = await api.post<VVResponse<{ sentTo: string }>>(`${VV}/admin/settings/test-smtp`)
    return data.data
  },
  async testEsimApi() {
    const { data } = await api.post<VVResponse<VVEsimApiTestResult>>(`${VV}/admin/settings/test-esim-api`)
    return data.data
  },
  async testDragonpassApi() {
    const { data } = await api.post<VVResponse<VVApiTestResult>>(`${VV}/admin/settings/test-dragonpass-api`)
    return data.data
  },
  async testViatoviaApi() {
    const { data } = await api.post<VVResponse<VVApiTestResult>>(`${VV}/admin/settings/test-viatovia-api`)
    return data.data
  },
  async testMintApi() {
    const { data } = await api.post<VVResponse<VVApiTestResult>>(`${VV}/admin/settings/test-mint-api`)
    return data.data
  },
}

// ── Customer journey audit log (/admin/audit) ───────────────────────
// See auditTypes.ts. List filters go comma-joined (VeloxVerse accepts `a,b,c`); cursor paging,
// newest first. VeloxVerse records every one of these reads as `admin_access`, so callers debounce
// inputs and keep staleTime ≥ 30s rather than re-firing requests.

const AUDIT = `${VV}/admin/audit`

/** Turn audit filters into query params: arrays → "a,b,c", empties dropped. */
function auditParams(params: object): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue
    if (Array.isArray(v)) {
      if (v.length) out[k] = v.join(',')
    } else {
      out[k] = v as string | number
    }
  }
  return out
}

export const vvAuditService = {
  async meta() {
    const { data } = await api.get<VVResponse<AuditMeta>>(`${AUDIT}/meta`)
    return data.data
  },
  async events(filters: AuditEventFilters, page: { limit?: number; cursor?: string } = {}) {
    const { data } = await api.get<VVResponse<AuditEventPage>>(`${AUDIT}/events`, { params: auditParams({ ...filters, ...page }) })
    return data.data
  },
  async event(id: string) {
    const { data } = await api.get<VVResponse<AuditEventDetail>>(`${AUDIT}/events/${encodeURIComponent(id)}`)
    return data.data
  },
  async trace(requestId: string) {
    const { data } = await api.get<VVResponse<AuditTrace>>(`${AUDIT}/trace/${encodeURIComponent(requestId)}`)
    return data.data
  },
  async journey(journeyId: string) {
    const { data } = await api.get<VVResponse<AuditJourney>>(`${AUDIT}/journeys/${encodeURIComponent(journeyId)}`)
    return data.data
  },
  async timeline(kind: 'user' | 'guest', id: string, filters: AuditTimelineFilters, page: { limit?: number; cursor?: string } = {}) {
    const path = kind === 'user' ? 'users' : 'guests'
    const { data } = await api.get<VVResponse<AuditTimelinePage>>(`${AUDIT}/${path}/${encodeURIComponent(id)}/timeline`, {
      params: auditParams({ ...filters, ...page }),
    })
    return data.data
  },
  async bookingTrail(referenceType: string, referenceId: string) {
    const { data } = await api.get<VVResponse<AuditBookingTrail>>(
      `${AUDIT}/bookings/${encodeURIComponent(referenceType)}/${encodeURIComponent(referenceId)}`
    )
    return data.data
  },
  async stuck(params: { rules?: string[]; limit?: number } = {}) {
    const { data } = await api.get<VVResponse<{ items: AuditStuckItem[] }>>(`${AUDIT}/stuck`, { params: auditParams(params) })
    return data.data.items
  },
  async errorsSummary(params: { from?: string; to?: string; service?: string[] } = {}) {
    const { data } = await api.get<VVResponse<AuditErrorsSummary>>(`${AUDIT}/errors/summary`, { params: auditParams(params) })
    return data.data
  },
  async funnel(params: { service?: string; from?: string; to?: string } = {}) {
    const { data } = await api.get<VVResponse<AuditFunnel>>(`${AUDIT}/funnels`, { params: auditParams(params) })
    return data.data
  },
  async dailySummaries(params: { from?: string; to?: string; service?: string } = {}) {
    const { data } = await api.get<VVResponse<{ summaries: AuditDailySummary[] }>>(`${AUDIT}/daily-summaries`, { params: auditParams(params) })
    return data.data.summaries
  },
  async alerts(params: { status?: 'open' | 'resolved' | 'all'; type?: string; from?: string; to?: string; limit?: number } = {}) {
    const { data } = await api.get<VVResponse<AuditAlertsPage>>(`${AUDIT}/alerts`, { params: auditParams(params) })
    return data.data
  },

  // Admin only (VeloxVerse 403 → CRM proxy 502 for anyone else).
  async getSettings() {
    const { data } = await api.get<VVResponse<{ settings: AuditSettings }>>(`${AUDIT}/settings`)
    return data.data.settings
  },
  async updateSettings(body: AuditSettingsUpdate) {
    const { data } = await api.put<VVResponse<{ settings: AuditSettings }>>(`${AUDIT}/settings`, body)
    return data.data.settings
  },
  async recipients() {
    const { data } = await api.get<VVResponse<{ recipients: AlertRecipient[] }>>(`${AUDIT}/alert-recipients`)
    return data.data.recipients
  },
  async createRecipient(body: AlertRecipientInput) {
    const { data } = await api.post<VVResponse<{ recipient: AlertRecipient }>>(`${AUDIT}/alert-recipients`, body)
    return data.data.recipient
  },
  async updateRecipient(id: string, body: AlertRecipientInput) {
    const { data } = await api.put<VVResponse<{ recipient: AlertRecipient }>>(`${AUDIT}/alert-recipients/${encodeURIComponent(id)}`, body)
    return data.data.recipient
  },
  async deleteRecipient(id: string) {
    const { data } = await api.delete<VVResponse<{ deleted: boolean }>>(`${AUDIT}/alert-recipients/${encodeURIComponent(id)}`)
    return data.data
  },
  async testRecipient(id: string) {
    const { data } = await api.post<VVResponse<{ sent: boolean; email: string }>>(`${AUDIT}/alert-recipients/${encodeURIComponent(id)}/test`)
    return data.data
  },
  // ── API logs. Lists never carry bodies; only apiLog(id) does, and VeloxVerse records that read. ──
  async apiLogs(filters: ApiLogFilters, page: { limit?: number; cursor?: string } = {}) {
    const { data } = await api.get<VVResponse<ApiLogListResponse>>(`${AUDIT}/api-logs`, { params: auditParams({ ...filters, ...page }) })
    return data.data
  },
  async apiLog(id: string) {
    const { data } = await api.get<VVResponse<ApiLogDetailResponse>>(`${AUDIT}/api-logs/${encodeURIComponent(id)}`)
    return data.data
  },
  async apiLogTimeline(params: ApiTimelineParams) {
    const { data } = await api.get<VVResponse<ApiTimelineResponse>>(`${AUDIT}/api-logs/timeline`, { params: auditParams(params) })
    return data.data
  },
  async apiLogStats(params: { from?: string; to?: string; direction?: string[] } = {}) {
    const { data } = await api.get<VVResponse<ApiLogStats>>(`${AUDIT}/api-logs/stats`, { params: auditParams(params) })
    return data.data
  },
  /** Admin only. The proxy carries JSON only, so VeloxVerse returns the CSV text and the browser
   * saves it. Metadata only — never bodies. */
  async exportApiLogs(filters: ApiLogFilters): Promise<AuditExportResult> {
    const { data } = await api.get<VVResponse<ApiLogExport>>(`${AUDIT}/api-logs/export.csv`, {
      params: auditParams({ ...filters, format: 'json' }),
    })
    const { filename, csv, rows, truncated } = data.data
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
    return { filename, rows, truncated }
  },

  /** Streams VeloxVerse's own CSV (admin-only, formula-safe, max 10,000 rows) through the CRM
   * proxy and saves it. */
  exportCsv(filters: AuditEventFilters): Promise<AuditExportResult> {
    return downloadVVCsv(`${AUDIT}/export.csv`, auditParams(filters), 'audit-log')
  },
}

// ── Pick & Drop customer emails (ViaTovia inbox → VeloxVerse email drafts) ──
const PD = `${VV}/admin/assist/transfer`
const enc = encodeURIComponent

export const pickdropEmailsService = {
  async listDrafts(params: DraftListParams) {
    const { data } = await api.get<VVResponse<PickdropList<DraftSummary>>>(`${PD}/drafts`, { params })
    return data.data
  },
  async getDraft(id: string) {
    const { data } = await api.get<VVResponse<DraftDetail>>(`${PD}/drafts/${enc(id)}`)
    return data.data
  },
  async editDraft(id: string, edit: DraftEdit) {
    const { data } = await api.patch<VVResponse<DraftDetail>>(`${PD}/drafts/${enc(id)}`, edit)
    return data.data
  },
  async sendDraft(id: string, opts: { confirmCancelled?: boolean } = {}) {
    const { data } = await api.post<VVResponse<DraftDetail>>(`${PD}/drafts/${enc(id)}/send`, opts)
    return data.data
  },
  async resendDraft(id: string, opts: { confirmCancelled?: boolean } = {}) {
    const { data } = await api.post<VVResponse<DraftDetail>>(`${PD}/drafts/${enc(id)}/resend`, opts)
    return data.data
  },
  async discardDraft(id: string, reason: string) {
    const { data } = await api.post<VVResponse<DraftDetail>>(`${PD}/drafts/${enc(id)}/discard`, { reason })
    return data.data
  },
  async listInbox(params: InboxListParams) {
    const { data } = await api.get<VVResponse<PickdropList<InboxSummary>>>(`${PD}/inbox`, { params })
    return data.data
  },
  async getInbox(id: string) {
    const { data } = await api.get<VVResponse<InboxDetail>>(`${PD}/inbox/${enc(id)}`)
    return data.data
  },
  async linkInbox(id: string, orderNo: string) {
    const { data } = await api.post<VVResponse<InboxDetail>>(`${PD}/inbox/${enc(id)}/link`, { orderNo })
    return data.data
  },
  async ignoreInbox(id: string, note?: string) {
    const { data } = await api.post<VVResponse<InboxDetail>>(`${PD}/inbox/${enc(id)}/ignore`, note ? { note } : {})
    return data.data
  },
  /** Saves a ViaTovia PDF. Always a download (never opened inline) — it is untrusted content. */
  async downloadAttachment(inboxId: string, attachment: InboxAttachment) {
    let res
    try {
      res = await api.get<Blob>(`${PD}/inbox/${enc(inboxId)}/attachments/${enc(attachment.id)}`, { responseType: 'blob' })
    } catch (err) {
      // With responseType 'blob' the JSON error body arrives as a Blob — decode it for the toast.
      const r = (err as { response?: { data?: unknown } }).response
      if (r?.data instanceof Blob) {
        try {
          r.data = JSON.parse(await r.data.text())
        } catch {
          /* leave as-is */
        }
      }
      throw err
    }
    // Served as an opaque download so the browser never renders it in this origin.
    const url = URL.createObjectURL(new Blob([res.data], { type: 'application/octet-stream' }))
    const a = document.createElement('a')
    a.href = url
    a.download = attachment.filename || 'voucher.pdf'
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
  async syncInbox() {
    const { data } = await api.post<VVResponse<InboxPollSummary>>(`${PD}/inbox/sync-now`)
    return data.data
  },
  /** A customer email from this ViaTovia email: `transfer_supplier_copy` = the email itself,
   * rebranded; any other key = that template filled from it. Same draft back on a repeat. */
  async createDraftFromInbox(id: string, templateKey: string) {
    const { data } = await api.post<VVResponse<DraftDetail>>(`${PD}/inbox/${enc(id)}/drafts`, { templateKey })
    return data.data
  },
  async createBookingDraft(orderNo: string, templateKey: string) {
    const { data } = await api.post<VVResponse<DraftDetail>>(`${PD}/bookings/${enc(orderNo)}/drafts`, { templateKey })
    return data.data
  },
  async refreshBooking(orderNo: string) {
    const { data } = await api.post<VVResponse<{ booking: BookingSummary; draftsRefreshed: number }>>(
      `${PD}/bookings/${enc(orderNo)}/refresh`
    )
    return data.data
  },
  async bookingTimeline(orderNo: string) {
    const { data } = await api.get<VVResponse<{ orderNo: string; items: TimelineItem[] }>>(
      `${PD}/bookings/${enc(orderNo)}/communications`
    )
    return data.data
  },
}

// ── Email templates (Settings → Email templates) ─────────────────────
const TPL = `${VV}/admin/email-templates`

export const emailTemplatesService = {
  async list() {
    const { data } = await api.get<VVResponse<{ templates: EmailTemplate[]; placeholders: Placeholder[] }>>(`${TPL}`)
    return data.data
  },
  async get(key: string) {
    const { data } = await api.get<VVResponse<EmailTemplate>>(`${TPL}/${enc(key)}`)
    return data.data
  },
  async update(key: string, body: TemplateUpdate) {
    const { data } = await api.put<VVResponse<EmailTemplate>>(`${TPL}/${enc(key)}`, body)
    return data.data
  },
  async preview(key: string, body: { orderNo?: string; subject?: string; bodyHtml?: string }) {
    const { data } = await api.post<VVResponse<TemplatePreview>>(`${TPL}/${enc(key)}/preview`, body)
    return data.data
  },
  async test(key: string, body: { orderNo?: string; subject?: string; bodyHtml?: string }) {
    const { data } = await api.post<VVResponse<{ sentTo: string; subject: string }>>(`${TPL}/${enc(key)}/test`, body)
    return data.data
  },
  async versions(key: string) {
    const { data } = await api.get<VVResponse<EmailTemplateVersion[]>>(`${TPL}/${enc(key)}/versions`)
    return data.data
  },
  async restore(key: string, version: number) {
    const { data } = await api.post<VVResponse<EmailTemplate>>(`${TPL}/${enc(key)}/restore`, { version })
    return data.data
  },
}

// ── Country availability (which services each country can use) ──────
const SA = `${VV}/admin/service-availability`

export const vvAvailabilityService = {
  async overview() {
    const { data } = await api.get<VVResponse<AvailabilityOverview>>(SA)
    return data.data
  },
  /** Service keys contain a dot (velox-assist.pick-drop) — always encoded. */
  async updateRule(serviceKey: string, input: AvailabilityRuleInput) {
    const { data } = await api.put<VVResponse<{ rule: AvailabilityRule }>>(`${SA}/rules/${encodeURIComponent(serviceKey)}`, input)
    return data.data.rule
  },
  /** `null` = a customer whose country can't be told. */
  async preview(country: string | null) {
    const { data } = await api.get<VVResponse<AvailabilityPreview>>(`${SA}/preview`, {
      params: cleanParams({ country: country ?? undefined }),
    })
    return data.data
  },
  async changes(params: AvailabilityChangeParams) {
    const { data } = await api.get<VVResponse<{ changes: AvailabilityChange[] }>>(`${SA}/changes`, { params: cleanParams(params) })
    return data.data.changes
  },
  async getCustomerCountry(userId: string) {
    const { data } = await api.get<VVResponse<CustomerCountry>>(`${SA}/customers/${encodeURIComponent(userId)}/country`)
    return data.data
  },
  /** `country: null` clears it — the IP country applies again. */
  async setCustomerCountry(userId: string, body: { country: string | null; reason?: string }) {
    const { data } = await api.put<VVResponse<CustomerCountry>>(`${SA}/customers/${encodeURIComponent(userId)}/country`, body)
    return data.data
  },
}

// ── eSIM compatible devices ─────────────────────────────────────────
const EC = `${VV}/admin/esim-compatibility`

export const vvEsimDeviceService = {
  async list() {
    const { data } = await api.get<VVResponse<{ guides: EsimDeviceGuide[] }>>(EC)
    return data.data.guides
  },
  async create(input: EsimDeviceGuideInput) {
    const { data } = await api.post<VVResponse<{ guide: EsimDeviceGuide }>>(EC, input)
    return data.data.guide
  },
  async update(id: string, input: EsimDeviceGuideInput) {
    const { data } = await api.put<VVResponse<{ guide: EsimDeviceGuide }>>(`${EC}/${encodeURIComponent(id)}`, input)
    return data.data.guide
  },
  async remove(id: string) {
    await api.delete(`${EC}/${encodeURIComponent(id)}`)
  },
}

// ── Notifications staff send ────────────────────────────────────────
export const vvNotificationService = {
  async audience() {
    const { data } = await api.get<VVResponse<{ customers: number }>>(`${VV}/admin/notifications/audience`)
    return data.data
  },
  async sends(page = 1, limit = 20) {
    const { data } = await api.get<VVResponse<NotificationSendsPage>>(`${VV}/admin/notifications/sends`, { params: { page, limit } })
    return data.data
  },
  async send(input: SendNotificationInput) {
    const { data } = await api.post<VVResponse<{ recipients: number; alreadySent?: boolean }>>(`${VV}/admin/notifications/send`, input)
    return data.data
  },
}
