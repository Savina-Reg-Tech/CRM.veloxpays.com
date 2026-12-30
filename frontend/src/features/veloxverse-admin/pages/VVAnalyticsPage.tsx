import { useState, useMemo, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Car,
  Crown,
  Plane,
  ShoppingBag,
  Globe,
  Info,
  PlaneTakeoff,
  Search,
  Users,
  Utensils,
  Wifi,
} from 'lucide-react'
import Skeleton from '@/components/ui/Skeleton'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import DualAmount from '@/components/ui/DualAmount'
import { formatMoney } from '@/lib/utils'
import { LineChart, BarChart } from '../components/Charts'
import CardChargesPanel from '../components/CardChargesPanel'
import {
  ACTIVITY_TYPE_LABEL,
  activityTypeBadgeClass,
  activityTypeLabel,
  activityDirection,
  formatNativeSpend,
  timeAgo,
  getInitials,
  orderStatParts,
  statusBadgeVariant,
  ANALYTICS_CURRENCIES,
  ANALYTICS_CURRENCY_NAMES,
} from '../utils'
import {
  useVVOverview,
  useVVRevenue,
  useVVGrowth,
  useVVPopularPackages,
  useVVRecentOrdersFeed,
  useVVOrderStats,
  useVVCustomerSpending,
} from '../hooks/useVVAnalytics'
import type { CustomerSpending, RecentActivity } from '../types'

const PERIODS = ['7d', '30d', '90d']

/* ───────────────────── Stat Card ───────────────────── */
function StatCard({
  icon,
  label,
  value,
  tint,
  sub,
}: {
  icon: ReactNode
  label: string
  value: string
  tint: string
  sub?: string
}) {
  return (
    <div className="group relative flex items-center gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-all hover:shadow-md hover:border-gray-300">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tint} transition-transform group-hover:scale-110`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="break-words text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-500">{label}</p>
        {sub && <p className="text-[11px] text-gray-400">{sub}</p>}
      </div>
    </div>
  )
}

/* ───────────────────── Order Status Bars ───────────────────── */
const STATUS_COLORS: Record<string, string> = {
  COMPLETED: 'bg-emerald-500',
  SUCCEEDED: 'bg-emerald-500',
  APPROVED: 'bg-blue-500',
  BOOKING_IN_PROGRESS: 'bg-indigo-400',
  UNCONFIRMED: 'bg-amber-500',
  PENDING_CONFIRMATION: 'bg-amber-400',
  CONFIRMED: 'bg-blue-500',
  ACTIVE: 'bg-indigo-500',
  PENDING: 'bg-amber-400',
  CANCELLED: 'bg-red-400',
  FAILED: 'bg-red-500',
  NO_SHOW: 'bg-gray-400',
}

function OrderStatusBars({ byStatus }: { byStatus: Record<string, number> }) {
  const entries = Object.entries(byStatus).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])
  const max = Math.max(...entries.map(([, v]) => v), 1)
  const total = entries.reduce((s, [, v]) => s + v, 0)

  return (
    <div className="space-y-3">
      {entries.map(([status, count]) => {
        const pct = total > 0 ? ((count / total) * 100).toFixed(1) : '0'
        const color = STATUS_COLORS[orderStatParts(status).status] ?? 'bg-gray-300'
        return (
          <div key={status} className="group">
            <div className="mb-1 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate text-gray-700 font-medium">{orderStatParts(status).label}</span>
              <span className="shrink-0 text-gray-500 tabular-nums">
                {count} <span className="text-gray-400 text-xs">({pct}%)</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full ${color} transition-all duration-500`}
                style={{ width: `${(count / max) * 100}%` }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ───────────────────── Customer Initials Avatar ───────────────────── */
const AVATAR_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-fuchsia-100 text-fuchsia-700',
  'bg-sky-100 text-sky-700',
  'bg-rose-100 text-rose-700',
  'bg-teal-100 text-teal-700',
  'bg-violet-100 text-violet-700',
]

function avatarColor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}

