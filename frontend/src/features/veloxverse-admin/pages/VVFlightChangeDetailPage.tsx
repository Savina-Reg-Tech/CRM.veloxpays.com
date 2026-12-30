// One flight date change: old and new dates, the price as the customer sees it and as entered, the
// history, and only the actions the current status allows.
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Banknote, CalendarClock, CheckCircle2, ClipboardList, History, Info, PlaneTakeoff, Send } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Skeleton from '@/components/ui/Skeleton'
import { auditError } from '../audit'
import { CompleteChangeForm, QuoteChangeForm, RejectChangeDialog } from '../components/flights/ChangeForms'
import { Row, Section } from '../components/flights/FlightParts'
import { Banner } from '../components/pickdrop-emails/PdUI'
import { centsIn, flightBookingPath, flightStatusMeta, relativeTime } from '../flightBookings'
import { actorLabel, eventLabel } from '../flightCancellations'
import {
  FLIGHT_CHANGES_PATH,
  canRecordChange,
  canReject,
  canSendPrice,
  changeExplanation,
  changeModeLabel,
  changeRefundMeta,
  changeReviewLabel,
  changeReviewSteps,
  changeStatusMeta,
  datesText,
  leavesSoon,
  legTime,
  needsReview,
  priceExpired,
  quoteRows,
  sameDates,
} from '../flightChanges'
import { useVVFlightChange } from '../hooks/useVVFlightChanges'
import { formatDateTime } from '../utils'
import type { CancellationHistoryEntry, FlightChange } from '../types'

