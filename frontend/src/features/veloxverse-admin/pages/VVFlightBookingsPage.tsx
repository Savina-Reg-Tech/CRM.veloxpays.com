// VeloxVerse flight bookings (TravelFusion): the review queue ops work through, and every booking.
// Filters and the tab live in the URL, so they survive opening a booking and coming back.
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Plane, Search, X } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Skeleton from '@/components/ui/Skeleton'
import { Table } from '@/components/ui/Table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs'
import { useDebounce } from '@/hooks/useDebounce'
import { auditError } from '../audit'
import DateRangeFilter from '../components/reports/DateRangeFilter'
import { useMediaQuery } from '../components/vv-audit/useMediaQuery'
import {
  FLIGHT_STATUSES,
  flightBookingPath,
  flightStatusMeta,
  listPrice,
  paymentStateChip,
  relativeTime,
  reviewReasonInfo,
} from '../flightBookings'
import { cancellationStatusMeta, openCancellation } from '../flightCancellations'
import { useVVFlightBookings } from '../hooks/useVVFlightBookings'
import { formatVisitDate } from '../loungeUtils'
import { isReversedRange, rangeFromSearch, rangeParams, writeRangeToSearch, type ReportRange } from '../reportRange'
import { formatDateTime } from '../utils'
import type { FlightBookingRow } from '../types'

const LIMIT = 20

const selectClass =
  'h-9 rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 transition-colors sm:text-sm'

function StatusChip({ status, row }: { status: string; row?: FlightBookingRow }) {
  const m = flightStatusMeta(status)
  const pay = row ? paymentStateChip(row) : null
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Badge variant={m.variant} className="whitespace-nowrap">
        {m.label}
      </Badge>
      {pay && (
        <Badge variant={pay.variant} className="whitespace-nowrap">
          {pay.label}
        </Badge>
      )}
    </span>
  )
}

/** The booking status, and under it the cancellation while one is open. */
function Statuses({ row }: { row: FlightBookingRow }) {
  const cancellation = openCancellation(row)
  const meta = cancellation && cancellationStatusMeta(cancellation.status)
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusChip status={row.status} row={row} />
      {meta && (
        <Badge variant={meta.variant} className="whitespace-nowrap">
          {meta.label}
        </Badge>
      )}
    </span>
  )
}

function OrderLink({ row, from }: { row: FlightBookingRow; from: string }) {
  return (
    <Link
      to={flightBookingPath(row.orderNo)}
      state={{ from }}
      className="rounded font-mono text-xs font-semibold text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      {row.orderNo}
    </Link>
  )
}

function RouteAndDates({ row }: { row: FlightBookingRow }) {
  return (
    <>
      <span className="block whitespace-nowrap font-medium text-gray-900">
        {row.origin} → {row.destination}
      </span>
      <span className="block text-xs text-gray-500">
        {formatVisitDate(row.departureDate)}
        {row.returnDate ? ` – ${formatVisitDate(row.returnDate)}` : ' · one way'}
      </span>
    </>
  )
}

/** The airline, and the references quoted to it and to TravelFusion. */
function AirlineRefs({ row }: { row: FlightBookingRow }) {
  const travellers = row.travellers.adults + row.travellers.children + row.travellers.infants
  return (
    <span className="block text-xs text-gray-500">
      <span className="block text-sm text-gray-900">{row.airline || row.airlineCode || row.supplier || 'Unknown airline'}</span>
      <span className="block whitespace-nowrap">PNR {row.pnr || '—'}</span>
      <span className="block whitespace-nowrap">TF ref {row.tfBookingId || '—'}</span>
      <span className="block whitespace-nowrap">
        {travellers} passenger{travellers === 1 ? '' : 's'}
      </span>
    </span>
  )
}

/** Reason and age are only current while the booking is flagged. */
function FlaggedAt({ row }: { row: FlightBookingRow }) {
  if (!row.needsReview || !row.reviewFlaggedAt) return <span className="text-gray-300">—</span>
  return (
    <time dateTime={row.reviewFlaggedAt} title={formatDateTime(row.reviewFlaggedAt)} className="whitespace-nowrap">
      {relativeTime(row.reviewFlaggedAt)}
    </time>
  )
}