/* ─────────────────── Main Page ─────────────────── */

export default function VVAnalyticsPage() {
  const navigate = useNavigate()
  const [period, setPeriod] = useState('30d')
  const [spendingSearch, setSpendingSearch] = useState('')
  // Drives every platform-wide aggregate below (Overview, revenue breakdown, the revenue chart,
  // Customer spending, Top eSIM packages) — the backend FX-converts each one into this currency
  // from whatever real currency each underlying booking was actually charged in. "Recent
  // activity" is intentionally NOT affected by this — it always shows each transaction's own
  // real currency, never converted, since that's the one place an admin needs the raw truth.
  // Defaults to AUD — the currency every card payment is actually processed in.
  const [currency, setCurrency] = useState('AUD')

  const overview = useVVOverview(currency)
  const revenue = useVVRevenue(period, currency)
  const growth = useVVGrowth(period)
  const popular = useVVPopularPackages(10, currency)
  const recent = useVVRecentOrdersFeed(50)
  const [activityType, setActivityType] = useState('')
  const orderStats = useVVOrderStats()
  const spending = useVVCustomerSpending(20, currency)

  // Every loaded page, oldest last. Rows are never deduped by order number — a refund row carries
  // its own REFUND-… number, and VeloxVerse never repeats a row across pages.
  const recentRows = useMemo(() => recent.data?.pages.flatMap((p) => p.orders) ?? [], [recent.data])
  // The filter covers the known types plus any new one VeloxVerse has started sending.
  const activityTypeOptions = useMemo(
    () => [...new Set([...Object.keys(ACTIVITY_TYPE_LABEL), ...recentRows.map((o) => o.type)])],
    [recentRows]
  )
  const visibleRecent = activityType ? recentRows.filter((o) => o.type === activityType) : recentRows

  const spendingCustomers = spending.data?.customers ?? []
  const packages = popular.data?.packages ?? []

  // filtered + ranked spending
  const filteredSpending = useMemo(() => {
    if (!spendingSearch.trim()) return spendingCustomers
    const q = spendingSearch.toLowerCase()
    return spendingCustomers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
    )
  }, [spendingCustomers, spendingSearch])

  const maxSpend = useMemo(
    () => Math.max(...spendingCustomers.map((c) => c.totalSpend), 1),
    [spendingCustomers]
  )

  // Native currencies the FX provider couldn't convert for this request, across every
  // aggregate panel — their amounts are excluded from the totals above rather than silently
  // added in unconverted (see analytics.service.ts's convertGroupedCentsTo).
  const fxSkippedCurrencies = useMemo(() => {
    const all = [
      ...(overview.data?.fxSkippedCurrencies ?? []),
      ...(revenue.data?.fxSkippedCurrencies ?? []),
      ...(popular.data?.fxSkippedCurrencies ?? []),
      ...(spending.data?.fxSkippedCurrencies ?? []),
    ]
    return [...new Set(all)]
  }, [overview.data, revenue.data, popular.data, spending.data])

  return (
    <div className="max-w-full space-y-6">
      {/* Header */}
      <div className="space-y-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 transition-colors hover:text-gray-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to dashboard
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg">
              <BarChart3 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
              <p className="text-sm text-gray-500">Revenue, growth, and customer spending across all services.</p>
            </div>
          </div>

          {/* Currency selector — converts the estimated panels (chart, spending, packages) via
              live FX rates. It never touches the real AUD card totals. */}
          <label className="flex max-w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 shadow-sm">
            <Globe className="h-4 w-4 shrink-0 text-gray-400" />
            <span className="shrink-0 text-xs font-medium text-gray-500">Show estimates in</span>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="min-w-0 bg-transparent text-sm font-semibold text-gray-900 focus:outline-none"
            >
              {ANALYTICS_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code} — {ANALYTICS_CURRENCY_NAMES[code]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Real AUD collected through Mint — kept above, and labelled differently from, the
       * FX-converted "estimated" revenue cards below so the two are never confused. */}
      <CardChargesPanel />

      {/* Note: totals below are converted, live, from each booking's real currency — this isn't
       * a caveat so much as an explanation of what "Show totals in" does. A separate warning
       * (below, conditional) covers the case where a specific currency's rate wasn't available. */}
      <div className="flex items-start gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
        <p className="text-xs text-indigo-700">
          The revenue chart, customer spending, and package revenue below are{' '}
          <strong>estimates</strong>: converted from each booking's customer currency into <strong>{currency}</strong>{' '}
          at today's FX rates. For the money actually collected on cards, use &ldquo;Card money collected
          (AUD)&rdquo; above. &ldquo;Recent activity&rdquo; shows each transaction in its own currency, with the
          AUD card charge underneath.
        </p>
      </div>

      {fxSkippedCurrencies.length > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p className="text-xs text-amber-700">
            Couldn&rsquo;t fetch a live FX rate for {fxSkippedCurrencies.join(', ')} right now — bookings in{' '}
            {fxSkippedCurrencies.length > 1 ? 'those currencies are' : 'that currency is'} excluded from the totals
            below rather than added in unconverted. Try reloading in a moment.
          </p>
        </div>
      )}

      {/* Overview — top row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {overview.isLoading ? (
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)
        ) : (
          <>
            <StatCard
              icon={<ShoppingBag className="h-5 w-5 text-emerald-500" />}
              tint="bg-emerald-50"
              label="Total orders & bookings"
              value={String(overview.data?.totalOrders ?? 0)}
            />
            <StatCard
              icon={<Users className="h-5 w-5 text-fuchsia-500" />}
              tint="bg-fuchsia-50"
              label="Active users"
              value={String(overview.data?.activeUsers ?? 0)}
            />
            <StatCard
              icon={<Wifi className="h-5 w-5 text-amber-500" />}
              tint="bg-amber-50"
              label="Active eSIMs"
              value={String(overview.data?.activeEsims ?? 0)}
            />
          </>
        )}
      </div>

      {/* Orders by service — counts only. Money per service is in the AUD "By service" table
       * above (real card money); the old FX-converted revenue cards were removed so no estimated
       * USD figure sits next to the real AUD ones. */}
      {!overview.isLoading && overview.data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <StatCard
            icon={<Wifi className="h-5 w-5 text-blue-500" />}
            tint="bg-blue-50"
            label="eSIM orders"
            value={String(overview.data.esimOrders)}
            sub={overview.data.topups ? `+ ${overview.data.topups} top-up${overview.data.topups === 1 ? '' : 's'}` : undefined}
          />
          <StatCard
            icon={<PlaneTakeoff className="h-5 w-5 text-violet-500" />}
            tint="bg-violet-50"
            label="Lounge bookings"
            value={String(overview.data.loungeBookings)}
          />
          <StatCard
            icon={<Utensils className="h-5 w-5 text-teal-500" />}
            tint="bg-teal-50"
            label="Benefit bookings"
            value={String(overview.data.benefitBookings)}
          />
          <StatCard
            icon={<Car className="h-5 w-5 text-rose-500" />}
            tint="bg-rose-50"
            label="Pick & Drop bookings"
            value={String(overview.data.transferBookings)}
          />
          <StatCard
            icon={<Plane className="h-5 w-5 text-indigo-500" />}
            tint="bg-indigo-50"
            label="Flight bookings"
            value={String(overview.data.flightBookings ?? '—')}
          />
          <StatCard
            icon={<Crown className="h-5 w-5 text-yellow-600" />}
            tint="bg-yellow-50"
            label="VeloxClub memberships"
            value={String(overview.data.clubMemberships ?? '—')}
          />
        </div>
      )}

      {/* Period selector */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">Period:</span>
        {PERIODS.map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`rounded-md px-3 py-1 text-sm font-medium transition-all ${
              period === p
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-900'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card padding="sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-900">Revenue — All Services (estimated, in {currency})</h2>
          {revenue.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <LineChart
              valuePrefix={`${currency} `}
              points={(revenue.data?.points ?? []).map((p) => ({ label: p.date, value: p.amount }))}
            />
          )}
        </Card>
        <Card padding="sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-900">New signups</h2>
          {growth.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <BarChart points={(growth.data?.points ?? []).map((p) => ({ label: p.date, value: p.count }))} />
          )}
        </Card>
      </div>

      {/* Order status breakdown — visual bars */}
      {orderStats.data && (
        <Card padding="sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Order & booking status</h2>
            <span className="text-xs text-gray-400">{orderStats.data.total} total</span>
          </div>
          <OrderStatusBars byStatus={orderStats.data.byStatus} />
        </Card>
      )}

      {/* ═══════════ Customer Spending Table ═══════════ */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-gray-900">Customer spending (top 20)</h2>
            <p className="text-xs text-gray-400 mt-0.5">Click a row to view customer details</p>
          </div>
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={spendingSearch}
              onChange={(e) => setSpendingSearch(e.target.value)}
              placeholder="Search customers…"
              className="h-8 w-full rounded-lg border sm:w-52 border-gray-200 bg-gray-50 pl-8 pr-3 text-sm text-gray-700 placeholder:text-gray-400 focus:border-indigo-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-colors"
            />
          </div>
        </div>

        {spending.isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
          </div>
        ) : filteredSpending.length === 0 ? (
          <p className="py-12 text-center text-sm text-gray-500">
            {spendingSearch ? 'No matching customers.' : 'No customer spending data yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50/50">
                  <th className="w-10 px-4 py-3 text-left text-xs font-semibold text-gray-400">#</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">Customer</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">eSIM</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Lounge</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Benefits</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Pick &amp; Drop</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Flights</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">VeloxClub</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider">Total</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap">Card charged (AUD)</th>
                  <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider" style={{ minWidth: 140 }}>Spend</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">Orders</th>
                  <th className="w-10 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filteredSpending.map((c: CustomerSpending) => {
                  const rank = spendingCustomers.indexOf(c) + 1
                  const barPct = maxSpend > 0 ? (c.totalSpend / maxSpend) * 100 : 0
                  return (
                    <tr
                      key={c.userId}
                      onClick={() => navigate(`/dashboard/veloxverse/users/${c.userId}`)}
                      className="cursor-pointer transition-colors hover:bg-indigo-50/40 group"
                    >
                      <td className="px-4 py-3 text-xs font-medium text-gray-400">{rank}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${avatarColor(c.name || c.email)}`}>
                            {getInitials(c.name || c.email)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-gray-900 group-hover:text-indigo-700 transition-colors">{c.name || 'Guest User'}</p>
                            <p className="truncate text-xs text-gray-500">{c.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{formatMoney(c.esimSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{formatMoney(c.loungeSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{formatMoney(c.benefitSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{formatMoney(c.transferSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{formatMoney(c.travelSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-500">{c.clubSpend === undefined ? '—' : formatMoney(c.clubSpend, currency)}</td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums font-semibold text-gray-900">
                        {formatMoney(c.totalSpend, currency)}
                        {c.nativeSpend && !(c.nativeSpend.length === 1 && c.nativeSpend[0].currency === spending.data?.currency) && (
                          <span className="block text-[11px] font-normal text-gray-500">Paid {formatNativeSpend(c.nativeSpend)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-sm tabular-nums text-gray-700 whitespace-nowrap">
                        {typeof c.cardCharged === 'number' ? formatMoney(c.cardCharged, c.cardChargeCurrency ?? 'AUD') : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-indigo-600 transition-all duration-500"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-sm tabular-nums text-gray-500">{c.orderCount}</td>
                      <td className="px-4 py-3 text-right">
                        <ArrowUpRight className="h-4 w-4 text-gray-300 group-hover:text-indigo-500 transition-colors" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* ═══════════ Top packages + Recent activity ═══════════ */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Top eSIM packages */}
        <Card padding="sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-900">Top eSIM packages</h2>
          {popular.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : packages.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">No sales yet.</p>
          ) : (
            <ul className="space-y-2">
              {packages.map((p, i) => {
                const topRevenue = Math.max(...packages.map((x) => x.revenue), 1)
                const pct = (p.revenue / topRevenue) * 100
                return (
                  <li key={p.packageCode} className="group">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-bold text-gray-400 bg-gray-100">
                          {i + 1}
                        </span>
                        <span className="truncate text-gray-900">{p.packageName ?? p.packageCode}</span>
                      </div>
                      <span className="shrink-0 text-right text-gray-500 tabular-nums">
                        {p.count} sold · {formatMoney(p.revenue, currency)}
                      </span>
                    </div>
                    <div className="mt-1 ml-7 h-1 overflow-hidden rounded-full bg-gray-100">
                      <div
                        className="h-full rounded-full bg-indigo-400/60 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* Recent activity */}
        <Card padding="sm">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-gray-900">Recent activity</h2>
              <p className="mt-0.5 text-[11px] text-gray-400">Customer&rsquo;s currency, with the AUD card charge underneath</p>
            </div>
            <select
              aria-label="Activity type"
              value={activityType}
              onChange={(e) => setActivityType(e.target.value)}
              className="shrink-0 rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All types</option>
              {activityTypeOptions.map((t) => (
                <option key={t} value={t}>{activityTypeLabel(t)}</option>
              ))}
            </select>
          </div>
          {recent.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : visibleRecent.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">
              {!activityType ? 'No activity yet.' : recent.hasNextPage ? 'None of this type loaded yet.' : 'No activity of this type.'}
            </p>
          ) : (
            <ul className="max-h-[36rem] space-y-1 overflow-y-auto">
              {visibleRecent.map((o: RecentActivity) => {
                const direction = activityDirection(o)
                const isCredit = direction === 'credit'
                const initials = getInitials(o.customer?.name ?? o.customer?.email)
                const colorClass = avatarColor(o.customer?.name ?? o.customer?.email ?? o.orderNo)
                return (
                  <li
                    key={`${o.type}:${o.orderNo}`}
                    className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-gray-50"
                  >
                    {/* Avatar */}
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${colorClass}`}>
                      {initials}
                    </div>
                    {/* Details */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <Badge className={`shrink-0 ${activityTypeBadgeClass(o.type)}`}>{activityTypeLabel(o.type)}</Badge>
                        <p className="truncate text-sm text-gray-900">{o.description}</p>
                      </div>
                      <div className="flex min-w-0 items-center gap-2 mt-0.5">
                        <p className="min-w-0 truncate text-xs text-gray-500">{o.customer?.email ?? '—'}</p>
                        <span className="text-gray-300">·</span>
                        <span className="shrink-0 text-[11px] text-gray-400">{timeAgo(o.createdAt)}</span>
                        {o.status && (
                          <>
                            <span className="text-gray-300">·</span>
                            <Badge variant={statusBadgeVariant(o.status)} className="shrink-0 text-[10px] px-1.5 py-0">
                              {o.status.replace(/_/g, ' ')}
                            </Badge>
                          </>
                        )}
                      </div>
                    </div>
                    {/* Amount */}
                    <DualAmount
                      className={`shrink-0 text-sm font-semibold ${isCredit ? 'text-emerald-600' : 'text-red-500'}`}
                      prefix={isCredit ? '+' : '−'}
                      amount={o.amountUsd}
                      currency={o.currency}
                      cardChargeAmount={o.cardChargeAmount}
                      cardChargeCurrency={o.cardChargeCurrency}
                      kind={o.type === 'REFUND' ? 'refunded' : 'charged'}
                    />
                  </li>
                )
              })}
            </ul>
          )}
          {/* Shown until VeloxVerse says there's nothing older (nextBefore: null) — a short page isn't the end. */}
          {recent.hasNextPage && (
            <div className="mt-2 flex justify-center">
              <Button variant="outline" size="sm" onClick={() => void recent.fetchNextPage()} loading={recent.isFetchingNextPage}>
                Load more
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
