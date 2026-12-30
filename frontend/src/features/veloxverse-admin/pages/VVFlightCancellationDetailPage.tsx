// One flight cancellation: the request, the booking, the two statuses (cancellation and refund —
// always separate), the airline's and customer's amounts, the history, and — only while the
// airline's decision is still to be recorded — the "Record outcome" form.
import { type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Banknote, ClipboardList, History, Info, PlaneTakeoff } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Skeleton from '@/components/ui/Skeleton'
import { auditError, stuckDetailEntries } from '../audit'
import { RecordOutcomeForm } from '../components/flights/CancellationDialogs'
import { Banner } from '../components/pickdrop-emails/PdUI'
import { flightBookingPath, relativeTime, reviewReasonInfo } from '../flightBookings'
import {
  AIRLINE_AMOUNTS_NOTE,
  FLIGHT_CANCELLATIONS_PATH,
  actorLabel,
  airlineLabel,
  amountRows,
  amountsLine,
  cancellationStatusMeta,
  canRecordOutcome,
  departsSoon,
  eventLabel,
  modeLabel,
  refundStatusMeta,
  statusExplanation,
} from '../flightCancellations'
import { useVVFlightCancellation } from '../hooks/useVVFlightCancellations'
import { formatVisitDate } from '../loungeUtils'
import { formatDateTime } from '../utils'
import type { CancellationAmounts, FlightCancellation } from '../types'

function Section({ icon, title, children, className }: { icon: ReactNode; title: string; children: ReactNode; className?: string }) {
  return (
    <Card padding="sm" className={`min-w-0 ${className ?? ''}`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-900">
        <span className="text-gray-400" aria-hidden>
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === '' || children === false) return null
  return (
    <div className="flex flex-col gap-0.5 py-1.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-gray-900 sm:text-right">{children}</dd>
    </div>
  )
}

function Amounts({ title, amounts, note }: { title: string; amounts: CancellationAmounts; note?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</p>
      <dl>
        {amountRows(amounts).map(([label, amount]) => (
          <Row key={label} label={label}>
            {amount}
          </Row>
        ))}
      </dl>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  )
}

/** Small key/value rendering of an object VeloxVerse sent (outcome, refund, event data). */
function KeyValues({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const entries = stuckDetailEntries(value as Record<string, unknown>)
  if (!entries.length) return null
  return (
    <dl className="mt-1">
      {entries.map(([k, v]) => (
        <Row key={k} label={k}>
          {v}
        </Row>
      ))}
    </dl>
  )
}

function Detail({ reference }: { reference: string }) {
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const backTo = from ? `${FLIGHT_CANCELLATIONS_PATH}?${from}` : FLIGHT_CANCELLATIONS_PATH
  const { data: c, isLoading, isError, error, refetch, isFetching } = useVVFlightCancellation(reference)
  const failure = isError ? auditError(error, 'Could not load this cancellation.') : null

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to flight cancellations
      </Link>

      <header className="min-w-0">
        <h1 className="min-w-0 break-all text-2xl font-bold text-gray-900">{reference}</h1>
      </header>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading cancellation">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : failure?.notFound ? (
        <Card className="py-10 text-center text-sm text-gray-500">Cancellation not found.</Card>
      ) : !c ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure?.forbidden ? "You don't have permission to see this cancellation." : failure?.message}
            {failure?.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <Loaded c={c} stale={failure ? failure.message : null} onRetry={() => void refetch()} retrying={isFetching} />
      )}
    </div>
  )
}

