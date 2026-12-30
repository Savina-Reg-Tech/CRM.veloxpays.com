// Flight cancellations: what customers (or staff) asked to cancel, and what needs a person.
// "Needs action" = open requests + anything flagged for review; "All" filters every cancellation.
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, PlaneTakeoff } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Skeleton from '@/components/ui/Skeleton'
import { Table } from '@/components/ui/Table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs'
import { auditError } from '../audit'
import { useMediaQuery } from '../components/vv-audit/useMediaQuery'
import {
  CANCELLATION_REFUND_STATUSES,
  CANCELLATION_STATUSES,
  airlineLabel,
  byOldestRequest,
  cancellationStatusMeta,
  departsSoon,
  flightCancellationPath,
  modeLabel,
  needsAction,
  refundStatusMeta,
  eventLabel,
} from '../flightCancellations'
import { relativeTime, reviewReasonInfo } from '../flightBookings'
import { useCancellationCounts, useCancellationQueue, useVVFlightCancellations } from '../hooks/useVVFlightCancellations'
import { formatVisitDate } from '../loungeUtils'
import { formatDateTime } from '../utils'
import type { FlightCancellation, FlightCancellationRefundStatus, FlightCancellationStatus } from '../types'

const LIMIT = 20

const selectClass =
  'h-9 rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-colors sm:text-sm'

function Chip({ meta }: { meta: { label: string; variant: Parameters<typeof Badge>[0]['variant'] } }) {
  return (
    <Badge variant={meta.variant} className="whitespace-nowrap">
      {meta.label}
    </Badge>
  )
}

/** Everything staff scan for in one cell: the two statuses stay separate, never merged. */
function Statuses({ row }: { row: FlightCancellation }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <Chip meta={cancellationStatusMeta(row.status)} />
      <Chip meta={refundStatusMeta(row.refundStatus)} />
    </span>
  )
}

function RouteAndDate({ row }: { row: FlightCancellation }) {
  const soon = departsSoon(row.departureDate)
  return (
    <>
      <span className="block whitespace-nowrap font-medium text-gray-900">{row.route}</span>
      <span className={`block text-xs ${soon ? 'font-semibold text-red-700' : 'text-gray-500'}`}>
        {formatVisitDate(row.departureDate)}
        {soon ? ' · departs within 48 hours' : ''}
      </span>
    </>
  )
}

/** The airline with the supplier under it; only the supplier when VeloxVerse sent no name. */
function Airline({ row }: { row: FlightCancellation }) {
  const airline = airlineLabel(row)
  if (!airline) return <>{row.supplier ?? '—'}</>
  return (
    <>
      <span className="block text-gray-900">{airline}</span>
      {row.supplier && <span className="block break-all text-xs text-gray-500">{row.supplier}</span>}
    </>
  )
}

function Requested({ row }: { row: FlightCancellation }) {
  return (
    <time dateTime={row.requestedAt} title={formatDateTime(row.requestedAt)} className="whitespace-nowrap">
      {relativeTime(row.requestedAt)}
    </time>
  )
}

const reviewText = (row: FlightCancellation) =>
  row.needsReview ? (reviewReasonInfo(row.reviewReason)?.label ?? (row.reviewReason ? eventLabel(row.reviewReason) : 'Needs review')) : null

/** A row needing attention is tinted: unconfirmed, or flagged, or leaving within 48 hours. */
const urgent = (row: FlightCancellation) => row.status === 'UNCONFIRMED' || (needsAction(row) && departsSoon(row.departureDate))

