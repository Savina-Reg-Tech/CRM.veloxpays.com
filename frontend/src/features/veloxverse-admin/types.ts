// ═══════════════════════════════════════════════════════════════════
// VeloxVerse Admin Types
// Ported from VeloxVerse frontend/src/types/*.types.ts
// ═══════════════════════════════════════════════════════════════════

// ── Analytics ───────────────────────────────────────────────────────
// Overview/revenue/popular-packages/customer-spending are true platform-wide aggregates that can
// combine bookings made in several different real currencies, so — unlike a single order/visit's
// own currency — these are now FX-converted server-side into whichever `currency` the admin picks
// (see the currency selector on the Analytics page), not fixed to USD. `fxSkippedCurrencies` lists
// any native currency the FX provider couldn't convert for this request; its amount is excluded
// from the total rather than silently added in unconverted, so a request with skipped currencies
// under-reports slightly instead of mis-reporting.
export interface AnalyticsOverview {
  currency: string
  totalRevenue: number
  totalOrders: number
  activeUsers: number
  activeEsims: number
  esimRevenue: number
  esimOrders: number
  loungeRevenue: number
  loungeBookings: number
  benefitRevenue: number
  benefitBookings: number
  transferRevenue: number
  transferBookings: number
  /** Paid flights plus paid date changes. This and the fields below are absent on an older VeloxVerse. */
  flightRevenue?: number
  flightBookings?: number
  topupRevenue?: number
  topups?: number
  clubRevenue?: number
  clubMemberships?: number
  fxSkippedCurrencies: string[]
}

export interface TimeSeriesPoint {
  date: string
  amount?: number
  count?: number
}

export interface RevenueSeries {
  period: string
  currency: string
  points: { date: string; amount: number }[]
  fxSkippedCurrencies: string[]
}

export interface GrowthSeries {
  period: string
  points: { date: string; count: number }[]
}

export interface PopularPackage {
  packageCode: string
  packageName: string
  count: number
  revenue: number
}

export interface PopularPackagesResult {
  currency: string
  packages: PopularPackage[]
  fxSkippedCurrencies: string[]
}

export type ActivityDirection = 'credit' | 'debit'
/** Known recent-activity types. VeloxVerse may add more — render an unknown one as its raw string
 * (see activityTypeLabel), never assume this list is complete. */
export type KnownActivityType = 'ESIM' | 'ESIM_TOPUP' | 'CLUB' | 'LOUNGE' | 'BENEFIT' | 'TRANSFER' | 'FLIGHT' | 'FLIGHT_CHANGE' | 'REFUND'
// `string & {}` keeps autocomplete for the known values while still admitting new ones.
export type ActivityType = KnownActivityType | (string & {})

export interface RecentActivity {
  orderNo: string
  type: ActivityType
  description: string
  amountUsd: number
  /** Real currency `amountUsd` is charged/refunded in — "Usd" in that field's name is legacy,
   * not a guarantee; each row can be a different real currency. */
  currency: string
  direction?: ActivityDirection
  status: string
  createdAt: string
  customer: { name: string; email: string } | null
  /** What Mint actually moved on the card for this row (AUD, major units) — on a REFUND row, the
   * AUD refunded. `null` = no AUD amount (credit / points / VeloxClub, or before AUD charging). */
  cardChargeAmount?: number | null
  cardChargeCurrency?: string | null
}

/** One page of the recent-activity feed, newest first. Pass `nextBefore` back verbatim as `before`
 * for the next (older) page; `null` = no older entries. A page's length says nothing about the end. */
export interface RecentActivityPage {
  orders: RecentActivity[]
  nextBefore: string | null
}

export interface OrderStats {
  total: number
  byStatus: Record<string, number>
}

export interface CustomerSpending {
  userId: string
  name: string
  email: string
  totalSpend: number
  esimSpend: number
  loungeSpend: number
  benefitSpend: number
  /** Flights and their date changes. */
  travelSpend: number
  transferSpend: number
  /** VeloxClub — absent on an older VeloxVerse. */
  clubSpend?: number
  /** What the customer actually paid in each currency, unconverted (the *Spend fields above are
   * FX-converted into CustomerSpendingResult.currency for ranking). Absent on older VeloxVerse builds. */
  nativeSpend?: { currency: string; amount: number }[]
  /** Real AUD collected on the card for this customer's fulfilled orders — not a conversion of
   * the *Spend fields above. Absent on older VeloxVerse builds. */
  cardCharged?: number | null
  cardChargeCurrency?: string | null
  orderCount: number
}

export interface CustomerSpendingResult {
  currency: string
  customers: CustomerSpending[]
  fxSkippedCurrencies: string[]
}

// The real AUD collected through Mint (GET /admin/analytics/card-charges) — summed from what was
// actually charged, so it should match the Mint merchant portal. Distinct from `?currency=AUD` on
// the aggregates above, which is an estimate at today's rate.
export type CardChargePeriod = '7d' | '30d' | '90d' | '12m' | 'all'

export type CardChargeService =
  | 'ESIM_ORDER'
  | 'ESIM_TOPUP'
  | 'LOUNGE_VISIT'
  | 'TRANSFER'
  | 'CLUB_MEMBERSHIP'
  | 'FLIGHT_BOOKING'
  | 'FLIGHT_CHANGE'
  | (string & {})

export interface CardChargesByService {
  service: CardChargeService
  charged: number
  refunded: number
  net: number
  paymentCount: number
  refundCount: number
  /** Promo-code discounts in AUD at each payment's own charge rate — absent on older VeloxVerse. */
  promoDiscount?: number
  promoOrderCount?: number
}

export interface CardCharges {
  currency: string
  period: string
  charged: number
  refunded: number
  net: number
  paymentCount: number
  refundCount: number
  byService: CardChargesByService[]
  /** Older payments/refunds with no AUD amount — NOT in the totals above. */
  paymentsWithoutAud: number
  refundsWithoutAud: number
  /** The window VeloxVerse applied (ISO; null = open end). Absent on a VeloxVerse without
   * `from` / `to` support — see `honoursWindow`. */
  range?: { from: string | null; to: string | null }
  promoDiscount?: number
  promoOrderCount?: number
  /** Promo payments with no AUD rate (wallet-only / pre-AUD) — NOT in `promoDiscount`. */
  promoWithoutAud?: number
}

// Finding #397 (CRM dual-amount generalization) — the same "Original Price (native) / FX Rate /
// Customer Price (converted)" shape already used on the VeloxVerse Invoice Details view (#396),
// now shared by the CRM's eSIM and Lounge/Benefit admin detail views. Null on both when the
// booking's payment has no linked PriceQuote (pre-#392 booking, or fully covered by wallet/club
// redemption) — the plain single-currency fields elsewhere on the object are unaffected either way.
export interface AdminNativePrice {
  nativeAmountCents: number
  nativeCurrency: string
  convertedAmountCents: number
  paymentCurrency: string
  fxRate: number
  fxRateFetchedAt: string
  fxProvider: string
}

// ── eSIM Orders ─────────────────────────────────────────────────────
import type { RefundState } from './refundOutcome'

export interface VVPagination {
  page: number
  totalPages: number
  total: number
  limit: number
}

export interface AdminOrderRow {
  orderNo: string
  userId?: string
  packageCode?: string
  packageName?: string
  quantity: number
  status: string
  costUsd: number | null
  sellingPriceUsd: number | null
  profitUsd?: number | null
  /** The real currency cost/sellingPrice/profit are denominated in — despite the "Usd" field
   * suffix (kept for API back-compat), these are NOT always USD. Always read this field. */
  currency?: string
  /** True when cost couldn't be converted into `currency` (FX unavailable) and is shown in its
   * native USD instead — an approximation flag, not a currency mismatch. */
  costCurrencyFallback?: boolean
  /** false = never paid / never placed with eSIM Access (checkout opened and closed, card
   * declined…): there was no cost, no sale and no profit, so those three are not real amounts.
   * Absent on older VeloxVerse builds — then treat the row as before. */
  paid?: boolean
  /** The price the customer was SHOWN, in `currency` ("Usd" suffix is legacy). */
  quotedPriceUsd?: number | null
  iccid?: string
  esimStatus?: string
  smdpStatus?: string
  paymentMethod?: string
  invoiceNo?: string | null
  createdAt: string
  /** AUD the card was really charged. Not sent by VeloxVerse's eSIM list today — read if present. */
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
}

// Matches VeloxVerse's adminOrderService.buildAdminOrderDetail (presentOrder() base +
// admin-only/live-provider fields). There is NO `customer` field on this object — only
// `userId` — so the CRM enriches the "Customer" card via a separate vvUsersService.get(userId)
// call rather than assuming the eSIM endpoint returns customer info.
export interface AdminOrderDetail {
  orderNo: string
  status: string
  packageCode?: string
  packageName?: string
  locationCode?: string
  quantity: number
  currency?: string
  userId?: string
  esimTranNo?: string
  providerOrderNo?: string
  invoiceNo?: string | null
  iccid: string
  imsi?: string
  eid?: string
  msisdn?: string
  activationCode?: string
  shortUrl?: string
  apn?: string
  pin?: string
  qrCodeUrl?: string
  smdpStatus?: string
  esimStatus?: string
  smsStatus?: string
  activatedAt?: string
  profileExpiresAt?: string
  costUsd: number | null
  sellingPriceUsd: number | null
  profitUsd?: number | null
  costCurrencyFallback?: boolean
  /** See AdminOrderRow.paid / quotedPriceUsd. */
  paid?: boolean
  quotedPriceUsd?: number | null
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
  paymentMethod: string
  totalVolume?: number
  /** Bytes used so far, straight from adminOrderService.buildAdminOrderDetail's `dataUsage` —
   * was already returned by the backend but not previously in this type or rendered anywhere. */
  dataUsage?: number
  /** 0-100, pre-computed server-side by buildAdminOrderDetail (null when no live provider profile
   * was available for this query, e.g. still provisioning). */
  dataUsagePercent?: number | null
  remainingVolumeGB?: number | null
  totalDuration?: number
  durationUnit?: string
  /** The customer device this eSIM was installed on, if any — matches an id in
   * VVAdminUserDetail.devices (fetched separately; the order endpoint only has the raw id). */
  deviceId?: string | null
  /** #397 — see AdminNativePrice's docblock. Detail-only (not on AdminOrderRow), matching the
   * existing Transfer CRM precedent of showing dual amounts only in the expanded/detail view. */
  nativePrice?: AdminNativePrice | null
  createdAt: string
  packages: { code: string | null; name: string | null; location: string | null; volume: number | null; duration: number | null }[]
}

// ── Lounge ───────────────────────────────────────────────────────────
export type LoungeVisitStatus = 'confirmed' | 'completed' | 'cancelled' | 'no_show' | 'pending_confirmation'

/** `lounge` = LNG- orders, `benefit` = BNF- orders (Dining / Fast Track / Fitness). */
export type LoungeBookingTypeFilter = 'lounge' | 'benefit' | 'all'
export type LoungeResourceType = 'FAST_TRACK' | 'DINING' | 'FITNESS'

/** VeloxVerse account behind a lounge/benefit booking (admin visits endpoints). */
export interface LoungeCustomer {
  id: string
  name: string | null
  email: string | null
  role: string | null
  isGuest: boolean
  isVerified: boolean
  isActive: boolean
  preferredCurrency: string | null
  registeredAt: string | null
}

export interface LoungeVoucher {
  code?: string | null
  voucherCode?: string | null
  /** e.g. QR / BARCODE / CODE — decides how the voucher is rendered. */
  voucherType?: string | null
  type?: string | null
  status?: string | number | null
  passengerName?: string | null
  name?: string | null
  url?: string | null
  [key: string]: unknown
}

export interface LoungeWalkinPass {
  ePassId: string | null
  /** Visits on the pass (one per person). */
  usages: number | null
  /** UTC ISO — display in the lounge's local time using `timeZone`. */
  validFrom: string | null
  validUntil: string | null
  timeZone: string | null
  scope: { resourceIds?: string[]; iata?: string[] } | null
  /** Set when the pass expired unused. */
  expiredAt: string | null
  /** 2 = used, 3 = reversed by lounge staff. */
  scans: { status: 2 | 3 | number; usageDate: string }[] | null
}

