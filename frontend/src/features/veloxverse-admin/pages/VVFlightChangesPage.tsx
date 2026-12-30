// Flight date changes: what needs review first, then paid changes still to be made, then the rest.
import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarClock, CheckCircle2 } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Skeleton from '@/components/ui/Skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs'
import { auditError } from '../audit'
import { useMediaQuery } from '../components/vv-audit/useMediaQuery'
import { relativeTime } from '../flightBookings'
import {
  CHANGE_STATUSES,
  byUrgency,
  changeModeLabel,
  changeReviewLabel,
  changeStatusMeta,
  datesText,
  flightChangePath,
  leavesSoon,
  needsReview,
  priceExpired,
  statusLabel,
} from '../flightChanges'
import { useChangeQueue, useChangeReviewCount, useVVFlightChanges } from '../hooks/useVVFlightChanges'
import { formatDateTime } from '../utils'
import type { FlightChange } from '../types'

const LIMIT = 20
const MAX = 100
const TABS = ['open', 'review', 'all'] as const
type Tab = (typeof TABS)[number]

const controlClass =
  'h-9 rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 sm:text-sm'

function Dates({ row }: { row: FlightChange }) {
  return (
    <>
      <span className="block text-gray-500">{datesText(row.oldDates)}</span>
      <span className="block font-medium text-gray-900">→ {datesText(row.quote ?? row.newDates)}</span>
      {leavesSoon(row) && <span className="block text-xs font-semibold text-red-700">Departs within 48 hours</span>}
    </>
  )
}

function Status({ row }: { row: FlightChange }) {
  const meta = changeStatusMeta(row)
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge variant={meta.variant}>{meta.label}</Badge>
      {row.reviewReason && needsReview(row) && <span className="text-xs font-medium text-red-700">{changeReviewLabel(row.reviewReason)}</span>}
      {priceExpired(row) && <Badge variant="warning">Price expired</Badge>}
    </span>
  )
}

function Reference({ row, from }: { row: FlightChange; from: string }) {
  return (
    <Link
      to={flightChangePath(row.reference)}
      state={{ from }}
      className="rounded font-mono text-xs font-semibold text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      {row.reference}
    </Link>
  )
}

const Requested = ({ row }: { row: FlightChange }) => (
  <time dateTime={row.requestedAt} title={formatDateTime(row.requestedAt)} className="whitespace-nowrap">
    {relativeTime(row.requestedAt)}
  </time>
)

const rowTone = (row: FlightChange) => (needsReview(row) ? 'bg-red-50' : leavesSoon(row) || priceExpired(row) ? 'bg-amber-50/60' : '')