const reasonLabel = (row: FlightBookingRow) => (row.needsReview ? (reviewReasonInfo(row.reviewReason)?.label ?? 'Needs review') : null)

/** The phone / tablet form of a table row; the whole card opens the booking. */
function BookingCard({ row, from }: { row: FlightBookingRow; from: string }) {
  const reason = reasonLabel(row)
  return (
    <li>
      <Link
        to={flightBookingPath(row.orderNo)}
        state={{ from }}
        className="block h-full space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <span className="min-w-0 break-all font-mono text-xs font-semibold text-indigo-600">{row.orderNo}</span>
          <Statuses row={row} />
        </div>
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold text-gray-900">{row.customer.name || row.customer.email || 'Unknown customer'}</p>
          {row.customer.name && <p className="break-all text-xs text-gray-500">{row.customer.email}</p>}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-2 text-sm">
          <span className="min-w-0">
            <RouteAndDates row={row} />
          </span>
          <span className="text-right">
            <span className="block font-semibold text-gray-900">{listPrice(row).main}</span>
            {listPrice(row).sub && <span className="block text-xs text-gray-500">{listPrice(row).sub}</span>}
          </span>
        </div>
        <AirlineRefs row={row} />
        {reason && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs">
            <span className="min-w-0 break-words font-medium text-amber-800">{reason}</span>
            <span className="text-gray-500">
              Flagged <FlaggedAt row={row} />
            </span>
          </div>
        )}
      </Link>
    </li>
  )
}