/**
 * One row of `GET /lounge/admin/visits` — everything the customer's "My Bookings" has plus
 * `customer`, `paymentStatus` and `dragonpassOrderIds`.
 */
export interface LoungeVisit {
  id: string
  orderId?: string | null
  loungeName: string | null
  loungeId?: string | null
  airportCode: string | null
  visitDate: string | null
  visitTime?: string | null
  status: LoungeVisitStatus
  /** Cents, in `currency`. */
  totalCost: number
  /** Real charged currency for `totalCost` — falls back to 'USD' for bookings from before this
   * was tracked. Never assume USD from the absence of a `$` sign upstream. */
  currency: string
  /** null = lounge. */
  resourceType?: LoungeResourceType | string | null
  bookingType?: 'WALK_IN' | 'PREBOOK' | null
  guestCount: number
  adults?: number | null
  children?: number | null
  infants?: number | null
  infantsFree?: boolean | null
  contactName?: string | null
  contactEmail?: string | null
  contactPhone?: string | null
  contactCallingCode?: string | null
  flightNumber?: string | null
  isRefundable?: boolean
  cancellable?: boolean | null
  cancellationHoursBefore?: number | null
  cancellationPolicy?: string | null
  epassCode?: string | null
  qrCode?: string | null
  vouchers?: LoungeVoucher[] | null
  /** Lounge IANA zone — visit & cancellation times are lounge-local. */
  timeZone?: string | null
  walkinPass?: LoungeWalkinPass | null
  createdAt: string
  customer?: LoungeCustomer | null
  paymentStatus?: {
    status: string
    amountCents: number
    currency: string
    /** AUD cents Mint charged. Not sent on the lounge list today — read if present. */
    chargeAmountCents?: number | null
    chargeCurrency?: string | null
  } | null
  dragonpassOrderIds?: string[]
}

export interface AdminLoungeMembership {
  id: string
  userId: string
  tier: string
  visitsRemaining: number
  status: string
  validTo: string
  createdAt: string
  user: { name: string; email: string }
}

export interface LoungeStats {
  totalRevenueCents: number
  activeMemberships: number
  upcomingVisits: number
  cancelledVisits: number
}

export type CatalogueServiceType = 'LOUNGE' | 'FAST_TRACK' | 'DINING' | 'FITNESS'

/**
 * One venue of `GET /lounge/admin/catalogue` — VeloxVerse's stored copy of the DragonPass
 * catalogue (what exists, not who booked). null = not known.
 */
export interface CatalogueVenue {
  venueId: string
  type: CatalogueServiceType
  name: string
  /** Can be a rail station code such as "013". */
  airportCode: string | null
  airportName: string | null
  city: string | null
  countryCode: string | null
  countryName: string | null
  terminal: string | null
  area: string | null
  directions: string | null
  /** closed = temporarily closed / under maintenance. */
  status: 'available' | 'closed'
  openStatus: 'OPEN' | 'CLOSED' | 'UNKNOWN'
  timeZone: string | null
  /** Venue local time, Monday first. */
  openingHours: { day: string; hours: string }[]
  booking: {
    prebook: boolean | null
    /** null = not known yet, or not a lounge. */
    walkIn: boolean | null
    minNoticeHours: number | null
    maxGuestsPerBooking: number | null
    /** DragonPass rules, not a refund promise. */
    cancellable: boolean | null
    cancelNoticeHours: number | null
  }
  maxStayMinutes: number | null
  childPolicy: string | null
  /** DragonPass's listed price, before VeloxVerse margin — never the customer price. */
  supplierPrice: { amountCents: number; currency: string; prebookingFeeCents: number | null } | null
  lastSyncedAt: string | null
}

/** Catalogue filters shared by the list and the CSV export. Blank = not filtered. */
export interface LoungeCatalogueFilters {
  type: CatalogueServiceType | 'ALL'
  search: string
  /** 2-letter code. */
  country: string
  airport: string
  /** Lounges only. */
  booking: '' | 'prebook' | 'walk_in_only'
  status: '' | 'available' | 'closed'
  openNow: boolean
}

export interface LoungeCataloguePage {
  venues: CatalogueVenue[]
  pagination: VVPagination
  /** Newest catalogue refresh (ISO UTC). */
  lastSyncedAt: string | null
}

export interface CatalogueCountry {
  code: string
  name: string
  count: number
}

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  totalPages: number
}

export interface LoungePayment {
  id: string
  status: string
  provider: string | null
  /** Mint purchase reference. */
  providerReference: string | null
  invoiceNumber: string | null
  currency: string
  /** Card portion, in the customer's currency. */
  amountCents: number
  /** What Mint actually charged (AUD cents). `null` = no AUD amount (before AUD charging). */
  chargeAmountCents?: number | null
  chargeCurrency?: string | null
  /** AUD per 1 unit of `currency`, locked at checkout. */
  fxRate?: number | null
  fxRateAt?: string | null
  creditAppliedCents: number | null
  pointsAppliedCents: number | null
  pointsRedeemed: number | null
  clubDiscountCents: number | null
  promoDiscountCents: number | null
  promoCode: string | null
  card: {
    brand: string | null
    /** Masked, e.g. 424242******4242 */
    number: string | null
    holderName: string | null
    country: string | null
    funding: string | null
  } | null
  chargeAttemptedAt: string | null
  chargeResponse: { code: string | number | null; message: string | null } | null
  refund: {
    /** Mint's raw figure in DOLLARS, not cents — do not display; kept for old VeloxVerse builds. */
    amount: number | null
    /** Refunded to the card, in cents of `currency`. Absent on older VeloxVerse builds. */
    amountCents?: number | null
    /** Card refunds are always AUD. */
    currency: string | null
    /** 'APPROVED' | 'DECLINED' | 'FAILED' */
    status: string | null
    reference: string | null
    /** ISO 8601 UTC. Older builds sent Mint's UTC time with no zone. */
    at: string | null
    /** Flexible booking fee kept (never refunded), in cents of payment.currency; 0 if none. */
    feeWithheldCents?: number
  } | null
  createdAt: string
  updatedAt: string
}

export interface LoungeDragonpass {
  orderIds: string[]
  reference: string | null
  epassId: string | null
  epassIds: string[] | null
  epassCode: string | null
  epassIssued: boolean | null
  epassLocal: boolean | null
  /** true = time-slot prebooking, false = walk-in / ePass only. */
  prebooked: boolean
  lastStatus: string | number | null
  lastStatusChangedDates: unknown
  lastWalkinStatus: string | number | null
  location: unknown
  vouchers: LoungeVoucher[] | null
  fitnessVouchers: unknown
}

export interface LoungeVisitDetail extends LoungeVisit {
  customer: LoungeCustomer | null
  /** null for old wallet bookings — then see `walletTransactionId`. */
  payment: LoungePayment | null
  walletTransactionId: string | null
  paymentMethod: string | null
  dragonpass: LoungeDragonpass | null
  walkinPass: LoungeWalkinPass | null
  timeZone: string | null
  club: { applied: boolean; benefitKey: string | null; claimId: string | null } | null
  dining: {
    cuisineType: string | null
    offerType: string | null
    offerLabel: string | null
    setMealItems: unknown
    couponValue: number | string | null
    couponValueCents: number | null
    couponCurrency: string | null
    discount: number | string | null
  } | null
  emails: { confirmationSentAt: string | null; pendingConfirmationEmail: unknown } | null
  /** INTERNAL — never show to customers. */
  breakdown: {
    baseCents: number
    marginCents: number
    surgeCents: number
    promoDiscountCents: number
    refundFeeCents: number
    totalCents: number
    currency: string
  }
  /** #397 — see AdminNativePrice's docblock. Covers Lounge, Dining, Fast Track and Fitness since
   * they all share this same visit detail endpoint. */
  nativePrice?: AdminNativePrice | null
  pricePerVisitCents: number | null
  pricePerGuestCents: number | null
  refundableCents: number
  surgeApplied: boolean
  cancelledAt: string | null
  cancelledBy: string | null
  bookedAt: string | null
  passengers: { name: string; type: string }[] | null
  /** Full stored booking record for support (DragonPass tokens removed). */
  metadata: Record<string, unknown> | null
}

// ── Transfers (VeloxAssist Pick & Drop) ───────────────────────────────
export type TransferBookingStatus = 'PENDING' | 'CONFIRMED' | 'APPROVED' | 'COMPLETED' | 'CANCELLED' | 'FAILED'

// Matches VeloxVerse's transferService.listAll() → presentBooking(b) + { customer }. There is
// no separate "detail" endpoint for admin — this row already carries everything (route, driver,
// traveler counts, pricing) needed for a full detail view, so "View more" just expands this
// same object rather than making another request.
export interface AdminTransferBooking {
  id: string
  orderNo: string
  reservationNo?: string | null
  searchId?: string | null
  pickupType?: string
  pickupName?: string | null
  dropoffType?: string
  dropoffName?: string | null
  flightArrival?: string
  flightNumber?: string | null
  vehicleId?: string | null
  vehicleSegment?: string | null
  vehicleMake?: string | null
  vehicleModel?: string | null
  vehicleImage?: string | null
  maxPassengers?: number | null
  adults: number
  children: number
  infants: number
  suitcases: number
  smallBags: number
  basePriceCents: number | null
  salePriceCents: number | null
  currency: string
  /** The currency `basePriceCents` (the native ViaTovia vehicle cost) is actually denominated
   * in — NOT necessarily `currency`, which is the frozen payment currency `salePriceCents` was
   * charged in. Falls back to `currency` for bookings that predate this field. */
  nativeCurrency: string
  distanceKm?: number | null
  status: TransferBookingStatus
  cancellationReason?: string | null
  /** Populated once ViaTovia assigns a driver — typically after status reaches APPROVED. */
  driverName?: string | null
  driverPhone?: string | null
  driverVehiclePlate?: string | null
  /** Admin-only enrichment (transferService.listAll) — the linked Payment row's provider/status,
   * looked up separately since TransferBooking itself has no paymentMethod column (unlike
   * EsimOrder). null means no direct-charge Payment row was found for this booking (e.g. fully
   * covered by wallet credit or a club benefit redemption). */
  paymentMethod?: string | null
  paymentStatus?: string | null
  /** true = paid, but ViaTovia never confirmed the ride and there is no reservation number, so
   * nobody knows whether a ride exists. Staff must check the ViaTovia panel and either link
   * the reservation or confirm there is none before cancelling. */
  confirmationUnknown?: boolean
  /** AUD the card was really charged. Not sent by VeloxVerse's transfer list today — read if present. */
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
  createdAt: string
  customer: { id: string; name: string; email: string } | null
}

export interface TransferCancelReason {
  id: number
  label: string
}

export interface TransferCancelResult extends AdminTransferBooking {
  /** Cents in the booking's currency; 0 when refundState is "failed" or null. */
  refundedCents: number
  /** How the refund really ended. Absent on older VeloxVerse builds. */
  refundState?: RefundState
}

/** Response of the admin eSIM cancel / refund action. */
export interface EsimCancelResult {
  orderNo: string
  status: string
  supplierOperation?: string
  /** true only when refundState is "refunded" or "pending" — never a reason to show "Refunded". */
  refunded: boolean
  /** How the refund really ended. Absent on older VeloxVerse builds. */
  refundState?: RefundState
  /** What the customer actually paid (card + credit), major units, in the payment's currency —
   * 0 when refundState is "failed" or null. */
  refundAmount: number
  /** true = nothing was done this time: the payment was already refunded (refundState and
   * refundAmount describe that earlier refund) or there was nothing to refund. Not an error. */
  alreadyProcessed?: boolean
}

// ── Promo Codes ─────────────────────────────────────────────────────
export type PromoDiscountType = 'FIXED' | 'PERCENTAGE'

/** Per-currency overrides of a promo's money fields, in cents OF THAT CURRENCY. A missing value
 * means the backend converts the USD base amount at the live FX rate. */
export interface PromoCurrencyAmount {
  minPurchaseCents?: number | null
  /** FIXED codes — the discount itself. */
  discountCents?: number | null
  /** PERCENTAGE codes — the cap on the discount. */
  maxDiscountCents?: number | null
}

