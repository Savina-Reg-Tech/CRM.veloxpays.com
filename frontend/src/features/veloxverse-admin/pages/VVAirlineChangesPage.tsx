// Flights airlines changed or cancelled after booking. Open first, oldest first.
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, PlaneTakeoff } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Pagination from '@/components/ui/Pagination'
import Skeleton from '@/components/ui/Skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/Tabs'
import { auditError } from '../audit'
import { AIRLINE_CHANGE_STATUSES, SEVERITIES, airlineChangePath, airlineStatusMeta, choiceLabel, leavesSoon, reasonLabel, severityMeta } from '../airlineChanges'
import AirlineChangeMode from '../components/flights/AirlineChangeMode'
import { useMediaQuery } from '../components/vv-audit/useMediaQuery'
import { relativeTime } from '../flightBookings'
import { useVVAirlineChanges } from '../hooks/useVVAirlineChanges'
import { formatVisitDate } from '../loungeUtils'
import { formatDateTime } from '../utils'
import type { AirlineChange } from '../types'

const LIMIT = 20
const controlClass =
  'h-9 rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-700 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100 sm:text-sm'

const Reference = ({ row, from }: { row: AirlineChange; from: string }) => (
  <Link to={airlineChangePath(row.reference)} state={{ from }} className="rounded font-mono text-xs font-semibold text-indigo-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
    {row.reference}
  </Link>
)
const What = ({ row }: { row: AirlineChange }) => (
  <span className="flex flex-col items-start gap-1">
    <Badge variant={severityMeta(row.severity).variant}>{severityMeta(row.severity).label}</Badge>
    <span className="text-xs text-gray-600">{row.reasons.map(reasonLabel).join(' · ')}</span>
  </span>
)
const Status = ({ row }: { row: AirlineChange }) => (
  <span className="flex flex-col items-start gap-1">
    <Badge variant={airlineStatusMeta(row.status).variant}>{airlineStatusMeta(row.status).label}</Badge>
    {row.customer.choice && <span className="text-xs font-medium text-gray-700">{choiceLabel(row.customer.choice)}</span>}
  </span>
)
const Departs = ({ row }: { row: AirlineChange }) => (
  <>
    <span className="block">{row.departureDate ? formatVisitDate(row.departureDate) : '—'}</span>
    {leavesSoon(row) && <span className="block text-xs font-semibold text-red-700">Departs within 48 hours</span>}
  </>
)
const Found = ({ row }: { row: AirlineChange }) => (
  <time dateTime={row.foundAt} title={formatDateTime(row.foundAt)} className="whitespace-nowrap">
    {relativeTime(row.foundAt)}
  </time>
)
const tone = (row: AirlineChange) => (leavesSoon(row) ? 'bg-red-50' : '')

export default function VVAirlineChangesPage() {
  const [params, setParams] = useSearchParams()
  const showTable = useMediaQuery('(min-width: 1280px)')
  const all = params.get('tab') === 'all'
  const severity = SEVERITIES.find((s) => s === params.get('severity'))
  const status = AIRLINE_CHANGE_STATUSES.find((s) => s === params.get('status'))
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

  const { data, isLoading, isError, error, refetch } = useVVAirlineChanges(all ? { severity, status, orderNo: orderNo || undefined, page, limit: LIMIT } : { open: true, page, limit: LIMIT })
  const rows = data?.rows ?? []
  const failure = isError ? auditError(error, 'Could not load airline changes.') : null
  const from = params.toString()
  const search = (e: FormEvent) => {
    e.preventDefault()
    patch({ orderNo: typed.trim() || null })
  }

  return (
    <div className="max-w-full space-y-5">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-lg">
          <PlaneTakeoff className="h-6 w-6" aria-hidden />
        </div>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">Airline changes</h1>
          <p className="text-sm text-gray-500">Flights the airline changed or cancelled after booking. Nothing is cancelled or refunded by itself: settle it with the airline, then close it here.</p>
        </div>
      </div>

      {data && <AirlineChangeMode mode={data.mode} />}

      <Tabs defaultValue="open" value={all ? 'all' : 'open'} onChange={(v) => patch({ tab: v === 'all' ? 'all' : null })}>
        <TabsList className="overflow-y-hidden">
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="all">All airline changes</TabsTrigger>
        </TabsList>
      </Tabs>

      {all && (
        <form onSubmit={search} className="flex flex-wrap items-center gap-2">
          <select aria-label="Kind of change" value={severity ?? ''} onChange={(e) => patch({ severity: e.target.value })} className={`${controlClass} w-full sm:w-auto`}>
            <option value="">All kinds</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {severityMeta(s).label}
              </option>
            ))}
          </select>
          <select aria-label="Status" value={status ?? ''} onChange={(e) => patch({ status: e.target.value })} className={`${controlClass} w-full sm:w-auto`}>
            <option value="">All statuses</option>
            {AIRLINE_CHANGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {airlineStatusMeta(s).label}
              </option>
            ))}
          </select>
          <input aria-label="Order number" placeholder="Order number" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={64} className={`${controlClass} w-full sm:w-52`} />
          <Button type="submit" variant="outline" size="sm">
            Search
          </Button>
        </form>
      )}

      {failure ? (
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure.forbidden ? "You don't have permission to see airline changes." : failure.message}
            {failure.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </Card>
      ) : isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading airline changes">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 py-10 text-center text-sm text-gray-500">
          {!all && <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden />}
          <p>{all ? 'No airline changes found.' : 'No open airline changes.'}</p>
        </Card>
      ) : showTable ? (
        <Card padding="none" className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                {['Reference', 'Order', 'Route', 'Airline', 'Departs', 'What changed', 'Status', 'Found'].map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((r) => (
                <tr key={r.id} className={tone(r)}>
                  <td className="px-4 py-3"><Reference row={r} from={from} /></td>
                  <td className="px-4 py-3 font-mono text-xs">{r.orderNo ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900">{r.route ?? '—'}</td>
                  <td className="px-4 py-3">{r.airline ?? r.supplier ?? '—'}</td>
                  <td className="whitespace-nowrap px-4 py-3"><Departs row={r} /></td>
                  <td className="px-4 py-3"><What row={r} /></td>
                  <td className="px-4 py-3"><Status row={r} /></td>
                  <td className="px-4 py-3 text-gray-500"><Found row={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id} className={`space-y-3 rounded-xl border border-gray-200 p-4 text-sm shadow-sm ${tone(r) || 'bg-white'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Reference row={r} from={from} />
                <Status row={r} />
              </div>
              <div>
                <p className="font-medium text-gray-900">{r.route ?? '—'}</p>
                <Departs row={r} />
              </div>
              <What row={r} />
              <p className="break-all text-xs text-gray-500">
                Order {r.orderNo ?? '—'} · {r.airline ?? r.supplier ?? '—'} · <Found row={r} />
              </p>
            </li>
          ))}
        </ul>
      )}

      {data && data.total > LIMIT && <Pagination page={page} pageSize={LIMIT} total={data.total} onPageChange={(p) => patch({ page: p > 1 ? String(p) : null })} />}
    </div>
  )
}