export default function VVFlightBookingsPage() {
  const [params, setParams] = useSearchParams()
  // Narrower than this, with the menu open, the table would push its last columns off screen.
  const showTable = useMediaQuery('(min-width: 1280px)')
  const tab = params.get('tab') === 'all' ? 'all' : 'review'
  const q = params.get('q') ?? ''
  const status = FLIGHT_STATUSES.find((s) => s === params.get('status')) ?? ''
  const range = rangeFromSearch(params)
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)

  /** Applies changes to the URL; any change other than the page itself goes back to page 1. */
  const patch = (changes: Record<string, string | null>, writeRange?: ReportRange) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (!('page' in changes)) next.delete('page')
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        if (writeRange) writeRangeToSearch(next, writeRange)
        return next
      },
      { replace: true },
    )
  }

  // The box follows typing at once; the URL (and so the request) 400 ms later.
  const [search, setSearch] = useState(q)
  const writtenQ = useRef(q)
  const debounced = useDebounce(search, 400)
  useEffect(() => {
    // The URL changed from outside (menu link, Back): show what it says.
    if (q !== writtenQ.current) {
      writtenQ.current = q
      setSearch(q)
    }
  }, [q])
  useEffect(() => {
    const next = debounced.trim()
    if (debounced !== search || next === writtenQ.current) return
    writtenQ.current = next
    patch({ q: next })
    // Only a settled edit writes; `search` / `patch` changing alone must not.
  }, [debounced])

  const { data, isLoading, isError, error, isFetching, isPlaceholderData, refetch } = useVVFlightBookings({
    needsReview: tab === 'review' ? true : undefined,
    status: status || undefined,
    search: q || undefined,
    ...(isReversedRange(range) ? {} : rangeParams(range)),
    page,
    limit: LIMIT,
  })

  // Closing the last booking on the last page leaves that page empty — step back.
  const lastPage = data && !isPlaceholderData && data.bookings.length === 0 && page > 1 ? data.pagination.totalPages : null
  useEffect(() => {
    if (lastPage !== null && lastPage < page) patch({ page: lastPage > 1 ? String(lastPage) : null })
  }, [lastPage, page])

  const hasFilters = Boolean(search || status || range.preset !== 'all')
  const clearFilters = () => {
    writtenQ.current = ''
    setSearch('')
    patch({ q: null, status: null }, { preset: 'all' })
  }

  const from = params.toString()
  const needsReview = data?.summary.needsReview
  const rows = data?.bookings ?? []

  const columns = [
    { key: 'orderNo', header: 'Order', render: (r: FlightBookingRow) => <OrderLink row={r} from={from} /> },
    {
      key: 'customer',
      header: 'Customer',
      render: (r: FlightBookingRow) => (
        <span className="block max-w-[11rem]">
          <span className="block truncate text-gray-900">{r.customer.name || r.customer.email || 'Unknown customer'}</span>
          {r.customer.name && <span className="block truncate text-xs text-gray-500">{r.customer.email}</span>}
        </span>
      ),
    },
    { key: 'route', header: 'Route and dates', render: (r: FlightBookingRow) => <RouteAndDates row={r} /> },
    { key: 'airline', header: 'Airline and references', render: (r: FlightBookingRow) => <AirlineRefs row={r} /> },
    {
      key: 'fare',
      header: 'Price',
      render: (r: FlightBookingRow) => (
        <span className="block whitespace-nowrap">
          <span className="block text-gray-900">{listPrice(r).main}</span>
          {listPrice(r).sub && <span className="block text-xs text-gray-500">{listPrice(r).sub}</span>}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r: FlightBookingRow) => <Statuses row={r} /> },
    {
      key: 'reason',
      header: 'Review reason',
      render: (r: FlightBookingRow) => {
        const reason = reasonLabel(r)
        if (!reason) return <span className="text-gray-300">—</span>
        return (
          <span className="block text-xs">
            <span className="block font-medium text-gray-800">{reason}</span>
            <span className="block text-gray-500">
              Flagged <FlaggedAt row={r} />
            </span>
          </span>
        )
      },
    },
  ]

  const failure = isError ? auditError(error, 'Could not load flight bookings.') : null

  return (
    <div className="max-w-full space-y-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg">
          <Plane className="h-6 w-6" aria-hidden />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Flight bookings</h1>
          <p className="text-sm text-gray-500">Flights booked through TravelFusion. Check the flagged ones and record the final outcome.</p>
        </div>
      </div>

      <Tabs defaultValue="review" value={tab} onChange={(v) => patch({ tab: v === 'all' ? 'all' : null })}>
        <TabsList className="overflow-y-hidden">
          <TabsTrigger value="review" className="gap-2">
            Needs review
            {!!needsReview && (
              <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white">{needsReview}</span>
            )}
          </TabsTrigger>
          <TabsTrigger value="all">All bookings</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={200}
            placeholder="Order, PNR, supplier ref, customer…"
            aria-label="Search flight bookings"
            className={`${selectClass} w-full pl-8`}
          />
        </div>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => patch({ status: e.target.value })}
          className={`${selectClass} w-full sm:w-auto`}
        >
          <option value="">All statuses</option>
          {FLIGHT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {flightStatusMeta(s).label}
            </option>
          ))}
        </select>
        <DateRangeFilter value={range} onChange={(next) => patch({}, next)} />
        {hasFilters && (
          <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-800">
            <X className="h-3 w-3" aria-hidden /> Clear filters
          </button>
        )}
        {isFetching && !isLoading && <span className="text-xs text-gray-400">Refreshing…</span>}
      </div>

      {failure && (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure.forbidden ? "You don't have permission to see flight bookings." : failure.message}
            {failure.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading flight bookings">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : !data ? null : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-10 text-center text-sm text-gray-500">
          {tab === 'review' && !hasFilters ? (
            <>
              <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />
              <p>Nothing to review.</p>
            </>
          ) : (
            <p>{hasFilters ? 'No flight bookings match your filters.' : 'No flight bookings yet.'}</p>
          )}
        </Card>
      ) : showTable ? (
        <Card padding="none">
          <Table columns={columns} data={rows} keyField="orderNo" />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <BookingCard key={r.orderNo} row={r} from={from} />
          ))}
        </ul>
      )}

      {data && data.pagination.total > LIMIT && (
        <Pagination page={page} pageSize={LIMIT} total={data.pagination.total} onPageChange={(p) => patch({ page: p > 1 ? String(p) : null })} />
      )}
    </div>
  )
}