export interface PromoCode {
  id: string
  code: string
  description?: string | null
  discountType: PromoDiscountType
  /** FIXED: USD cents. PERCENTAGE: basis points (20% = 2000). */
  discountValue: number
  /** USD cents — the base for any currency without its own override. */
  minPurchaseCents?: number
  maxDiscountCents?: number | null
  applicableServices: string[]
  currencyAmounts?: Record<string, PromoCurrencyAmount>
  maxUses?: number | null
  maxUsesPerUser?: number | null
  /** What the VeloxVerse backend returns (`promo_codes.current_uses`). */
  currentUses?: number
  /** @deprecated legacy name — the backend returns `currentUses`. */
  usageCount?: number
  isActive: boolean
  startsAt?: string | null
  expiresAt?: string | null
  createdAt: string
  updatedAt?: string
}

/** Services a promo usage can belong to. WALLET = the old "redeem to wallet credit" flow (USD). */
export type PromoUsageService = 'LOUNGE' | 'BENEFIT' | 'ESIM' | 'TRANSFER' | 'CLUB' | 'FLIGHT' | 'WALLET'
export type PromoUsageStatus = 'USED' | 'REFUNDED' | 'PROCESSING' | 'FAILED'

/** Per-currency usage totals — every amount is cents OF `currency`; never summed across currencies. */
export interface PromoCurrencyStats {
  currency: string
  uses: number
  discountCents: number
  /** Gross order value before the promo. */
  orderValueCents: number
  /** What customers actually paid (card + credit). */
  chargedCents: number
}

/** `GET /admin/promo-codes/:id/stats`. Only completed orders + wallet redemptions count as uses. */
export interface PromoCodeStats {
  code: string
  totals: { uses: number; uniqueUsers: number; refunded: number }
  /** Sorted by uses, most-used first. */
  byCurrency: PromoCurrencyStats[]
  byService: Array<{ service: PromoUsageService; uses: number }>
  /** Approximate FX conversion of all discounts to USD — display only, labelled "≈". */
  approxUsd: { discountCents: number; skippedCurrencies: string[] } | null
  firstUsedAt: string | null
  lastUsedAt: string | null
}

export interface PromoUsageRow {
  /** Payment id (or usage id for wallet redemptions). */
  id: string
  usedAt: string
  customer: { id: string; name: string | null; email: string }
  service: PromoUsageService
  serviceLabel: string
  description: string
  invoiceNumber: string | null
  paymentId: string | null
  /** The currency the customer paid in — every amount on the row is in it. */
  currency: string
  orderValueCents: number
  discountCents: number
  chargedCents: number
  creditAppliedCents: number
  pointsAppliedCents: number
  status: PromoUsageStatus
  refund: { amountCents: number; currency: string; refundedAt: string } | null
}

export interface PromoUsagesPage {
  code: string
  usages: PromoUsageRow[]
  pagination: VVPagination
}

export interface PromoUsageFilters {
  page?: number
  limit?: number
  currency?: string
  service?: PromoUsageService
  status?: 'used' | 'refunded' | 'all'
  from?: string
  to?: string
  search?: string
}

export interface CreatePromoCodeInput {
  code: string
  description?: string | null
  discountType: PromoDiscountType
  discountValue: number
  minPurchaseCents?: number
  maxDiscountCents?: number | null
  applicableServices: string[]
  currencyAmounts?: Record<string, PromoCurrencyAmount>
  maxUses?: number | null
  maxUsesPerUser?: number | null
  isActive?: boolean
  /** ISO instants. FLIGHT codes need both, the end after the start. */
  startsAt?: string | null
  expiresAt?: string | null
}

// ── Pricing Rules ───────────────────────────────────────────────────
export type VVServiceType = 'ALL' | 'LOUNGE' | 'DINING' | 'FAST_TRACK' | 'FITNESS' | 'TRANSFER' | 'FLIGHT' | 'HOTEL' | 'CAR_RENTAL' | 'ESIM'
export type VVRuleType = 'PROFIT_MARGIN' | 'SURGE_PRICING' | 'REFUND_PROTECTION' | 'FLIGHT_MARGIN' | 'FLIGHT_FLEXI' | 'FLIGHT_CARDS' | 'FLIGHT_REFUND_POLICY'
export type VVRuleStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'

export interface PricingRule {
  id: string
  serviceType: VVServiceType
  ruleType: VVRuleType
  config: Record<string, unknown>
  currency: string
  isActive: boolean
  priority: number
  status: VVRuleStatus
  effectiveFrom?: string
  effectiveTo?: string
  createdById?: string
  createdByEmail?: string
  updatedById?: string
  updatedByEmail?: string
  createdAt: string
  updatedAt: string
}

// Flights only (`serviceType: 'FLIGHT'`). Amounts are always AUD cents.
export type FareTier = 'VV_SPECIAL' | 'SAVER' | 'FLEXI'
/** Domestic = both airports in the same country, whichever country that is. */
export type FlightTrip = 'DOMESTIC' | 'INTERNATIONAL' | 'ANY'
export type FlightCabin = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST'
/** Velox's own charges on a cancellation — A: all refunded, B: margin refunded, Flexi add-on kept, C: both kept. */
export type FlightRefundOption = 'A' | 'B' | 'C'

/** Which flights a rule is for. A condition left out means "any". */
export interface FlightRuleConditions {
  trip?: FlightTrip
  /** Airline codes or TravelFusion supplier names. */
  airlines?: string[]
  cabins?: FlightCabin[]
  /** A route matches in both directions. */
  origin?: string
  destination?: string
  /** Departure countries, ISO-2. */
  countries?: string[]
}

/** `config` of a FLIGHT_MARGIN rule. */
export interface FlightMarginConfig extends FlightRuleConditions {
  tier: FareTier
  type: 'PERCENT' | 'FIXED'
  /** PERCENT: 0–100, of the airline fare (not bags, seats or meals). */
  percent?: number
  /** FIXED: whole AUD cents per passenger. */
  amountCents?: number
  countInfants?: boolean
  perDirection?: boolean
  trip: FlightTrip
}

export type FlexiExtra = 'seat' | 'meal' | 'baggage'

/** `config` of a FLIGHT_FLEXI rule. Amounts are only there when Flexi is sold. */
export interface FlightFlexiConfig extends FlightRuleConditions {
  /** false = Flexi is not sold where this rule applies. */
  available: boolean
  /** AUD cents. */
  addOnCents?: number
  /** PASSENGER = adults + children, once per trip. */
  per?: 'PASSENGER' | 'BOOKING'
  /** What Velox pays for. */
  free?: FlexiExtra[]
  /** Share of the airline's cancellation fee Velox pays. */
  cancelPercent?: number
  /** Share of the airline's date change fee Velox pays, never of a dearer fare. */
  changePercent?: number
  /** Most Velox pays per booking, everything together. */
  capCents?: number
}

/** The Flexi deal on one flight, AUD cents for the whole booking. */
export interface FlexiTerms {
  ruleId: string
  addOnCents: number
  free: FlexiExtra[]
  cancelPercent: number
  /** 0 while date changes are switched off in VeloxVerse; missing on older bookings. */
  changePercent?: number
  capCents: number
}

/** One of our fare cards. Plain text, shown to customers. */
export interface FlightCardContent {
  /** Decides the margin rule; each tier at most once. */
  tier: FareTier
  name: string
  enabled: boolean
  badge?: string
  description?: string
  bullets?: string[]
  /** VV_SPECIAL only: show the Saver total struck through. */
  strikeThrough?: boolean
}

/** `config` of a FLIGHT_CARDS rule. */
export interface FlightCardsConfig {
  /** Our cards, or the airline's own fares. */
  mode: 'VELOX' | 'AIRLINE'
  /** Left out = all airlines. */
  airlines?: string[]
  /** In display order. Left out on a named-airline rule = the all-airlines rule's cards. */
  cards?: FlightCardContent[]
}

export interface FlightMarginPreviewInput {
  origin: string
  destination: string
  cabinClass?: FlightCabin
  airlineCode?: string
  tier?: FareTier
  fareCents: number
  adults?: number
  children?: number
  infants?: number
  roundTrip?: boolean
  /** Try this rule as if it were published. */
  ruleId?: string
}

export interface FlightMarginPreview {
  trip: 'DOMESTIC' | 'INTERNATIONAL'
  tier: FareTier
  currency: string
  fareCents: number
  marginCents: number
  /** The Flexi add-on, inside `totalCents`. Missing on an older VeloxVerse. */
  addOnCents?: number
  totalCents: number
  /** The rule that applied; null = no margin. */
  ruleId: string | null
  rule: (FlightMarginConfig & { id: string }) | null
  /** Only when `ruleId` was sent. */
  previewedRuleApplies?: boolean
  refundOption: FlightRefundOption
  /** null = no cards for this airline: one result per fare. Missing on an older VeloxVerse. */
  /** null = Flexi is not sold on this flight. */
  flexi?: FlexiTerms | null
  cardMode?: FlightCardsConfig['mode'] | null
  /** Enabled cards only, AUD. */
  cards?: Array<FlightCardContent & { marginCents: number; addOnCents?: number; totalCents: number }>
}

export interface PricingAuditEntry {
  id: string
  ruleId: string
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGE' | 'DELETED'
  oldConfig?: Record<string, unknown>
  newConfig?: Record<string, unknown>
  oldStatus?: string
  newStatus?: string
  changedById?: string
  changedByEmail?: string
  changeReason?: string
  createdAt: string
}

// ── Users ───────────────────────────────────────────────────────────
export type VVUserRole = 'SUPER_ADMIN' | 'ADMIN' | 'SUPPORT' | 'USER' | 'GUEST'

export interface VVAdminUser {
  id: string
  firstName: string | null
  lastName: string | null
  fullName: string | null
  email: string
  role: VVUserRole
  isActive: boolean
  /** true only when an ADMIN blocked the account — not the same as inactive (an idle or
   * unverified guest is inactive too). Always set by vvUsersService (false when absent). */
  isBlocked?: boolean
  /** When it was blocked (ISO date), else null. */
  blockedAt?: string | null
  isVerified: boolean
  createdAt: string
  guestExpiresAt?: string | null
  /** The customer's own profile picture: 'CUSTOM' = uploaded photo at `avatarUrl` (already a
   * browser-fetchable URL), 'PRESET' = illustration `avatarId`. Absent on older VeloxVerse builds. */
  avatarType?: 'PRESET' | 'CUSTOM'
  avatarId?: string | null
  avatarUrl?: string | null
  /** Account country (ISO-2 + name) — only when VeloxVerse's admin user list sends it. */
  countryCode?: string | null
  country?: string | null
}

export interface VVAdminUsersPage {
  users: VVAdminUser[]
  pagination: VVPagination
}

export interface VVAdminUserDetail {
  user: VVAdminUser
  /** Matches `presentOrder()` in veloxverse's order.service.ts — `priceUsd` (major units,
   * "Usd" is legacy naming) paired with the order's real `currency`, NOT a `sellingPrice`
   * field (that name doesn't exist on the actual API response). */
  orders: { orderNo: string; packageName: string; status: string; priceUsd: number | null; currency: string; createdAt?: string }[]
  devices: { id: string; name: string; brand?: string; model?: string; deviceType: string; esimCompatible?: boolean }[]
}

// ── Support ─────────────────────────────────────────────────────────
export type VVSupportStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED'
export type VVSupportPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
export type VVSupportCategory = 'BILLING' | 'TECHNICAL' | 'ACCOUNT' | 'ESIM' | 'OTHER'

export interface VVSupportTicket {
  id: string
  caseId: string
  subject: string
  category: VVSupportCategory
  priority: VVSupportPriority
  status: VVSupportStatus
  userId: string
  customer: { name: string; email: string }
  messages: VVSupportMessage[]
  createdAt: string
  updatedAt: string
}

export interface VVSupportMessage {
  id: string
  ticketId: string
  senderId: string
  senderRole: 'USER' | 'ADMIN'
  message: string
  createdAt: string
}

export interface VVSupportStatistics {
  total: number
  open: number
  inProgress: number
  resolved: number
  closed: number
}

export interface VVAdminTicketFilters {
  status?: VVSupportStatus
  priority?: VVSupportPriority
  category?: VVSupportCategory
  /** Case ID, subject, or the customer's email / name. */
  search?: string
  /** Ticket created-at range as ISO instants (`to` exclusive) — see `rangeParams`. */
  from?: string
  to?: string
}