function Loaded({ c, stale, onRetry, retrying }: { c: FlightCancellation; stale: string | null; onRetry: () => void; retrying: boolean }) {
  const status = cancellationStatusMeta(c.status)
  const refund = refundStatusMeta(c.refundStatus)
  const explanation = statusExplanation(c)
  const review = c.needsReview ? reviewReasonInfo(c.reviewReason) : null
  const soon = departsSoon(c.departureDate) && canRecordOutcome(c)
  const airline = amountsLine(c.airline)
  const airlineName = airlineLabel(c)
  const reason = [...c.history].reverse().find((h) => h.note)?.note

  return (
    <>
      {stale && (
        <Banner
          tone="warning"
          title="Couldn't refresh this cancellation — it may be out of date."
          action={
            <Button variant="outline" size="sm" onClick={onRetry} loading={retrying}>
              Try again
            </Button>
          }
        >
          {stale}
        </Banner>
      )}

      {soon && (
        <div className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden />
          <p className="text-sm font-semibold">This flight departs within 48 hours ({formatVisitDate(c.departureDate)}).</p>
        </div>
      )}

      {/* Two separate fields, side by side. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card padding="sm" className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Cancellation</p>
          <Badge variant={status.variant}>{status.label}</Badge>
          {c.message && <p className="break-words text-sm text-gray-600">{c.message}</p>}
        </Card>
        <Card padding="sm" className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Refund</p>
          <Badge variant={refund.variant}>{refund.label}</Badge>
          <p className="text-xs text-gray-500">
            {c.refundStatus === 'PENDING' || c.refundStatus === 'ISSUED'
              ? 'VeloxVerse works out and sends the refund; the airline’s fee is kept.'
              : 'No refund is promised to the customer until this shows processing or issued.'}
          </p>
        </Card>
      </div>

      {explanation && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          <p className="min-w-0 break-words">{explanation}</p>
        </div>
      )}

      {(review || (c.needsReview && c.reviewReason)) && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold">{review?.label ?? c.reviewReason}</p>
            {review?.check && <p className="text-sm">{review.check}</p>}
            {c.status === 'SUCCEEDED' && c.refundStatus === 'REVIEW' && (
              <Link to="/dashboard/veloxverse/refunds" className="mt-1 inline-block text-sm font-medium underline">
                Open the refund tools
              </Link>
            )}
          </div>
        </div>
      )}

      {canRecordOutcome(c) && (
        <Section icon={<ClipboardList className="h-4 w-4" />} title="Record outcome">
          <RecordOutcomeForm key={c.reference} cancellation={c} />
        </Section>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section icon={<PlaneTakeoff className="h-4 w-4" />} title="Booking">
          <dl>
            <Row label="Order">
              <Link to={flightBookingPath(c.orderNo)} className="font-mono text-indigo-600 hover:underline">
                {c.orderNo}
              </Link>
            </Row>
            <Row label="Route">{c.route}</Row>
            <Row label="Departure">{formatVisitDate(c.departureDate)}</Row>
            {airlineName ? (
              <Row label="Airline">
                {airlineName}
                {c.supplier && <span className="block break-all text-xs font-normal text-gray-500">{c.supplier}</span>}
              </Row>
            ) : (
              <Row label="Supplier">{c.supplier}</Row>
            )}
            <Row label="Booking status">{c.bookingStatus}</Row>
            <Row label="Mode">{modeLabel(c.mode)}</Row>
            <Row label="TravelFusion booking ref">{c.tfBookingReference && <span className="break-all font-mono">{c.tfBookingReference}</span>}</Row>
            <Row label="Airline cancellation ref">{c.supplierCancelRef && <span className="break-all font-mono">{c.supplierCancelRef}</span>}</Row>
            <Row label="Requested">
              <span title={formatDateTime(c.requestedAt)}>{relativeTime(c.requestedAt)}</span>
            </Row>
            <Row label="Closed by">{c.resolvedBy && actorLabel(c.resolvedBy)}</Row>
            {c.mode === 'API' && c.status === 'UNCONFIRMED' && (
              <Row label="Status checks">
                {c.pollCount ?? 0}
                {c.lastPolledAt ? ` · last ${relativeTime(c.lastPolledAt)}` : ''}
              </Row>
            )}
          </dl>
        </Section>

        <div className="min-w-0 space-y-4">
          <Section icon={<ClipboardList className="h-4 w-4" />} title="Notes">
            <p className="text-xs text-gray-500">Customer note</p>
            <p className="mb-2 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.customerNote || 'None'}</p>
            <p className="text-xs text-gray-500">Staff note</p>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.staffNote || reason || 'None'}</p>
          </Section>

          {(airline || c.customer) && (
            <Section icon={<Banknote className="h-4 w-4" />} title="Amounts">
              <div className="space-y-2">
                {c.airline && <Amounts title="Airline" amounts={c.airline} note={AIRLINE_AMOUNTS_NOTE} />}
                {c.customer && (
                  <Amounts
                    title="Customer’s payment"
                    amounts={c.customer}
                    note="What this means for the customer’s payment, as worked out by VeloxVerse."
                  />
                )}
              </div>
            </Section>
          )}

          {(hasKeys(c.outcome) || hasKeys(c.refund)) && (
            <Section icon={<Banknote className="h-4 w-4" />} title="Outcome and refund details">
              <KeyValues value={c.outcome} />
              <KeyValues value={c.refund} />
            </Section>
          )}
        </div>
      </div>

      <Section icon={<History className="h-4 w-4" />} title="History">
        {c.history.length === 0 ? (
          <p className="text-sm text-gray-500">No history recorded.</p>
        ) : (
          <ol className="space-y-3">
            {c.history.map((h, i) => (
              <li key={i} className="border-l-2 border-gray-200 pl-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-semibold text-gray-900">{eventLabel(h.event)}</p>
                  <time dateTime={h.at} className="text-xs text-gray-500">
                    {formatDateTime(h.at)}
                  </time>
                </div>
                <p className="text-xs text-gray-500">{actorLabel(h.by)}</p>
                {h.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{h.note}</p>}
                <KeyValues value={h.data} />
              </li>
            ))}
          </ol>
        )}
      </Section>
    </>
  )
}

const hasKeys = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length > 0

export default function VVFlightCancellationDetailPage() {
  const { reference = '' } = useParams()
  // Keyed, so a message or half-typed form never carries over to another cancellation.
  return <Detail key={reference} reference={reference} />
}
