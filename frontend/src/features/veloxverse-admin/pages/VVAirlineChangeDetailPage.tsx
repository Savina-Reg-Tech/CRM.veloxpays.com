// One change made by an airline: before and now, what the customer wants, and staff's record of what was agreed.
import { useId, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, ClipboardList, History, Info, MessageSquare, PlaneTakeoff } from 'lucide-react'
import { useToast } from '@/app/providers/ToastProvider'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Skeleton from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'
import { auditError } from '../audit'
import {
  AIRLINE_CHANGES_PATH,
  airlineStatusMeta,
  canClose,
  choiceLabel,
  emailLabel,
  leavesSoon,
  legLines,
  nextStep,
  outcomeLabel,
  outcomesFor,
  reasonLabel,
  severityMeta,
} from '../airlineChanges'
import AirlineChangeMode from '../components/flights/AirlineChangeMode'
import { Row, Section } from '../components/flights/FlightParts'
import { Field, inputClass } from '../components/flights/ResolveFlightDialog'
import { flightBookingPath, flightStatusMeta } from '../flightBookings'
import { NOTE_MAX, actorLabel, eventLabel } from '../flightCancellations'
import { noteError } from '../flightChanges'
import { useCloseAirlineChange, useVVAirlineChange } from '../hooks/useVVAirlineChanges'
import { formatDateTime } from '../utils'
import type { AirlineChange, AirlineChangeOutcome, FlightLeg } from '../types'