function CancellationCard({ row, from }: { row: FlightCancellation; from: string }) {
  const review = reviewText(row)
  return (
    <li>
      <Link
        to={flightCancellationPath(row.reference)}
        state={{ from }}
        className={`block h-full space-y-3 rounded-xl border p-4 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
          urgent(row) ? 'border-red-300 bg-red-50/40 hover:border-red-400' : 'border-gray-200 bg-white hover:border-indigo-300'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="min-w-0 break-all font-mono text-xs font-semibold text-indigo-600">{row.reference}</span>
          <Statuses row={row} />
        </div>
        <div className="min-w-0 text-sm">
          <RouteAndDate row={row} />
          {airlineLabel(row) && (
            <div className="mt-1">
              <Airline row={row} />
            </div>
          )}
          <p className="mt-1 break-all text-xs text-gray-500">
            Order {row.orderNo} · {modeLabel(row.mode)}
            {row.supplier && !airlineLabel(row) ? ` · ${row.supplier}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs">
          {review ? <span className="min-w-0 break-words font-medium text-amber-800">{review}</span> : <span />}
          <span className="text-gray-500">
            Requested <Requested row={row} />
          </span>
        </div>
      </Link>
    </li>
  )
}

function CountTile({ label, value, to, danger }: { label: string; value: number | undefined; to: string; danger?: boolean }) {
  return (
    <Link
      to={to}
      className="rounded-xl border border-gray-200 bg-white px-4 py-3 shadow-sm hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <span className="block text-xs font-medium text-gray-500">{label}</span>
      <span className={`block text-2xl font-bold ${value ? (danger ? 'text-red-600' : 'text-gray-900') : 'text-gray-300'}`}>{value ?? '—'}</span>
    </Link>
  )
}

export default function VVFlightCancellationsPage() {
  const [params, setParams] = useSearchParams()
  const showTable = useMediaQuery('(min-width: 1280px)')
  const tab = params.get('tab') === 'all' ? 'all' : 'action'
  const status = CANCELLATION_STATUSES.find((s) => s === params.get('status')) as FlightCancellationStatus | undefined
  const refundStatus = CANCELLATION_REFUND_STATUSES.find((s) => s === params.get('refund')) as FlightCancellationRefundStatus | undefined
  const reviewOnly = params.get('review') === '1'
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)

  const patch = (changes: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!('page' in changes)) next.delete('page')
        for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k))
        return next
      },
      { replace: true },
    )

  const counts = useCancellationCounts()
  const queue = useCancellationQueue()
  const all = useVVFlightCancellations(
    { status, refundStatus, needsReview: reviewOnly ? true : undefined, page, limit: LIMIT },
    { enabled: tab === 'all' },
  )

  // The two reads overlap (a flagged request is in both) — merge by id, oldest request first.
  const queueRows = useMemo(() => {
    const byId = new Map<string, FlightCancellation>()
    for (const q of queue) for (const r of q.data?.rows ?? []) byId.set(r.id, r)
    return [...byId.values()].sort(byOldestRequest)
  }, [queue])
  const queueLoading = queue.some((q) => q.isLoading)
  const queueError = queue.find((q) => q.isError)
  const queueTruncated = queue.some((q) => (q.data?.total ?? 0) > (q.data?.rows.length ?? 0))

  const rows = tab === 'action' ? queueRows : (all.data?.rows ?? [])
  const isLoading = tab === 'action' ? queueLoading : all.isLoading
  const loadError = tab === 'action' ? queueError?.error : all.isError ? all.error : null
  const failure = loadError ? auditError(loadError, 'Could not load flight cancellations.') : null
  const retry = () => (tab === 'action' ? queue.forEach((q) => void q.refetch()) : void all.refetch())
  const from = params.toString()
  const hasFilters = Boolean(status || refundStatus || reviewOnly)

  const columns = [
    {
      key: 'reference',
      header: 'Reference',
      render: (r: FlightCancellation) => (
        <Link
          to={flightCancellationPath(r.reference)}
          state={{ from }}
          className="rounded font-mono text-xs font-semibold text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {r.reference}
        </Link>
      ),
    },
    { key: 'order', header: 'Order', render: (r: FlightCancellation) => <span className="font-mono text-xs">{r.orderNo}</span> },
    { key: 'route', header: 'Route and date', render: (r: FlightCancellation) => <RouteAndDate row={r} /> },
    { key: 'airline', header: 'Airline / supplier', render: (r: FlightCancellation) => <Airline row={r} /> },
    { key: 'mode', header: 'Mode', render: (r: FlightCancellation) => <span className="text-xs">{modeLabel(r.mode)}</span> },
    { key: 'status', header: 'Cancellation · Refund', render: (r: FlightCancellation) => <Statuses row={r} /> },
    { key: 'requested', header: 'Requested', render: (r: FlightCancellation) => <Requested row={r} /> },
    {
      key: 'review',
      header: 'Review',
      render: (r: FlightCancellation) =>
        r.needsReview ? <Badge variant="warning">{reviewText(r) ?? 'Needs review'}</Badge> : <span className="text-gray-300">—</span>,
    },
  ]

  return (
    <div className="max-w-full space-y-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg">
          <PlaneTakeoff className="h-6 w-6" aria-hidden />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Flight cancellations</h1>
          <p className="text-sm text-gray-500">
            Cancel with the airline, then record what they decided. A request is not a cancellation until the airline confirms.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Cancellation counts">
        <CountTile label="Open requests" value={counts.requests} to="?tab=all&status=REQUESTED" />
        <CountTile label="Unconfirmed cancellations" value={counts.unconfirmed} to="?tab=all&status=UNCONFIRMED" danger />
        <CountTile label="Refunds needing review" value={counts.review} to="?tab=all&refund=REVIEW" danger />
      </div>

      <Tabs defaultValue="action" value={tab} onChange={(v) => patch({ tab: v === 'all' ? 'all' : null })}>
        <TabsList className="overflow-y-hidden">
          <TabsTrigger value="action">Needs action</TabsTrigger>
          <TabsTrigger value="all">All cancellations</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'all' && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Cancellation status" value={status ?? ''} onChange={(e) => patch({ status: e.target.value })} className={`${selectClass} w-full sm:w-auto`}>
            <option value="">All cancellation statuses</option>
            {CANCELLATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {cancellationStatusMeta(s).label}
              </option>
            ))}
          </select>
          <select aria-label="Refund status" value={refundStatus ?? ''} onChange={(e) => patch({ refund: e.target.value })} className={`${selectClass} w-full sm:w-auto`}>
            <option value="">All refund statuses</option>
            {CANCELLATION_REFUND_STATUSES.map((s) => (
              <option key={s} value={s}>
                {refundStatusMeta(s).label}
              </option>
            ))}
          </select>
          <label className="flex min-h-9 items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={reviewOnly} onChange={(e) => patch({ review: e.target.checked ? '1' : null })} className="h-4 w-4 rounded border-gray-300" />
            Needs review only
          </label>
          {hasFilters && (
            <button type="button" onClick={() => patch({ status: null, refund: null, review: null })} className="text-xs font-medium text-gray-500 hover:text-gray-800">
              Clear filters
            </button>
          )}
          {all.isFetching && !all.isLoading && <span className="text-xs text-gray-400">Refreshing…</span>}
        </div>
      )}

      {failure && (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure.forbidden ? "You don't have permission to see flight cancellations." : failure.message}
            {failure.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={retry}>
            Try again
          </Button>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading flight cancellations">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : failure ? null : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-10 text-center text-sm text-gray-500">
          {tab === 'action' ? (
            <>
              <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />
              <p>Nothing needs action.</p>
            </>
          ) : (
            <p>{hasFilters ? 'No cancellations match your filters.' : 'No cancellations yet.'}</p>
          )}
        </Card>
      ) : showTable ? (
        <Card padding="none">
          <Table columns={columns} data={rows} keyField="id" />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <CancellationCard key={r.id} row={r} from={from} />
          ))}
        </ul>
      )}

      {tab === 'action' && queueTruncated && (
        <p className="text-xs text-gray-500">Showing the oldest 100 of each list. Use “All cancellations” to see the rest.</p>
      )}
      {tab === 'all' && all.data && all.data.total > LIMIT && (
        <Pagination page={page} pageSize={LIMIT} total={all.data.total} onPageChange={(p) => patch({ page: p > 1 ? String(p) : null })} />
      )}
    </div>
  )
}