export interface VVAdminSearchResult {
  id: string
  caseId: string | null
  /** VeloxVerse may add more — an unknown one shows as sent. */
  type: 'TICKET' | 'ESIM' | 'LOUNGE' | 'BENEFIT' | 'TRANSFER' | 'FLIGHT' | (string & {})
  title: string
  status: string
}

// ── Points System ──────────────────────────────────────────────────

export type PointsTransactionType = 'EARN' | 'REDEEM' | 'EXPIRE' | 'ADMIN_CREDIT' | 'ADMIN_DEBIT' | 'REFERRAL'
export type PointsServiceType = 'LOUNGE' | 'ESIM' | 'FLIGHT' | 'HOTEL' | 'TRANSFER' | 'INSURANCE' | 'MONEY_TRANSFER' | 'TUITION' | 'UTILITY' | 'REFERRAL'

/**
 * One row of the (service, currency) earning-rules matrix — `pointsPerUnit` is a direct,
 * admin-set points count per 1 unit of `currency` (e.g. LOUNGE+USD -> 5 pts per $1, LOUNGE+INR ->
 * a separately configured rate per ₹1), NOT a monetary rate converted via live FX, mirroring the
 * same design as `ReferralPointsConfigRow` below. REFERRAL never appears in this list — its
 * historical single-currency row is legacy/unused since Refer & Earn moved to
 * `ReferralPointsConfigRow` (filtered server-side).
 */
export interface PointsConfigRow {
  id: string
  /** A built-in `PointsServiceType`, or a service key an admin created (e.g. `CAR_RENTAL`). */
  serviceType: string
  currency: string
  /** May be fractional (up to 4 dp), e.g. 0.1 pts per ₹1. */
  pointsPerUnit: number
  /** Computed by VeloxVerse: pointsPerUnit ÷ pointsPerUnitRedeem[currency] × 100, before the club
   * multiplier. null when the currency has no redemption rate (redemption off). */
  percentBack: number | null
  /** False = rates are set but no booking flow awards points for this service yet. */
  earningConnected?: boolean
  isActive: boolean
  description: string | null
  version: number
  updatedBy?: string | null
  updatedAt: string
}

/**
 * Refer & Earn per-currency points config — the CRM-managed source of truth VeloxVerse's
 * `points-referral.service.ts#awardReferralPoints` reads at award time. One row per supported
 * preferred currency; `referrerPoints`/`refereePoints` are direct, admin-set point counts (not a
 * monetary amount converted via a live FX rate), so the reward's value can never drift day to day.
 */
export interface CreatePointsServiceInput {
  /** UPPER_SNAKE_CASE key, e.g. `CAR_RENTAL`. */
  serviceType: string
  /** Points per USD 1; other currencies are scaled to the same % back by VeloxVerse. */
  usdPointsPerUnit: number
  description?: string | null
  /** Active rows are shown to customers in "how you earn". */
  isActive?: boolean
}

export interface ReferralPointsConfigRow {
  id: string
  currency: string
  referrerPoints: number
  refereePoints: number
  isActive: boolean
  version: number
  updatedBy?: string | null
  updatedAt: string
}

/** `GET /admin/points/settings/suggested-rates` — a one-off suggestion (USD rate ÷ today's FX
 * rate), never saved until an admin reviews and saves it. */
export interface RedemptionRateSuggestions {
  usdRate: number
  suggestions: Array<{
    currency: string
    current: number | null
    /** null when today's exchange rate couldn't be fetched for this currency. */
    suggested: number | null
    /** Units of `currency` per 1 USD. */
    fxRate: number | null
    fxRateFetchedAt: string | null
  }>
}

export interface PointsSettings {
  id: string
  /** Fixed "points needed to redeem 1 unit" per supported currency — no live FX anywhere.
   * null = redemption is switched off for customers paying in that currency. */
  pointsPerUnitRedeem: Record<string, number | null>
  minRedeemPoints: number
  /** USD cents, 0 = no cap. Valued at the fixed USD redemption rate. */
  maxRedeemPerDayCents: number
  /** The most points a customer can use on one order. 0 = no limit. */
  maxRedeemPointsPerOrder: number
  /** The most of an order's amount due that points can pay, in percent (1–100). 0 = no limit. */
  maxRedeemPercentPerOrder: number
  /** 0 = never. */
  pointsExpiryDays: number
  version: number
  updatedAt: string
  /** @deprecated alias of `pointsPerUnitRedeem.USD` — do not build on it. */
  pointsPerDollarRedeem?: number
  /** @deprecated raw saved map — use `pointsPerUnitRedeem`. */
  redemptionRates?: Record<string, number>
  /** @deprecated alias of `pointsPerUnitRedeem`. */
  redemptionPreview?: Record<string, number | null>
}

export interface PointsSettingsUpdate {
  /** Partial map OK — only listed currencies change. Integers ≥ 1. */
  pointsPerUnitRedeem?: Record<string, number>
  minRedeemPoints?: number
  maxRedeemPerDayCents?: number
  /** Whole number, 0 or more. 0 = no limit. Never null. */
  maxRedeemPointsPerOrder?: number
  /** Whole number 0–100. 0 = no limit. Never null. */
  maxRedeemPercentPerOrder?: number
  pointsExpiryDays?: number
}

export interface PointsLedgerEntry {
  id: string
  amount: number
  type: PointsTransactionType
  serviceType: PointsServiceType | null
  referenceId: string | null
  description: string | null
  balanceAfter: number
  metadata: Record<string, unknown> | null
  createdAt: string
}

export interface AdminPointsUser {
  id: string
  firstName: string | null
  lastName: string | null
  email: string
  role: string
  balance: number
  lifetimeEarned: number
  lifetimeRedeemed: number
}