function Flights({ title, legs, empty }: { title: string; legs: FlightLeg[] | null; empty?: string }) {
  const lines = legLines(legs)
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</p>
      {lines.length === 0 ? (
        <p className="text-gray-600">{empty ?? 'Not known'}</p>
      ) : (
        <ul className="mt-1 space-y-1.5">
          {lines.map((l, i) => (
            <li key={i}>
              <span className="block font-medium text-gray-900">{l.flight}</span>
              <span className="block text-gray-600">{l.times}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function CloseForm({ c }: { c: AirlineChange }) {
  const uid = useId()
  const { showToast } = useToast()
  const mutation = useCloseAirlineChange(c.reference)
  const [outcome, setOutcome] = useState<AirlineChangeOutcome | ''>('')
  const [note, setNote] = useState('')
  const problem = mutation.isError ? auditError(mutation.error, 'It may not have been saved. Refresh before trying again.') : null
  const valid = outcome !== '' && !noteError(note)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid || mutation.isPending) return
    mutation.mutate({ outcome, note: note.trim() }, { onSuccess: () => showToast({ type: 'success', title: 'Airline change closed', message: 'The booking and any refund are handled on the booking page.' }) })
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-gray-600">Do the work with the airline first. This only records it: it doesn&apos;t change the ticket, cancel the booking or refund anyone.</p>
      <Field id={`${uid}-outcome`} label="What was agreed?">
        <select id={`${uid}-outcome`} value={outcome} onChange={(e) => setOutcome(e.target.value as AirlineChangeOutcome)} disabled={mutation.isPending} className={inputClass}>
          <option value="">Choose…</option>
          {outcomesFor(c).map((o) => (
            <option key={o} value={o}>
              {outcomeLabel(o)}
            </option>
          ))}
        </select>
      </Field>
      <Field id={`${uid}-note`} label="Note" hint={noteError(note) ?? 'Only staff see this.'}>
        <textarea id={`${uid}-note`} rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={mutation.isPending} className={cn(inputClass, 'resize-y')} />
      </Field>
      {problem && (
        <p role="alert" className="text-sm text-red-600">
          {problem.message}
        </p>
      )}
      <Button type="submit" loading={mutation.isPending} disabled={!valid || mutation.isPending}>
        Close this change
      </Button>
    </form>
  )
}

function Loaded({ c }: { c: AirlineChange }) {
  const step = nextStep(c)
  const booking = c.bookingStatus ? flightStatusMeta(c.bookingStatus) : null
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={severityMeta(c.severity).variant}>{severityMeta(c.severity).label}</Badge>
        <Badge variant={airlineStatusMeta(c.status).variant}>{airlineStatusMeta(c.status).label}</Badge>
        {leavesSoon(c) && <Badge variant="danger">Departs within 48 hours</Badge>}
      </div>
      {c.mode && <AirlineChangeMode mode={c.mode} />}
      {step && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
          <p className="min-w-0 break-words">{step}</p>
        </div>
      )}

      <Section icon={<PlaneTakeoff className="h-4 w-4" />} title="What the airline changed">
        <p className="mb-3 text-sm text-gray-700">{c.reasons.map(reasonLabel).join(' · ')}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Flights title="Before" legs={c.before} />
          <Flights title="Now" legs={c.severity === 'CANCELLED' ? [] : c.after} empty={c.severity === 'CANCELLED' ? 'Cancelled by the airline' : undefined} />
        </div>
        {c.originalFlights && (
          <div className="mt-3">
            <Flights title="As first booked" legs={c.originalFlights} />
          </div>
        )}
        <p className="mt-2 text-xs text-gray-500">Local airport times.</p>
      </Section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section icon={<MessageSquare className="h-4 w-4" />} title="Customer">
          <dl>
            <Row label="Told">{c.sharedAt ? formatDateTime(c.sharedAt) : 'Not yet'}</Row>
            <Row label="Email">{emailLabel(c.emailStatus)}</Row>
            <Row label="Answer">{choiceLabel(c.customer.choice) ?? 'None yet'}</Row>
            <Row label="Answered">{c.customer.answeredAt && formatDateTime(c.customer.answeredAt)}</Row>
          </dl>
          {c.customer.note && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.customer.note}</p>}
        </Section>
        <Section icon={<PlaneTakeoff className="h-4 w-4" />} title="Booking">
          <dl>
            <Row label="Order">
              {c.orderNo && (
                <Link to={flightBookingPath(c.orderNo)} className="break-all font-mono text-indigo-600 hover:underline">
                  {c.orderNo}
                </Link>
              )}
            </Row>
            <Row label="Booking status">{booking?.label}</Row>
            <Row label="Route">{c.route}</Row>
            <Row label="Airline">{c.airline ?? c.supplier}</Row>
            <Row label="PNR">{c.pnr && <span className="font-mono">{c.pnr}</span>}</Row>
            <Row label="TravelFusion booking ref">{c.tfBookingReference && <span className="break-all font-mono">{c.tfBookingReference}</span>}</Row>
            <Row label="Airline status">{c.airlineStatus}</Row>
            <Row label="Airline needs an answer">{c.airlineActions?.required && 'Yes'}</Row>
            <Row label="Airline offers">{c.airlineActions?.options.map((o) => [o.type, ...o.remarks].join(': ')).join(' · ')}</Row>
          </dl>
        </Section>
      </div>

      {canClose(c) && (
        <Section icon={<ClipboardList className="h-4 w-4" />} title="Record what was agreed">
          <CloseForm c={c} />
        </Section>
      )}
      {c.staff.outcome && (
        <Section icon={<ClipboardList className="h-4 w-4" />} title="What was agreed">
          <dl>
            <Row label="Outcome">{outcomeLabel(c.staff.outcome)}</Row>
            <Row label="By">{c.staff.handledBy}</Row>
            <Row label="When">{c.staff.handledAt && formatDateTime(c.staff.handledAt)}</Row>
          </dl>
          <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{c.staff.note}</p>
        </Section>
      )}

      <Section icon={<History className="h-4 w-4" />} title="History">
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
            </li>
          ))}
        </ol>
      </Section>
    </>
  )
}

function Detail({ reference }: { reference: string }) {
  const from = (useLocation().state as { from?: string } | null)?.from
  const { data: c, isLoading, isError, error, refetch, isFetching } = useVVAirlineChange(reference)
  const failure = isError ? auditError(error, 'Could not load this airline change.') : null
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link to={from ? `${AIRLINE_CHANGES_PATH}?${from}` : AIRLINE_CHANGES_PATH} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to airline changes
      </Link>
      <h1 className="break-all text-2xl font-bold text-gray-900">{reference}</h1>
      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading airline change">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : failure?.notFound ? (
        <Card className="py-10 text-center text-sm text-gray-500">Airline change not found.</Card>
      ) : (
        <>
          {failure && (
            <Card className="flex flex-col items-center gap-3 py-8 text-center">
              <p role="alert" className="text-sm text-red-600">
                {failure.forbidden ? "You don't have permission to see this airline change." : failure.message}
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
                Try again
              </Button>
            </Card>
          )}
          {c && <Loaded c={c} />}
        </>
      )}
    </div>
  )
}

export default function VVAirlineChangeDetailPage() {
  const { reference = '' } = useParams()
  return <Detail key={reference} reference={reference} />
}