function ChangesTable({ rows, from }: { rows: FlightChange[]; from: string }) {
  return (
    <Card padding="none" className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50">
          <tr>
            {['Reference', 'Order', 'Route', 'Airline', 'Dates', 'Made by', 'Status', 'Requested'].map((h) => (
              <th key={h} scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((r) => (
            <tr key={r.id} className={rowTone(r)}>
              <td className="px-4 py-3"><Reference row={r} from={from} /></td>
              <td className="px-4 py-3 font-mono text-xs">{r.orderNo}</td>
              <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900">{r.route ?? '—'}</td>
              <td className="px-4 py-3">{r.airline ?? r.supplier ?? '—'}</td>
              <td className="whitespace-nowrap px-4 py-3"><Dates row={r} /></td>
              <td className="px-4 py-3">{changeModeLabel(r.mode)}</td>
              <td className="px-4 py-3"><Status row={r} /></td>
              <td className="px-4 py-3 text-gray-500"><Requested row={r} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

function ChangeCard({ row, from }: { row: FlightChange; from: string }) {
  return (
    <li className={`space-y-3 rounded-xl border p-4 text-sm shadow-sm ${needsReview(row) ? 'border-red-300' : 'border-gray-200'} ${rowTone(row) || 'bg-white'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Reference row={row} from={from} />
        <Status row={row} />
      </div>
      <div>
        <p className="font-medium text-gray-900">{row.route ?? '—'}</p>
        <Dates row={row} />
      </div>
      <p className="break-all text-xs text-gray-500">
        Order {row.orderNo} · {row.airline ?? row.supplier ?? '—'} · {changeModeLabel(row.mode)} · <Requested row={row} />
      </p>
    </li>
  )
}

export default function VVFlightChangesPage() {
  const [params, setParams] = useSearchParams()
  const showTable = useMediaQuery('(min-width: 1280px)')
  const tab: Tab = TABS.find((t) => t === params.get('tab')) ?? 'open'
  const status = CHANGE_STATUSES.find((s) => s === params.get('status'))
  const orderNo = params.get('orderNo') ?? ''
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const [typed, setTyped] = useState(orderNo)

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

  const reviewCount = useChangeReviewCount()
  const queue = useChangeQueue(tab === 'open')
  const review = useVVFlightChanges({ review: true, page: 1, limit: MAX }, { enabled: tab === 'review' })
  const all = useVVFlightChanges({ status, orderNo: orderNo || undefined, page, limit: LIMIT }, { enabled: tab === 'all' })
  const reads = tab === 'open' ? queue : [tab === 'review' ? review : all]

  // The two queue reads overlap (a paid change is in both) — merged by id.
  const rows = useMemo(() => {
    if (tab === 'all') return all.data?.rows ?? []
    const byId = new Map<string, FlightChange>()
    for (const q of tab === 'open' ? queue : [review]) for (const r of q.data?.rows ?? []) byId.set(r.id, r)
    return [...byId.values()].sort(byUrgency)
  }, [tab, all.data, queue, review])

  const isLoading = reads.some((q) => q.isLoading)
  const failed = reads.find((q) => q.isError)
  const failure = failed ? auditError(failed.error, 'Could not load date changes.') : null
  const truncated = tab !== 'all' && reads.some((q) => (q.data?.total ?? 0) > (q.data?.rows.length ?? 0))
  const from = params.toString()

  const search = (e: FormEvent) => {
    e.preventDefault()
    patch({ orderNo: typed.trim() || null })
  }

  return (
    <div className="max-w-full space-y-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg">
          <CalendarClock className="h-6 w-6" aria-hidden />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Date changes</h1>
          <p className="text-sm text-gray-500">Send the airline&apos;s price. Change the ticket with the airline only once the customer has paid.</p>
        </div>
      </div>

      <Tabs defaultValue="open" value={tab} onChange={(v) => patch({ tab: v === 'open' ? null : v })}>
        <TabsList className="overflow-y-hidden">
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="review">Needs review{reviewCount != null ? ` (${reviewCount})` : ''}</TabsTrigger>
          <TabsTrigger value="all">All date changes</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'all' && (
        <form onSubmit={search} className="flex flex-wrap items-center gap-2">
          <select aria-label="Status" value={status ?? ''} onChange={(e) => patch({ status: e.target.value })} className={`${controlClass} w-full sm:w-auto`}>
            <option value="">All statuses</option>
            {CHANGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          <input aria-label="Order number" placeholder="Order number" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={64} className={`${controlClass} w-full sm:w-52`} />
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
          {(status || orderNo) && (
            <button
              type="button"
              onClick={() => {
                setTyped('')
                patch({ status: null, orderNo: null })
              }}
              className="text-xs font-medium text-gray-500 hover:text-gray-800"
            >
              Clear filters
            </button>
          )}
        </form>
      )}

      {failure && (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure.forbidden ? "You don't have permission to see date changes." : failure.message}
            {failure.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => reads.forEach((q) => void q.refetch())}>
            Try again
          </Button>
        </Card>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading date changes">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        failure ? null : (
          <Card className="flex flex-col items-center gap-2 py-10 text-center text-sm text-gray-500">
            {tab !== 'all' && <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />}
            <p>{tab === 'open' ? 'No open date changes.' : tab === 'review' ? 'Nothing to review.' : 'No date changes found.'}</p>
          </Card>
        )
      ) : showTable ? (
        <ChangesTable rows={rows} from={from} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <ChangeCard key={r.id} row={r} from={from} />
          ))}
        </ul>
      )}

      {truncated && <p className="text-xs text-gray-500">Showing up to {MAX} of each list. Use “All date changes” to see the rest.</p>}
      {tab === 'all' && all.data && all.data.total > LIMIT && (
        <Pagination page={page} pageSize={LIMIT} total={all.data.total} onPageChange={(p) => patch({ page: p > 1 ? String(p) : null })} />
      )}
    </div>
  )
}