export interface AdminPointsUsersPage {
  users: AdminPointsUser[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface AdminUserPoints {
  user: { id: string; firstName: string | null; lastName: string | null; email: string }
  balance: { balance: number; lifetimeEarned: number; lifetimeRedeemed: number }
  history: PointsLedgerEntry[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface PointsAuditEntry {
  id: string
  table: string
  recordId: string
  fieldName: string
  oldValue: string | null
  newValue: string | null
  adminName: string
  adminEmail: string | null
  ipAddress: string | null
  createdAt: string
}

export interface PointsAuditPage {
  entries: PointsAuditEntry[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface PointsDashboard {
  totals: {
    totalIssued: number
    totalRedeemed: number
    totalExpired: number
    outstandingPoints: number
    outstandingLiabilityCents: number
    outstandingLiability: number
  }
  redemptions: { count: number; averageValueCents: number; averageValue: number }
  adminAdjustments: { creditCount: number; debitCount: number; creditTotal: number; debitTotal: number }
  topUsers: Array<{ userId: string; name: string; email: string | null; lifetimeEarned: number; balance: number }>
  ledgerStats: { totalRows: number; oldestEntry: string | null }
}

// ── VeloxClub ──────────────────────────────────────────────────────

export type ClubMembershipStatus = 'ACTIVE' | 'PAST_DUE' | 'EXPIRED' | 'CANCELLED'
export type ClubPromoDiscountType = 'PERCENTAGE' | 'FIXED'

export interface ClubBenefitQuota {
  type: 'quota'
  visits?: number
  rides?: number
  discount_pct?: number
  family_included?: boolean
  max_family?: number
}

export interface ClubBenefitData {
  type: 'data_grant'
  gb: number
}

export interface ClubBenefitBoolean {
  type: 'boolean'
  enabled: boolean
}

export type ClubBenefitEntry = ClubBenefitQuota | ClubBenefitData | ClubBenefitBoolean

export interface ClubBenefits {
  lounge?: ClubBenefitQuota
  dining?: ClubBenefitQuota
  fast_track?: ClubBenefitQuota
  esim?: ClubBenefitData
  pick_drop?: ClubBenefitQuota
  meet_greet?: ClubBenefitQuota
  /** Visits per year since 16 Oct 2026; older versions may still hold the on/off shape. */
  gym?: ClubBenefitQuota | ClubBenefitBoolean
  support_level?: string
  dedicated_manager?: boolean
  credit_cashback_max_cents?: number
  bank_bonus_bdt?: number
  point_multiplier?: number
  [key: string]: unknown
}

export interface ClubTierRow {
  id: string
  slug: string
  name: string
  /** Yearly price in the home currency (AUD) cents. Was USD before 18 Oct 2026; the numbers were kept. */
  annualFeeCents: number
  /** Always "AUD" — missing on a VeloxVerse older than the AUD switch. */
  homeCurrency?: string
  /** Fixed prices in other currencies, e.g. { GBP: 25900 }. `{}` when none. */
  pricesByCurrency?: Record<string, number>
  sortOrder: number
  philosophy: string | null
  isPurchasable: boolean
  isActive: boolean
  color: string | null
  icon: string | null
  currentVersion: number | null
  benefits: ClubBenefits | null
  activeMembers: number
}

export interface ClubBenefitVersion {
  id: string
  version: number
  isCurrent: boolean
  benefits: ClubBenefits
  changeNote: string | null
  effectiveAt: string
  changedBy: { id: string; name: string; email: string } | null
}

export interface ClubMemberRow {
  id: string
  userId: string
  name: string
  email: string
  tier: string
  tierSlug: string
  status: ClubMembershipStatus
  purchasedAt: string
  billingCycleEnd: string
  invoiceNumber: string | null
  purchasePriceCents: number
  /** Real currency `purchasePriceCents` was charged in (club-admin.service.ts already returns
   * this per-row — falls back to 'USD' only for pre-currency-migration memberships). */
  currency: string
  autoRenew: boolean
  /** AUD the card was really charged. Not sent by VeloxVerse's member list today — read if present. */
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
}

export interface ClubMembersPage {
  members: ClubMemberRow[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface ClubMemberUsage {
  benefitKey: string
  bookingId: string
  bookingType: string
  /** How much of the benefit this claim used: GB for `esim` (the metered data grant), 1 for
   * every other benefit. Pre-release eSIM claims were backfilled with the member's full grant. */
  units: number
  consumedAt: string
}

export interface ClubMembershipDetail {
  id: string
  tier: string
  tierSlug: string
  status: ClubMembershipStatus
  benefitVersion: number
  benefitsSnapshot: ClubBenefits | null
  billingCycleStart: string
  billingCycleEnd: string
  gracePeriodEnd: string | null
  purchasedAt: string
  purchasePriceCents: number
  currency: string
  paymentMethod: string
  paymentReferenceId: string
  invoiceNumber: string | null
  orderNo: string | null
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
  autoRenew: boolean
  loyaltyDiscountApplied: boolean
  usage: ClubMemberUsage[]
}

export interface ClubMemberDetail {
  user: { id: string; name: string; email: string } | null
  memberships: ClubMembershipDetail[]
  /** Free-tier (Explorer) claims of this calendar year, e.g. the free 0.5 GB eSIM. */
  explorerUsage?: {
    cycleStart: string
    cycleEnd: string
    usage: ClubMemberUsage[]
  }
}

export interface ClubPromoRow {
  id: string
  code: string
  discountType: ClubPromoDiscountType
  discountValue: number
  maxDiscountCents: number | null
  applicableTiers: string[]
  maxUses: number | null
  currentUses: number
  maxUsesPerUser: number
  firstPurchaseOnly: boolean
  isActive: boolean
  startsAt: string | null
  expiresAt: string | null
  createdAt: string
}

export interface ClubRevenueByCurrency {
  currency: string
  totalRevenueCents: number
  annualRunRateCents: number
  mrrCents: number
  avgLifetimeValueCents: number
}

export interface ClubAnalytics {
  activeMembers: number
  /** `revenueCents` sums every currency together (legacy) — display `revenueByCurrency` instead. */
  byTier: Array<{ slug: string; name: string; count: number; revenueCents: number; revenueByCurrency?: { currency: string; cents: number }[] }>
  /** Per-currency revenue/MRR/LTV. The flat *Cents fields below mix currencies (legacy) and are
   * only a fallback for VeloxVerse builds that predate this field. */
  revenueByCurrency?: ClubRevenueByCurrency[]
  mrrCents: number
  mrr: number
  annualRunRateCents: number
  totalRevenueCents: number
  churnRate: number
  renewalSuccessRate: number
  avgLifetimeValueCents: number
  benefitUtilization: Array<{ benefitKey: string; count: number }>
  mostRedeemedBenefit: string | null
  promoUsage: Array<{ code: string; count: number }>
  upgrades: number
  totalMemberships: number
}

export interface ClubChangeLogEntry {
  id: string
  tier: string
  tierSlug: string
  version: number
  isCurrent: boolean
  changeNote: string | null
  effectiveAt: string
  changedBy: { name: string; email: string } | 'System (seed)'
  benefits: ClubBenefits
}

export interface ClubChangeLogPage {
  changes: ClubChangeLogEntry[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

// ── VeloxClub prices by country ─────────────────────────────────────
// A currency with a fixed price list is shown and charged exactly that price; any other currency
// sees the AUD home price converted at today's rate. VeloxVerse works out every figure — the CRM
// never converts.

export interface ClubPriceCountry {
  code: string
  name: string
  currency: string
}

export interface ClubHomePrice {
  tierId: string
  slug: string
  name: string
  isActive: boolean
  /** AUD cents. */
  priceCents: number
}

export interface ClubPriceListTier {
  tierId: string
  slug: string
  name: string
  /** Fixed price in the list's currency; null when this tier is missing from the list. */
  priceCents: number | null
  /** AUD home price. */
  homePriceCents: number
  /** What the fixed price is worth in AUD today; null when there is no rate. */
  audValueCents: number | null
  /** (audValue − home) / home × 100, 1 dp; null when there is no rate. */
  driftPct: number | null
  /** |driftPct| > driftWarnPct. */
  driftWarning: boolean
}

export interface ClubPriceList {
  currency: string
  countries: ClubPriceCountry[]
  /** Every purchasable tier has a price. */
  complete: boolean
  /** false → today's AUD value / drift could not be worked out. */
  fxAvailable: boolean
  tiers: ClubPriceListTier[]
}

export interface ClubPriceLists {
  homeCurrency: string
  driftWarnPct: number
  /** Currencies that can have a fixed list. */
  currencies: string[]
  countries: ClubPriceCountry[]
  /** Purchasable tiers only. */
  homePrices: ClubHomePrice[]
  /** Only currencies that have prices. */
  priceLists: ClubPriceList[]
}

export interface ClubPriceChange {
  id: string
  tier: string
  tierSlug: string
  /** "AUD" for home-price changes. */
  currency: string
  /** null = price added. */
  oldPriceCents: number | null
  /** null = price removed. */
  newPriceCents: number | null
  changeNote: string | null
  changedAt: string
  changedBy: { name: string; email: string } | null
}

export interface ClubPriceHistoryPage {
  changes: ClubPriceChange[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

// ── Billing (admin, per-customer) ────────────────────────────────────
// Backed by a new VeloxVerse admin endpoint (routes/admin.billing.routes.ts) that reuses the
// exact same billingService the customer-facing "My Billing" page uses — just keyed by an
// admin-supplied userId instead of the logged-in user. One row per direct-charge Payment
// (debit) or succeeded PaymentRefund (credit), across every VeloxVerse service (eSIM, Lounge,
// VeloxClub, Pick & Drop, flights) — this is the authoritative source for "how much has this
// customer spent / been refunded", not a client-side sum of per-service list fields.
export interface AdminBillingLineItem {
  id: string
  date: string
  orderNo: string
  invoiceNo: string | null
  description: string
  service: string
  type: string
  amountUsd: number
  amountCents?: number
  /** Real currency this line item was charged/refunded in — "Usd" in the field name above is
   * legacy naming from before multi-currency existed, not a guarantee the value is in USD. */
  currency: string
  direction: 'debit' | 'credit'
  /** What Mint actually moved on the card (AUD cents) — on a REFUND row, the AUD returned to the
   * card. `null` = no AUD amount (credit / points / VeloxClub, or before AUD charging). */
  cardChargeCents?: number | null
  cardChargeCurrency?: string | null
  paymentMethod: string | null
  status: string
  /** How much of this line item was covered by redeeming a VeloxClub membership benefit
   * (0/undefined for line items that weren't a club redemption, and for all refund/credit
   * line items). When `clubRedeemed` is true, the UI should show a "VeloxClub redeemed" label
   * instead of a bare (possibly zero) amount — see billing.service.ts#paymentLineItem. */
  clubDiscountCents?: number
  clubRedeemed?: boolean
  /** Promo code applied at checkout (e.g. WELCOME20) and the discount it gave, in this line's
   * `currency` cents — 0/undefined when no promo was used. See billing.service.ts#paymentLineItem. */
  promoDiscountCents?: number
  promoCode?: string | null
}

export interface AdminBillingTotals {
  orderCount: number
  /** spent/topUps/refunds/net below are converted into `currency` (the customer's resolved
   * billing currency, e.g. INR) — NOT USD, despite the legacy "Usd" field suffixes. */
  spentUsd: number
  topUpsUsd: number
  refundsUsd: number
  netUsd: number
  currency?: string
  /** Native currencies that couldn't be converted (no FX rate) and are therefore left OUT of the
   * totals above — surface these rather than presenting the totals as complete. */
  skippedCurrencies?: string[]
}

export interface AdminBillingActivity {
  items: AdminBillingLineItem[]
  totals: AdminBillingTotals
}

// ── Settings ────────────────────────────────────────────────────────
export interface VVAdminSettings {
  esim: { configured: boolean; credentialsSource: string; apiUrl: string }
  // VeloxLounge — DragonPass ePass/resource API.
  dragonpass: { configured: boolean; apiUrl: string }
  // VeloxAssist Pick & Drop — ViaTovia transfer API.
  viatovia: { configured: boolean; apiUrl: string }
  // Card payments — Mint. No safe no-op endpoint upstream, so `configured` is the only signal;
  // there's no live-verified "connected" state the way eSIM/DragonPass/ViaTovia have.
  mint: { configured: boolean; apiUrl: string }
  email: { configured: boolean; provider: string; fromAddress: string }
}

export interface VVEsimApiTestResult {
  ok: boolean
  message: string
  balance?: number
}

/** Shared shape for the DragonPass / ViaTovia / Mint test-connection buttons. */
export interface VVApiTestResult {
  ok: boolean
  message: string
}

// ── Refer & Earn (admin report) ─────────────────────────────────────
// Rewards are POINTS. Each side of a referral is priced in its OWN currency (an INR referrer and
// an AUD referee each get their own currency's configured points) — never combine sides into one
// money figure. `value` is those points at the fixed redemption rate of that same currency, or
// null when redemption is switched off for it.

export type ReferralSide = 'REFERRER' | 'REFEREE'
export type ReferralUsageStatus = 'PENDING' | 'COMPLETED' | 'EXPIRED' | 'REVOKED'
/** `PENDING` again after a reward was reversed shows as `REVERSED`. */
export type ReferralDisplayStatus = 'PENDING' | 'REWARDED' | 'REVERSED' | 'REVOKED' | 'EXPIRED'

export interface PointsValue {
  cents: number
  currency: string
}

export interface ReferralPerson {
  id: string
  name: string | null
  email: string
  isActive: boolean
}

export interface ReferralParty extends ReferralPerson {
  currency: string
  pointsInForce: number
  value: PointsValue | null
}

export interface ReferralRow {
  id: string
  createdAt: string
  completedAt: string | null
  lastActivityAt: string
  code: string | null
  status: ReferralUsageStatus
  displayStatus: ReferralDisplayStatus
  reversalCount: number
  referrer: ReferralParty
  referee: ReferralParty
}

export interface ReferralsPage {
  referrals: ReferralRow[]
  pagination: VVPagination
}

export interface ReferralListFilters {
  page?: number
  limit?: number
  status?: 'pending' | 'rewarded' | 'reversed' | 'revoked' | 'expired'
  currency?: string
  search?: string
  from?: string
  to?: string
}

export interface ReferralCurrencyStats {
  currency: string
  referrerPointsAwarded: number
  refereePointsAwarded: number
  pointsReversed: number
  pointsInForce: number
  /** Award events (each side of each reward counts once). */
  rewards: number
  value: PointsValue | null
}

export interface ReferralOverview {
  days: number
  since: string
  totals: {
    referrals: number
    pending: number
    rewarded: number
    reversed: number
    revoked: number
    expired: number
    uniqueReferrers: number
    reversals: number
    /** 0–1 — rewarded ÷ referrals. */
    conversionRate: number
    codes: { total: number; active: number }
  }
  byCurrency: ReferralCurrencyStats[]
  topReferrers: Array<{
    referrer: ReferralPerson
    currency: string
    referrals: number
    rewarded: number
    pending: number
    pointsInForce: number
    value: PointsValue | null
  }>
  trend: Array<{ date: string; referrals: number; rewarded: number; reversed: number }>
  /** Points needed to redeem 1 unit, per currency (only currencies with redemption on). */
  redemptionRates: Record<string, number>
}

export interface ReferralTimelineEvent {
  id: string
  type: 'CODE_APPLIED' | 'AWARD' | 'REVERSAL'
  at: string
  side: ReferralSide
  points: number
  currency: string
  value: PointsValue | null
  reason: string | null
  bookingRef: string | null
}

export interface ReferralDetail {
  referral: ReferralRow
  code: {
    id: string
    code: string
    isActive: boolean
    maxUses: number | null
    currentUses: number
    expiresAt: string | null
  } | null
  timeline: ReferralTimelineEvent[]
  bookings: Array<{
    reference: string
    paymentId: string | null
    invoiceNumber: string | null
    description: string | null
    status: string | null
    /** In the currency the referee actually paid. */
    amount: PointsValue | null
    createdAt: string | null
  }>
}

export interface AdminReferralCode {
  id: string
  code: string
  owner: ReferralPerson & { currency: string }
  isActive: boolean
  expired: boolean
  maxUses: number | null
  currentUses: number
  expiresAt: string | null
  createdAt: string
  referrals: number
  rewarded: number
  pending: number
}

export interface ReferralCodesPage {
  codes: AdminReferralCode[]
  pagination: VVPagination
}

export interface ReferralCodeFilters {
  page?: number
  limit?: number
  status?: 'active' | 'inactive' | 'expired'
  search?: string
}

export interface ReferralCodePatch {
  isActive?: boolean
  maxUses?: number | null
  expiresAt?: string | null
}

// ── Audit logs ─────────────────────────────────────────────────────────
export * from './auditTypes'

// ── Pick & Drop emails (ViaTovia inbox → VeloxVerse customer emails) ─────────
export type DraftStatus = 'DRAFT' | 'SENDING' | 'SENT' | 'FAILED' | 'DISCARDED'
/** EMAIL = from a ViaTovia email · DRIVER_SEEN = ViaTovia status showed a driver · ADMIN = made by hand */
export type DraftTrigger = 'EMAIL' | 'DRIVER_SEEN' | 'ADMIN'
export type InboundType = 'RECEIVED' | 'CONFIRMATION' | 'DRIVER_ASSIGNED' | 'CHANGED' | 'CANCELLED' | 'REMINDER' | 'OTHER'
export type InboundStatus = 'NEW' | 'MATCHED' | 'UNMATCHED' | 'DRAFTED' | 'IGNORED'
export type MatchMethod = 'ORDER_TAG' | 'RESERVATION_NO' | 'ADMIN'
export type TemplateKey =
  | 'transfer_ride_approved'
  | 'transfer_driver_details'
  | 'transfer_driver_changed'
  | 'transfer_booking_changed'
  | 'transfer_pickup_reminder'
  | 'transfer_general_message'
  /** ViaTovia's own email, rebranded — only made from an inbox email (POST /inbox/:id/drafts). */
  | 'transfer_supplier_copy'

export type PickdropBookingStatus = 'PENDING' | 'CONFIRMED' | 'APPROVED' | 'COMPLETED' | 'CANCELLED' | 'FAILED'

export interface Mismatch {
  field: 'reservationNo' | 'pickupDateTime' | 'flightNumber' | 'driverName' | 'driverPhone' | 'vehiclePlate'
  email: string
  ours: string
}

export interface DraftSummary {
  id: string
  orderNo: string
  templateKey: TemplateKey | string
  /** "Driver details" */
  templateName: string
  trigger: DraftTrigger
  status: DraftStatus
  /** WITH placeholders, e.g. "Your driver for {{pickupDateTime}} ({{orderNo}})" */
  subject: string
  /** Placeholder keys still without a value — Send is refused while non-empty. */
  missing: string[]
  attachVoucher: boolean
  sourceEmailId: string | null
  /** ISO instant of the pickup (countdown only — show pickupLocal as the time). */
  pickupAt: string | null
  bookingStatus: PickdropBookingStatus | null
  updatedNote: string | null
  createdAt: string
  editedBy: string | null
  editedAt: string | null
  /** Set when a send (or resend) starts. */
  sendingStartedAt: string | null
  sentBy: string | null
  sentAt: string | null
  sentTo: string | null
  sendCount: number
  discardedBy: string | null
  discardedAt: string | null
  discardReason: string | null
  /** Last send failure (status FAILED). */
  error: string | null
}

export interface BookingSummary {
  orderNo: string
  reservationNo: string | null
  status: PickdropBookingStatus | null
  /** ViaTovia's own status, e.g. PENDING_APPROVAL, APPROVED */
  upstreamStatus: string | null
  pickupAt: string
  /** "2026-10-31 23:29" — local time at the pickup. Show this, not pickupAt. */
  pickupLocal: string | null
  pickupName: string | null
  dropoffName: string | null
  flightNumber: string | null
  driverName: string | null
  driverPhone: string | null
  vehiclePlate: string | null
  lastSyncedAt: string | null
}

/** What VeloxVerse read from the ViaTovia email. */
export interface Extracted {
  reservationNo?: string | null
  pickupDateTime?: string | null
  pickupPlace?: string | null
  dropoffPlace?: string | null
  vehicle?: string | null
  passengers?: string | null
  flightNumber?: string | null
  luggage?: string | null
  /** Transport company ("Operated by") */
  operator?: string | null
  /** The CUSTOMER as ViaTovia holds them — never a driver detail. */
  passengerName?: string | null
  passengerPhone?: string | null
  driverName?: string | null
  driverPhone?: string | null
  vehiclePlate?: string | null
  meetingPoint?: string | null
  /** ViaTovia's "Download Voucher" link */
  voucherUrl?: string | null
  /** Gmail's SPF/DKIM/DMARC check passed for the sender. */
  senderVerified?: boolean
  /** Order no. from info+<orderNo>@ */
  orderTag?: string | null
  skippedAttachments?: string[]
}

/** The newest customer email made from a ViaTovia email. */
export interface InboxCustomerEmail {
  draftId: string
  templateKey: string
  status: DraftStatus
  sentAt: string | null
  sentTo: string | null
}

export interface InboxSummary {
  id: string
  receivedAt: string
  from: string | null
  subject: string | null
  detectedType: InboundType
  status: InboundStatus
  orderNo: string | null
  reservationNo: string | null
  matchMethod: MatchMethod | null
  senderVerified: boolean
  mismatches: Mismatch[]
  attachmentCount: number
  error: string | null
  handledNote: string | null
  handledBy: string | null
  handledAt: string | null
  /** Newest customer email made from this email (null = none). */
  customerEmail: InboxCustomerEmail | null
}

export interface InboxAttachment {
  id: string
  filename: string
  mimeType: string
  sizeBytes: number
}

export type CandidateBooking = BookingSummary & { customerName: string | null }

export interface InboxDetail extends InboxSummary {
  to: string | null
  bodyHtml: string | null
  bodyText: string | null
  extracted: Extracted | null
  attachments: InboxAttachment[]
  drafts: DraftSummary[]
  /** Only for NEW / UNMATCHED */
  candidates: CandidateBooking[]
}

export interface DraftPreview {
  to: string | null
  subject: string
  html: string
  text: string
  missing: string[]
  voucher: { filename: string; sizeBytes: number } | null
}

export interface DraftDetail extends DraftSummary {
  /** WITH placeholders */
  bodyHtml: string
  /** Filled automatically (booking / ViaTovia / email). */
  values: Record<string, string>
  /** Typed by admins — win over `values`. */
  adminValues: Record<string, string>
  requiredFields: string[]
  placeholders: { key: string; label: string }[]
  preview: DraftPreview
  sourceEmail: (InboxSummary & { bodyHtml: string | null; extracted: Extracted | null }) | null
  booking: BookingSummary | null
}

/** PATCH body — STRICT: unknown keys → 400 (there is no "to"). */
export interface DraftEdit {
  subject?: string
  bodyHtml?: string
  /** Admin values; "" clears one. */
  values?: Record<string, string>
  attachVoucher?: boolean
}

export interface EmailTemplate {
  id: string
  key: TemplateKey | string
  service: 'assist_transfer'
  name: string
  description: string | null
  subject: string
  bodyHtml: string
  requiredFields: string[]
  enabled: boolean
  version: number
  /** Admin email (null = default) */
  updatedByUserId: string | null
  updatedAt: string
}

export interface EmailTemplateVersion {
  version: number
  subject: string
  bodyHtml: string
  requiredFields: string[]
  enabled: boolean
  changedByUserId: string | null
  changeNote: string | null
  createdAt: string
}

export interface Placeholder {
  key: string
  label: string
  sample: string
}

export interface TemplatePreview {
  subject: string
  html: string
  bodyHtml: string
  text: string
  missing: string[]
  problems: string[]
}

export interface TemplateUpdate {
  subject?: string
  bodyHtml?: string
  requiredFields?: string[]
  enabled?: boolean
  changeNote?: string
}

export type TimelineItem =
  | { type: 'EMAIL_TO_CUSTOMER'; at: string; status: 'SENT' | 'FAILED'; kind: string; subject: string | null; to: string | null; by: string; error: string | null }
  | { type: 'IN_APP_NOTIFICATION'; at: string; title: string; message: string }
  | { type: 'VIATOVIA_EMAIL'; at: string; id: string; subject: string | null; detectedType: InboundType; status: InboundStatus }
  | { type: 'DRAFT'; at: string; id: string; templateKey: string; status: DraftStatus; discardReason: string | null }

export interface InboxPollSummary {
  dryRun: boolean
  listed: number
  stored: number
  alreadyStored: number
  notFromSupplier: number
  failed: number
  matching: { matched: number; unmatched: number; waiting: number; failed: number } | null
}

export interface PickdropList<T> {
  items: T[]
  total: number
  page: number
  limit: number
}

export interface DraftListParams {
  open?: boolean
  status?: DraftStatus
  orderNo?: string
  page?: number
  limit?: number
}

export interface InboxListParams {
  status?: InboundStatus
  orderNo?: string
  page?: number
  limit?: number
}

// ── Billing reports: Payments + Refunds (GET /admin/billing/payments | refunds) ──
// Money is integer cents beside its currency; AUD (`charge*`) is the real card money through Mint.

export type BillingPaymentStatus =
  | 'INITIATED'
  | 'REQUIRES_ACTION'
  | 'FAILED'
  | 'CHARGED'
  | 'FULFILLING'
  | 'FULFILLED'
  | 'FULFILLMENT_FAILED'
  | 'REFUNDING'
  | 'REFUNDED'
  | 'RECONCILING'
  | 'ABANDONED'

export type BillingOutcome = 'paid' | 'pending' | 'failed'

export type BillingService = 'ESIM_ORDER' | 'ESIM_TOPUP' | 'TRANSFER' | 'LOUNGE_VISIT' | 'CLUB_MEMBERSHIP' | 'FLIGHT_BOOKING' | 'FLIGHT_CHANGE'

export interface BillingCustomer {
  id: string
  email: string
  name: string
}

export interface BillingPaymentRow {
  id: string
  createdAt: string
  updatedAt: string
  status: BillingPaymentStatus
  outcome: BillingOutcome | null
  service: BillingService
  resourceId: string
  /** The order / booking number; for an eSIM top-up, the parent eSIM order's. Null when the
   * booking was never made (e.g. a failed lounge checkout). */
  orderNo: string | null
  /** Lounge / benefit bookings only — links to the booking detail page. */
  visitId: string | null
  customer: BillingCustomer | null
  provider: 'MINT' | 'STRIPE'
  providerReference: string | null
  invoiceNumber: string | null
  currency: string
  /** Card part, in the customer's currency. */
  amountCents: number
  creditAppliedCents: number
  pointsAppliedCents: number
  clubDiscountCents: number
  promoDiscountCents: number
  promoCode: string | null
  /** amountCents + creditAppliedCents — the full price, as on the statement. */
  orderTotalCents: number
  chargeAmountCents: number | null
  chargeCurrency: string | null
  /** DECIMAL, as a string. */
  fxRate: string | null
  refund: {
    count: number
    /** SUCCEEDED refunds only, in `currency`. */
    succeededCents: number
    /** SUCCEEDED refunds only, in AUD. */
    succeededChargeCents: number
    pendingCount: number
    failedCount: number
    /** Money kept on cancellation (e.g. the $8 flexible fee), in `currency` — not a refund. */
    withheldCents: number | null
  }
}

export interface BillingPaymentsSummary {
  currency: string
  paidCount: number
  chargedAudCents: number
  /** Refunds of the listed payments, whenever they happened. */
  refundedAudCents: number
  netAudCents: number
  /** Paid without an AUD card charge (wallet / points only, or before AUD charging) — not in the totals. */
  withoutAudCount: number
}

export type BillingInitiatorKind = 'customer' | 'staff' | 'system' | 'unknown'

export interface BillingRefundRow {
  id: string
  createdAt: string
  updatedAt: string
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  /** PENDING for more than 24 hours. */
  stuck: boolean
  paymentId: string
  service: BillingService
  orderNo: string | null
  visitId: string | null
  customer: BillingCustomer | null
  currency: string
  totalAmountCents: number
  creditPortionCents: number
  mintPortionCents: number
  chargeAmountCents: number | null
  chargeCurrency: string | null
  providerRefundReference: string | null
  reason: string | null
  /** `unknown` = made before VeloxVerse recorded who started refunds. */
  initiatedBy: { kind: BillingInitiatorKind; userId: string | null; email: string | null }
  payment: {
    amountCents: number
    currency: string
    chargeAmountCents: number | null
    chargeCurrency: string | null
    withheldCents: number | null
  } | null
}

export interface BillingRefundsSummary {
  currency: string
  count: number
  succeededCount: number
  pendingCount: number
  failedCount: number
  stuckCount: number
  succeededAudCents: number
  pendingAudCents: number
  withoutAudCount: number
}

export interface BillingPaymentDetail {
  payment: BillingPaymentRow & {
    description: string
    metadata: { refundWithheldCents?: number; cardBrand?: string; previousStatus?: string; source?: string }
  }
  refunds: BillingRefundRow[]
  attempts: Array<{ id: string; createdAt: string; source: string; providerStatus: string; providerReference: string | null }>
}

export interface BillingPaymentFilters {
  search?: string
  from?: string
  to?: string
  outcome?: BillingOutcome
  service?: BillingService
  provider?: 'MINT' | 'STRIPE'
  refunded?: boolean
}

export interface BillingRefundFilters {
  search?: string
  from?: string
  to?: string
  status?: BillingRefundRow['status']
  service?: BillingService
  initiatedBy?: BillingInitiatorKind
  stuck?: boolean
}

// ── System health (GET /admin/health) + supplier reconciliation (GET /admin/reconciliation) ──

export type HealthStatus = 'ok' | 'degraded' | 'down'
/** `idle` = not used recently / turned off — shown grey, never an alert. */
export type HealthComponentStatus = HealthStatus | 'idle'

export interface HealthComponent {
  name: string
  kind: 'database' | 'supplier' | 'job' | 'email'
  status: HealthComponentStatus
  latencyMs: number | null
  message: string | null
  lastSuccessAt: string | null
  /** Suppliers only: our calls to them in the window. */
  callCount?: number
  failureCount?: number
}

export interface SystemHealth {
  /** `down` only when the database is down. */
  status: HealthStatus
  checkedAt: string
  windowMinutes: number
  components: HealthComponent[]
}

export type ReconSupplier = 'esimaccess' | 'dragonpass' | 'viatovia' | 'mint'
export type ReconIssue = 'mismatch' | 'missing_supplier' | 'missing_ours' | 'matched'
export type CurrencyAmount = { currency: string; cents: number }

export interface ReconSupplierSummary {
  supplier: ReconSupplier
  name: string
  ourCount: number
  matchedCount: number
  mismatchCount: number
  missingAtSupplierCount: number
  /** Always null — VeloxVerse doesn't pull suppliers' full order lists. */
  missingOnOursCount: number | null
  ourAmount: CurrencyAmount[]
  /** Null for Mint (no supplier cost). */
  supplierCost: CurrencyAmount[] | null
  margin: CurrencyAmount[] | null
  /** Margin of the rows that could be put in AUD at each payment's locked rate. */
  marginAudCents: number | null
  marginAudRowCount: number | null
  rowsWithoutCost: number | null
  lastSyncedAt: string | null
  lastSyncStatus: string | null
  /** Plain-text names of what this supplier can't report (e.g. "missing on ours"). */
  notAvailable: string[]
  /** More than 20,000 bookings in the range — narrow the dates. */
  truncated: boolean
}

export interface ReconRange {
  from: string | null
  to: string | null
}

export interface ReconSummaryResponse {
  range: ReconRange
  suppliers: ReconSupplierSummary[]
}

export interface ReconRow {
  id: string
  createdAt: string
  service: string
  orderNo: string | null
  visitId: string | null
  customerEmail: string | null
  ourRef: string | null
  supplierRef: string | null
  ourStatus: string | null
  /** Null when the supplier's status isn't stored (always for DragonPass). */
  supplierStatus: string | null
  paymentId: string | null
  paymentStatus: string | null
  ourAmountCents: number | null
  currency: string | null
  supplierCostCents: number | null
  supplierCurrency: string | null
  supplierCostInCurrencyCents: number | null
  marginCents: number | null
  marginAudCents: number | null
  issue: ReconIssue
  issueDetail: string | null
  lastCheckedAt: string | null
}

export interface ReconRowsResponse {
  range: ReconRange
  summary: ReconSupplierSummary
  rows: ReconRow[]
  pagination: VVPagination
}

export interface ReconRowFilters {
  from?: string
  to?: string
  issue?: ReconIssue
  search?: string
}

// ── Country availability ────────────────────────────────────────────
// Which VeloxVerse services / sub-services / forms each country may use. The rules live in
// VeloxVerse (GET /admin/service-availability); the item list is never hard-coded here.
export type AvailabilityMode = 'all_countries' | 'allow_list' | 'deny_list' | 'disabled'
export type BlockedDisplay = 'hidden' | 'coming-soon' | 'register-interest' | 'not-available'
export type UnknownCountryPolicy = 'allow' | 'block'
export type AvailabilityItemKind = 'service' | 'sub-service' | 'form'

export interface AvailabilityRule {
  serviceKey: string
  mode: AvailabilityMode
  /** ISO-2, sorted; [] for all_countries / disabled */
  countries: string[]
  blockedDisplay: BlockedDisplay
  unknownCountryPolicy: UnknownCountryPolicy
  strictIpCheck: boolean
  message: string | null
  /** Send back as expectedVersion — VeloxVerse answers 409 when someone else saved first. */
  version: number
  updatedBy: string | null
  updatedAt: string | null
}

export interface AvailabilityItem {
  /** e.g. "velox-assist.pick-drop" — stable, never shown as the main label */
  key: string
  label: string
  kind: AvailabilityItemKind
  group: string
  /** null for a top-level service */
  parentKey: string | null
  /** forms only — the CRM form slug (e.g. "car-loan") */
  crmFormKey?: string
  rule: AvailabilityRule
}

export interface AvailabilityCountry { code: string; name: string }

export interface AvailabilityOverview {
  /** VeloxVerse master switch — while false every service is available everywhere. */
  enforced: boolean
  /** Parents first, each followed by its children. */
  items: AvailabilityItem[]
  countries: AvailabilityCountry[]
  modes: AvailabilityMode[]
  blockedDisplays: BlockedDisplay[]
  unknownCountryPolicies: UnknownCountryPolicy[]
}

export interface AvailabilityRuleInput {
  mode: AvailabilityMode
  countries: string[]
  blockedDisplay: BlockedDisplay
  unknownCountryPolicy: UnknownCountryPolicy
  strictIpCheck: boolean
  message?: string | null
  expectedVersion?: number
  /** Optional note (max 500) stored in the change history. */
  reason?: string | null
}

export interface ItemAvailabilityPreview {
  available: boolean
  display: 'show' | BlockedDisplay
  message?: string
  /** The key whose rule blocks it (itself or its parent). */
  blockedBy?: string
}

export interface AvailabilityPreview {
  country: string | null
  services: Record<string, ItemAvailabilityPreview>
}

export type AvailabilityChangeEntity = 'rule' | 'customer_country'

export interface AvailabilityChange {
  id: string
  entity: AvailabilityChangeEntity
  /** Service key, or VeloxVerse user id. */
  entityId: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  actorId: string | null
  actorEmail: string | null
  actorRole: string | null
  reason: string | null
  createdAt: string
}

export interface AvailabilityChangeParams {
  entity?: AvailabilityChangeEntity
  entityId?: string
  limit?: number
}

export interface CustomerCountry {
  userId: string
  /** ISO-2 */
  country: string | null
  countrySource: 'customer' | 'admin' | null
  countryUpdatedAt: string | null
}

// ── Flight bookings (TravelFusion) — review queue + staff close (/admin/travel/flight-bookings) ──
export type FlightBookingStatus =
  | 'PENDING'
  | 'BOOKING_IN_PROGRESS'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'DUPLICATE'
  | 'UNCONFIRMED'
  | 'REFUNDED'
  | 'CANCELLED'

export interface FlightMoney {
  amountCents: number
  currency: string
}

export interface FlightRefund {
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  total: FlightMoney
  credit: FlightMoney | null
  card: FlightMoney | null
  at: string | null
}

/** Different amounts — never add them up or relabel one as another. */
export interface FlightPricing {
  /** 1. The airline's fare, in the airline's currency. */
  airline: FlightMoney
  /** 2. The total the customer approved, in their currency. null = booked before this was recorded. */
  approved: FlightMoney | null
  /** Promo code discount taken off `approved`. Absent when no code was used, or on an older VeloxVerse. */
  promo?: FlightMoney & { code: string | null }
  /** 3. Account credit applied (customer currency). */
  credit: FlightMoney | null
  /** 4. Actually paid in the customer's currency = approved − promo − credit. null if nothing was taken. */
  payment: FlightMoney | null
  /** 5. Charged to the card, in AUD. null for credit-only or not charged. */
  card: FlightMoney | null
  paymentState: 'none' | 'not_charged' | 'paid' | 'refunding' | 'refunded'
  refunds: FlightRefund[]
  /** Velox's margin — already inside `approved`, never add it. */
  serviceFee?: FlightMoney
  /** Flexi bookings: the add-on inside `approved`, and the free extras already taken off it. */
  flexi?: { addOn: FlightMoney; covered: FlightMoney }
  /** true when `approved` is null. */
  historical: boolean
}

/** Staff only — never show to customers. */
export interface FlightChargeDetails {
  /** AUD per 1 unit of the customer currency, as charged. */
  fxRate: number | null
  fxRateAt: string | null
  fxProvider: string | null
  approvedAt: string | null
  approvedAuto: boolean | null
  ratePinnedAt: string | null
  estimateShown: {
    amountCents: number
    currency: string | null
    fxRate: number | null
    fxRateAt: string | null
    shownAt: string | null
  } | null
  /** AUD charged − AUD estimate the customer saw; 0 normally; null when unknown. */
  chargeMinusEstimateCents: number | null
}

export interface FlightBookingRow {
  orderNo: string
  status: FlightBookingStatus
  needsReview: boolean
  /** Kept by VeloxVerse after a booking is closed — only current while `needsReview`. */
  reviewReason: string | null
  reviewFlaggedAt: string | null
  /** The close actions are shown only when true. */
  canResolve: boolean
  cannotResolveReason: string | null
  customer: { userId: string; email: string | null; name: string | null }
  origin: string
  destination: string
  /** Calendar date (YYYY-MM-DD) — never shifted by timezone. */
  departureDate: string
  returnDate: string | null
  airline: string | null
  airlineCode: string | null
  supplier: string | null
  cabinClass: string
  travellers: { adults: number; children: number; infants: number }
  /** The AIRLINE's fare, in the airline's currency. */
  fare: { amountCents: number; currency: string }
  /** The amounts kept apart (§2.4). Additive — absent on an older VeloxVerse. */
  pricing?: FlightPricing
  pnr: string | null
  supplierBookingRef: string | null
  tfBookingId: string | null
  tfRoutingId: string
  tfStatus: string | null
  sentToAirlineAt: string | null
  refundState: 'pending' | 'issued' | null
  /** The latest cancellation, open or closed; null = none. Missing on an older VeloxVerse. */
  cancellation?: { reference: string; status: FlightCancellationStatus } | null
  createdAt: string
  updatedAt: string
}

export interface FlightPassenger {
  type: 'ADULT' | 'CHILD' | 'INFANT'
  title: string
  firstName: string
  middleName: string | null
  lastName: string
  dateOfBirth: string
  nationality: string | null
  /** Already masked by VeloxVerse. */
  passportNumber: string | null
  /** Missing on an older VeloxVerse, like `age`. */
  passportExpiry?: string | null
  age?: number
  email: string | null
  phone: string | null
}

/** The booker's contact exactly as the airline was given it. */
export interface FlightContact {
  email: string
  mobilePhone: string
  /** The same as `mobilePhone` when the customer gave no home phone. */
  homePhone: string
  address: { street: string; city: string; state?: string; postcode: string; countryCode: string }
}

/** An answer to one of the airline's own questions; `passengerIndex` null = the whole booking. */
export interface FlightAirlineAnswer {
  passengerIndex: number | null
  label: string
  value: string
}

export interface FlightAddOn {
  passengerIndex: number | null
  kind: 'baggage' | 'meal' | 'seat'
  label: string
  detail: string
  flight: string | null
  /** Major units, in the airline's currency. */
  price: { amount: number; currency: string } | null
}

export interface FlightLeg {
  direction: 'outward' | 'return'
  flightNumber: string | null
  flightCode?: string
  origin: string
  destination: string
  /** Local airport time, "dd/mm/yyyy-hh:mm". */
  departs: string | null
  arrives: string | null
  /** Landings within this flight, on the same plane. The airline may leave any detail out. */
  stopsOnTheWay?: FlightStop[]
  /** On a direction's first flight: same-plane stops the airline doesn't tie to one of its flights. */
  otherStops?: FlightStop[]
  /** Before the next flight the passenger may not have to change planes. */
  mayStayOnPlane?: boolean
}

export interface FlightStop {
  airport?: string
  name?: string
  minutes?: number
}

export interface FlightPayment {
  id: string
  status: string
  /** What was paid after any promo discount and wallet credit. */
  amountCents: number
  currency: string
  cardAmountCents: number | null
  cardCurrency: string | null
  creditAppliedCents: number
  /** Promo discount already taken off; 0 when none, missing on an older VeloxVerse. */
  promoDiscountCents?: number
  promoCode?: string | null
}

export interface FlightResolution {
  outcome: 'SUCCEEDED' | 'FAILED'
  note: string
  byEmail: string | null
  byUserId: string
  at: string
  previousStatus: string
  reviewReason: string | null
}

/** Velox's own charges, frozen on the booking. Staff only. */
export interface FlightVeloxCharges {
  marginCents: number
  /** The Flexi add-on; 0 on other fares. */
  addOnCents: number
  /** Free extras Velox paid for, already taken off the customer's total. */
  coveredCents?: number
  /** Most Velox pays on this booking. */
  capCents?: number
  /** Flexi: what is left of that limit after free extras and date changes. */
  capLeftCents?: number
  /** Flexi: what Velox already paid towards completed date changes. */
  changeHelpCents?: number
  /** The customer's currency, for all the amounts above. */
  currency: string
  refundOption: FlightRefundOption
  terms: {
    ruleId: string
    tier: FareTier
    type: 'PERCENT' | 'FIXED'
    percent?: number
    /** AUD cents. */
    amountCents?: number
    /** How many times the fixed amount was charged; 0 = no margin rule applied. */
    units: number
    /** The Flexi rule as sold, in AUD. */
    flexi?: FlexiTerms
  }
}

export interface FlightBookingDetail extends FlightBookingRow {
  /** Missing on an older VeloxVerse; null when no margin applied. */
  velox?: FlightVeloxCharges | null
  /** The fare card the customer picked, named as they saw it. */
  fareCard?: { kind: FlightCardsConfig['mode']; tier: FareTier; name: string } | null
  passengers: FlightPassenger[]
  /** These five are missing on an older VeloxVerse; `contact` is null on bookings made before it was saved. */
  contact?: FlightContact | null
  airlineAnswers?: FlightAirlineAnswer[]
  addOns?: FlightAddOn[]
  flights?: FlightLeg[]
  /** A TravelFusion test booking: no real ticket exists. */
  simulated?: boolean
  payment: FlightPayment | null
  charge: FlightChargeDetails | null
  startBookingError: string | null
  resolution: FlightResolution | null
}

export interface FlightBookingListData {
  bookings: FlightBookingRow[]
  pagination: VVPagination
  /** `needsReview` counts every flagged booking, whatever the filters. */
  summary: { needsReview: number }
}

export interface FlightBookingListParams {
  /** Only `true` is accepted — omit for all bookings. */
  needsReview?: true
  /** One customer's flights. */
  userId?: string
  /** Comma list of statuses. */
  status?: string
  search?: string
  /** ISO instants on `createdAt`; `to` is exclusive. */
  from?: string
  to?: string
  page?: number
  limit?: number
}

export type ResolveFlightBookingInput =
  | { outcome: 'SUCCEEDED'; pnr: string; supplierBookingRef?: string; note: string; confirmedWithSupplier: true }
  | { outcome: 'FAILED'; note: string; confirmedWithSupplier: true }

// ── Flight date changes (/admin/travel/flight-changes) ──────────────
export type FlightChangeStatus =
  | 'REQUESTED'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'PAID'
  | 'COMPLETED'
  | 'FAILED'
  | 'REJECTED'
  | 'DECLINED'
  | 'WITHDRAWN'
  | 'CLOSED'

export type FlightChangeRefundStatus = 'NONE' | 'PENDING' | 'ISSUED'

/** Calendar dates (YYYY-MM-DD) — never shifted by timezone. */
export interface FlightDates {
  departureDate: string
  returnDate: string | null
}

export interface FlightChangeLeg {
  direction: 'outward' | 'return'
  flightNumber: string
  origin: string
  destination: string
  /** Local airport time, `dd/mm/yyyy-hh:mm`. */
  departs: string
  arrives: string
}

/** What the customer sees, in their currency. `airlineCents` − `veloxPaidCents` = `totalCents`, worked out by VeloxVerse. */
export interface FlightChangeQuote extends FlightDates {
  version: number
  flights: string
  airlineCents: number
  /** The airline's change fee inside `airlineCents`. */
  feeCents: number
  /** Velox's part of that fee (Flexi). */
  veloxPaidCents: number
  totalCents: number
  currency: string
  expiresAt: string
  expired: boolean
}

/** Staff only: the price as entered, and how it was converted. */
export interface FlightChangeQuoteDetail {
  airline: { dueCents: number; feeCents: number; currency: string }
  /** 1 unit of the airline's currency in the customer's. */
  fx?: { rate: number; provider: string; at: string }
  /** Missing = no Flexi help. */
  flexi?: { feePercent: number; capLeftCents: number; currency: string }
}

export interface FlightChangeOutcome {
  pnr: string
  tfBookingReference: string | null
  flights: FlightChangeLeg[]
  extrasKept: boolean
  previous?: (FlightDates & { pnr: string | null }) | null
}

export interface FlightChange {
  id: string
  reference: string
  orderNo: string
  bookingStatus: string | null
  route: string | null
  airline: string | null
  pnr: string | null
  supplier: string | null
  tfBookingReference: string | null
  status: FlightChangeStatus
  message: string | null
  requestedAt: string
  refundStatus: FlightChangeRefundStatus
  payable: boolean
  /** null on a paid change = it cost the customer nothing. */
  paymentId: string | null
  /** API = VeloxVerse makes it with the airline by itself; STAFF_REQUEST = staff do. */
  mode: 'STAFF_REQUEST' | 'API'
  underReview: boolean
  /** Set when an online change needs a person. */
  reviewReason: string | null
  /** When an online change was sent to the airline; null = not sent. */
  sentAt: string | null
  newTfBookingReference: string | null
  lastAirlineStatus: string | null
  outcome: FlightChangeOutcome | null
  oldDates: FlightDates
  newDates: FlightDates
  quote: FlightChangeQuote | null
  quoteDetail: FlightChangeQuoteDetail | null
  customerNote: string | null
  staffNote: string | null
  handledBy: string | null
  history: CancellationHistoryEntry[]
}

// ── Changes and cancellations made by airlines ──────────────────────
export type AirlineChangeSeverity = 'MINOR' | 'MAJOR' | 'CANCELLED' | 'REVIEW'
export type AirlineChangeStatus = 'INFO' | 'WAITING_CUSTOMER' | 'WAITING_STAFF' | 'DONE' | 'SUPERSEDED'
export type AirlineChangeOutcome = 'ACCEPTED_WITH_AIRLINE' | 'FLIGHTS_CHANGED' | 'CANCELLED_WITH_AIRLINE' | 'NO_ACTION_NEEDED'

export interface AirlineChange {
  id: string
  reference: string
  severity: AirlineChangeSeverity
  status: AirlineChangeStatus
  reasons: string[]
  before: FlightLeg[]
  after: FlightLeg[]
  /** The flights first booked, once the airline changed them. */
  originalFlights: FlightLeg[] | null
  airlineStatus: string | null
  airlineActions: { required: boolean; options: { type: string; remarks: string[] }[] } | null
  foundAt: string
  /** When the customer could first see it; null = not told. */
  sharedAt: string | null
  emailStatus: string
  customer: { choice: 'ACCEPT' | 'CHANGE' | 'CANCEL' | null; note: string | null; answeredAt: string | null }
  staff: { outcome: AirlineChangeOutcome | null; note: string | null; handledBy: string | null; handledAt: string | null }
  history: CancellationHistoryEntry[]
  orderNo: string | null
  bookingStatus: string | null
  route: string | null
  departureDate: string | null
  airline: string | null
  supplier: string | null
  pnr: string | null
  tfBookingReference: string | null
  /** Only on the detail: off, read (staff only) or on. */
  mode?: string
}

export interface AirlineChangeListData {
  rows: AirlineChange[]
  total: number
  page: number
  limit: number
  mode: string
}

export interface AirlineChangeListParams {
  /** Only `true` is accepted: waiting for the customer or staff, oldest first. */
  open?: true
  severity?: AirlineChangeSeverity
  status?: AirlineChangeStatus
  orderNo?: string
  page?: number
  limit?: number
}

export interface CloseAirlineChangeInput {
  outcome: AirlineChangeOutcome
  note: string
}

export interface FlightChangeListData {
  rows: FlightChange[]
  total: number
  page: number
  limit: number
}

export interface FlightChangeListParams {
  /** Only `true` is accepted: still being worked, oldest first. */
  open?: true
  /** Only `true` is accepted: online changes that need staff. */
  review?: true
  status?: FlightChangeStatus
  orderNo?: string
  page?: number
  limit?: number
}

export interface QuoteFlightChangeInput {
  flights: string
  /** Everything the airline asks, and the change fee inside it — airline currency, cents. */
  dueCents: number
  feeCents: number
  currency: string
  expiresAt: string
  /** Only when other dates than the customer's are offered. */
  departureDate?: string
  returnDate?: string
  note?: string
  confirmedWithSupplier: true
}

export interface CompleteFlightChangeInput {
  pnr: string
  tfBookingReference?: string
  flights: FlightChangeLeg[]
  extrasKept: boolean
  note: string
  confirmedWithSupplier: true
}

export interface OpenFlightChangeInput {
  departureDate: string
  /** Round trips only. */
  returnDate?: string
  note: string
}

// ── Flight cancellations (/admin/travel/flight-cancellations) ───────
export type FlightCancellationStatus =
  | 'REQUESTED'
  | 'STARTING'
  | 'IN_PROGRESS'
  | 'UNCONFIRMED'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REJECTED'
  | 'WITHDRAWN'

export type FlightCancellationRefundStatus = 'NONE' | 'PENDING_DECISION' | 'PENDING' | 'ISSUED' | 'NOT_DUE' | 'REVIEW'

/** API = cancelled through TravelFusion; STAFF_REQUEST = staff cancel with the airline and record the outcome. */
export type FlightCancellationMode = 'API' | 'STAFF_REQUEST'

/** Amounts exactly as VeloxVerse sends them — cents, in `currency`. Never added up in the CRM. */
export interface CancellationAmounts {
  currency: string
  paidCents: number
  refundCents: number
  feeCents: number
  /** Customer amounts only: the part of `feeCents` that is Velox's, not the airline's. */
  veloxKeptCents?: number
  /** Customer amounts only: the part of the airline's fee Velox pays (Flexi). `feeCents` is already lower by it. */
  veloxPaidCents?: number
}

export interface CancellationHistoryEntry {
  at: string
  event: string
  /** `customer`, `system` or `staff:<email>`. */
  by: string
  note?: string | null
  data?: unknown
}

export interface FlightCancellation {
  id: string
  reference: string
  orderNo: string
  route: string
  departureDate: string
  supplier: string | null
  /** "Air Asia" / "AK". Missing on an older VeloxVerse. Not `airline`: that holds the airline's amounts. */
  airlineName?: string | null
  airlineCode?: string | null
  mode: FlightCancellationMode
  status: FlightCancellationStatus
  refundStatus: FlightCancellationRefundStatus
  message: string | null
  bookingStatus: string | null
  tfBookingReference: string | null
  supplierCancelRef: string | null
  customerNote: string | null
  staffNote: string | null
  resolvedBy: string | null
  needsReview: boolean
  reviewReason: string | null
  pollCount: number | null
  lastPolledAt: string | null
  requestedAt: string
  /** The airline's amounts, in the airline's currency. */
  airline: CancellationAmounts | null
  /** What it means for the customer's payment. */
  customer: CancellationAmounts | null
  preview: unknown
  outcome: unknown
  refund: unknown
  history: CancellationHistoryEntry[]
}

export interface FlightCancellationListData {
  rows: FlightCancellation[]
  total: number
  page: number
  limit: number
}

export interface FlightCancellationListParams {
  status?: FlightCancellationStatus
  refundStatus?: FlightCancellationRefundStatus
  /** Only `true` is accepted. */
  needsReview?: true
  page?: number
  limit?: number
}

export type RecordCancellationOutcomeInput =
  | {
      outcome: 'CANCELLED'
      refundCents: number
      feeCents: number
      currency?: string
      supplierCancelRef?: string
      note: string
      confirmedWithSupplier: true
    }
  | { outcome: 'REJECTED'; note: string; confirmedWithSupplier: true }

/** `GET /flight-bookings/:orderNo/cancellation-preview` — read only. */
export interface CancellationPreviewData {
  mode: FlightCancellationMode
  preview: { airline: CancellationAmounts; customer: CancellationAmounts | null } | null
  /** Why the booking can't be cancelled at all now; null when it can, in either mode. */
  problem: string | null
}

/** The amounts staff just saw in the preview, sent back so the server can detect a moved quote. */
export interface CancelThroughApiInput {
  refundCents: number
  feeCents: number
  currency: string
}


// ── eSIM compatible devices ─────────────────────────────────────────
/** One brand in VeloxVerse's "does my device support eSIM" list. */
export interface EsimDeviceGuide {
  id: string
  brand: string
  slug: string
  sortOrder: number
  hasSteps: boolean
  steps: string[]
  supportedModels: string[]
  isActive: boolean
  updatedAt: string
}
export type EsimDeviceGuideInput = Omit<EsimDeviceGuide, 'id' | 'updatedAt'>

// ── Notifications staff send ────────────────────────────────────────
export type VVNotificationType = 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR'
export interface SendNotificationInput {
  /** Same id twice = sent once. */
  requestId: string
  /** null = every active customer. */
  userId: string | null
  title: string
  message: string
  type: VVNotificationType
}
export interface NotificationSend {
  id: string
  audience: 'ALL' | 'USER'
  customer: { id: string; email: string; name: string | null } | null
  title: string
  message: string
  type: VVNotificationType
  recipients: number
  sentByEmail: string | null
  createdAt: string
}
export interface NotificationSendsPage {
  sends: NotificationSend[]
  pagination: VVPagination
}