function DatesCard({ c }: { c: FlightChange }) {
  const offered = c.quote && !sameDates(c.quote, c.newDates) ? c.quote : null
  const box = 'rounded-lg border px-3 py-2.5'
  return (
    <Section icon={<CalendarClock className="h-4 w-4" />} title="Dates">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className={`${box} border-gray-200 bg-gray-50`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Old dates</p>
          <p className="font-medium text-gray-900">{datesText(c.oldDates)}</p>
        </div>
        <div className={`${box} border-indigo-200 bg-indigo-50/50`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">New dates {offered ? 'offered' : ''}</p>
          <p className="font-medium text-gray-900">{datesText(offered ?? c.newDates)}</p>
          {offered && <p className="text-xs text-gray-500">The customer asked for {datesText(c.newDates)}</p>}
        </div>
      </div>
    </Section>
  )
}

function PriceCard({ c }: { c: FlightChange }) {
  const { quote: q, quoteDetail: d } = c
  if (!q) return null
  const { airline, fx, flexi } = d ?? {}
  return (
    <Section icon={<Banknote className="h-4 w-4" />} title="Price">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">What the customer sees</p>
      <dl>
        <Row label="Flights">{q.flights}</Row>
        {quoteRows(q).map(([label, amount]) => (
          <Row key={label} label={label}>
            {amount}
          </Row>
        ))}
        <Row label="Airline's change fee inside it">{q.feeCents > 0 && centsIn(q.feeCents, q.currency)}</Row>
        <Row label="Valid until">
          {formatDateTime(q.expiresAt)}
          {priceExpired(c) && <span className="font-semibold text-red-700"> · expired</span>}
        </Row>
      </dl>
      {airline && (
        <>
          <p className="mt-3 border-t border-gray-100 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">As entered (staff only)</p>
          <dl>
            <Row label="Airline asks">{centsIn(airline.dueCents, airline.currency)}</Row>
            <Row label="Change fee inside it">{centsIn(airline.feeCents, airline.currency)}</Row>
            {fx && airline.currency !== q.currency && (
              <Row label="Rate used">
                1 {airline.currency} = {q.currency} {fx.rate}
                <span className="block text-xs font-normal text-gray-500">
                  {[fx.provider, formatDateTime(fx.at)].filter(Boolean).join(' · ')}
                </span>
              </Row>
            )}
            {flexi && (
              <Row label="Flexi help">
                {flexi.feePercent}% of the fee, up to {centsIn(flexi.capLeftCents, flexi.currency)}
              </Row>
            )}
          </dl>
        </>
      )}
    </Section>
  )
}

function OutcomeCard({ c }: { c: FlightChange }) {
  const o = c.outcome
  if (!o) return null
  return (
    <Section icon={<CheckCircle2 className="h-4 w-4 text-emerald-600" />} title="The change as made">
      <dl>
        <Row label="PNR"><span className="font-mono">{o.pnr}</span></Row>
        <Row label="PNR before">{o.previous?.pnr && <span className="font-mono">{o.previous.pnr}</span>}</Row>
        <Row label="New TravelFusion reference">{o.tfBookingReference && <span className="break-all font-mono">{o.tfBookingReference}</span>}</Row>
        <Row label="Seats, meals and bags">{o.extrasKept ? 'Carried over' : 'Not carried over'}</Row>
      </dl>
      <ul className="mt-2 space-y-1 border-t border-gray-100 pt-2 text-sm text-gray-700">
        {(o.flights ?? []).map((f, i) => (
          <li key={i}>
            <span className="font-mono font-medium">{f.flightNumber}</span> {f.origin} → {f.destination} · {legTime(f.departs)} to {legTime(f.arrives)}
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** The facts of a history entry worth reading; anything else stays in VeloxVerse. */
function historyFacts(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const d = data as Record<string, unknown>
  const text = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : '')
  const airline = d.airline as { dueCents?: number; currency?: string } | undefined
  return [
    typeof airline?.dueCents === 'number' && `Airline asks ${centsIn(airline.dueCents, airline.currency)}`,
    typeof d.totalCents === 'number' && `Customer pays ${centsIn(d.totalCents, text('currency'))}`,
    text('expiresAt') && `Valid until ${formatDateTime(text('expiresAt'))}`,
    text('departureDate') && datesText({ departureDate: text('departureDate'), returnDate: text('returnDate') || null }),
    text('pnr') && `PNR ${text('pnr')}`,
    text('reason') && changeReviewLabel(text('reason')),
    text('why'),
  ]
    .filter(Boolean)
    .join(' · ')
}

function HistoryCard({ history }: { history: CancellationHistoryEntry[] }) {
  return (
    <Section icon={<History className="h-4 w-4" />} title="History">
      {history.length === 0 ? (
        <p className="text-sm text-gray-500">No history recorded.</p>
      ) : (
        <ol className="space-y-3">
          {history.map((h, i) => {
            const facts = historyFacts(h.data)
            return (
              <li key={i} className="border-l-2 border-gray-200 pl-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-semibold text-gray-900">{eventLabel(h.event)}</p>
                  <time dateTime={h.at} className="text-xs text-gray-500">
                    {formatDateTime(h.at)}
                  </time>
                </div>
                <p className="text-xs text-gray-500">{actorLabel(h.by)}</p>
                {facts && <p className="text-sm text-gray-700">{facts}</p>}
                {h.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{h.note}</p>}
              </li>
            )
          })}
        </ol>
      )}
    </Section>
  )
}

function Loaded({ c }: { c: FlightChange }) {
  const [rejecting, setRejecting] = useState(false)
  const status = changeStatusMeta(c)
  const explanation = changeExplanation(c)
  const refund = c.status === 'FAILED' ? changeRefundMeta(c.refundStatus) : null
  const paid = c.status === 'PAID'
  const booking = c.bookingStatus ? flightStatusMeta(c.bookingStatus) : null

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={status.variant}>{status.label}</Badge>
        {priceExpired(c) && <Badge variant="warning">Price expired</Badge>}
        {leavesSoon(c) && <Badge variant="danger">Departs within 48 hours</Badge>}
        {refund && <Badge variant={refund.variant}>{refund.label}</Badge>}
      </div>
      {refund && (
        <p className="text-sm text-gray-600">
          {c.refundStatus === 'NONE' && !c.paymentId ? 'The customer paid nothing for this change.' : refund.text} The original booking stands.
        </p>
      )}

      {needsReview(c) && c.reviewReason && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-red-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden />
          <div className="min-w-0 text-sm">
            <p className="break-words font-semibold">{changeReviewLabel(c.reviewReason)}</p>
            <p className="break-words">{changeReviewSteps(c)}</p>
            <p className="mt-1 text-xs">VeloxVerse may still settle it first; this page updates by itself.</p>
          </div>
        </div>
      )}
      {explanation && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          <p className="min-w-0 break-words">{explanation}</p>
        </div>
      )}

      <DatesCard c={c} />

      {canRecordChange(c) && (
        <Section icon={<ClipboardList className="h-4 w-4" />} title="Record the change">
          <CompleteChangeForm change={c} />
        </Section>
      )}
      {canSendPrice(c) && (
        <Section icon={<Send className="h-4 w-4" />} title={c.quote ? 'Replace the price' : 'Send price'}>
          <QuoteChangeForm change={c} />
        </Section>
      )}
      {canReject(c) && (
        <Card padding="sm" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-gray-600">
            {paid ? 'The airline did not make the change? Record it here.' : 'The airline does not allow this change? Refuse it; the booking stands.'}
          </p>
          <Button variant="danger" className="min-h-11 shrink-0 sm:min-h-0" onClick={() => setRejecting(true)}>
            {paid ? (c.paymentId ? 'Not made, refund' : 'Not made') : "Can't be changed"}
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section icon={<PlaneTakeoff className="h-4 w-4" />} title="Booking">
          <dl>
            <Row label="Order">
              <Link to={flightBookingPath(c.orderNo)} className="break-all font-mono text-indigo-600 hover:underline">
                {c.orderNo}
              </Link>
            </Row>
            <Row label="Booking status">{booking?.label}</Row>
            <Row label="Route">{c.route}</Row>
            <Row label="Airline">{c.airline}</Row>
            <Row label="Supplier">{c.supplier}</Row>
            <Row label="PNR">{c.pnr && <span className="font-mono">{c.pnr}</span>}</Row>
            <Row label="TravelFusion booking ref">{c.tfBookingReference && <span className="break-all font-mono">{c.tfBookingReference}</span>}</Row>
            <Row label="Made by">{changeModeLabel(c.mode)}</Row>
            {c.mode === 'API' && (
              <>
                <Row label="Sent to the airline">{c.sentAt ? formatDateTime(c.sentAt) : 'Not sent'}</Row>
                <Row label="New TravelFusion ref">{c.newTfBookingReference && <span className="break-all font-mono">{c.newTfBookingReference}</span>}</Row>
                <Row label="Last airline status">{c.lastAirlineStatus}</Row>
              </>
            )}
            <Row label="Requested">
              <span title={formatDateTime(c.requestedAt)}>{relativeTime(c.requestedAt)}</span>
            </Row>
            <Row label="Handled by">{c.handledBy}</Row>
            <Row label="Payment ID">{c.paymentId && <span className="break-all font-mono text-xs">{c.paymentId}</span>}</Row>
          </dl>
          <p className="mt-2 text-xs text-gray-500">Customer note</p>
          <p className="mb-2 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.customerNote || 'None'}</p>
          <p className="text-xs text-gray-500">Staff note</p>
          <p className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.staffNote || 'None'}</p>
        </Section>
        <div className="min-w-0 space-y-4">
          <OutcomeCard c={c} />
          <PriceCard c={c} />
        </div>
      </div>

      <HistoryCard history={c.history ?? []} />

      {rejecting && canReject(c) && <RejectChangeDialog change={c} onClose={() => setRejecting(false)} />}
    </>
  )
}

function Detail({ reference }: { reference: string }) {
  const from = (useLocation().state as { from?: string } | null)?.from
  const { data: c, isLoading, isError, error, refetch, isFetching } = useVVFlightChange(reference)
  const failure = isError ? auditError(error, 'Could not load this date change.') : null
  const retry = (
    <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
      Try again
    </Button>
  )

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link to={from ? `${FLIGHT_CHANGES_PATH}?${from}` : FLIGHT_CHANGES_PATH} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to date changes
      </Link>
      <h1 className="break-all text-2xl font-bold text-gray-900">{reference}</h1>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading date change">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : failure?.notFound ? (
        <Card className="py-10 text-center text-sm text-gray-500">Date change not found.</Card>
      ) : !c ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure?.forbidden ? "You don't have permission to see this date change." : failure?.message}
            {failure?.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          {retry}
        </Card>
      ) : (
        <>
          {failure && (
            <Banner tone="warning" title="Couldn't refresh this date change — it may be out of date." action={retry}>
              {failure.message}
            </Banner>
          )}
          <Loaded c={c} />
        </>
      )}
    </div>
  )
}

export default function VVFlightChangeDetailPage() {
  const { reference = '' } = useParams()
  // Keyed, so a half-typed form never carries over to another change.
  return <Detail key={reference} reference={reference} />
}
