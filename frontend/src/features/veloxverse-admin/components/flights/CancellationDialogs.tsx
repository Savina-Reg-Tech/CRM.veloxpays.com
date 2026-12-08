// The three actions on a flight cancellation. All start something real and can't be undone, so each
// is sent once (never retried) and shows the server's own message when it is refused.
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import Button from '@/components/ui/Button'
import Modal from '@/components/ui/Modal'
import { useToast } from '@/app/providers/ToastProvider'
import { cn } from '@/lib/utils'
import { auditError } from '../../audit'
import { centsIn } from '../../flightBookings'
import {
  EMPTY_OUTCOME_FORM,
  NOTE_MAX,
  NOTE_MIN,
  flightCancellationPath,
  outcomeBody,
  outcomeFormErrors,
  outcomeToast,
  type OutcomeChoice,
  type OutcomeField,
  type OutcomeForm,
} from '../../flightCancellations'
import { useCancelThroughApi, useOpenCancellationRequest, useRecordCancellationOutcome } from '../../hooks/useVVFlightCancellations'
import type { CancellationAmounts, CancellationPreviewData, FlightBookingDetail, FlightCancellation } from '../../types'
import { Field, inputClass } from './ResolveFlightDialog'

type ErrorInfo = ReturnType<typeof auditError>

const refMessage = (info: ErrorInfo) => (info.requestId ? `${info.message} (Ref: ${info.requestId})` : info.message)

/** No answer or a server error: it may or may not have been saved. */
function unsavedMessage(info: ErrorInfo): string {
  const what = info.status ? refMessage(info) : 'No response from the server.'
  return `${what.replace(/\.?$/, '.')} We couldn't confirm whether this was saved — check the status before trying again.`
}

// ── Record what the airline decided (cancellation detail page) ──────
const OUTCOME_FIELDS: OutcomeField[] = ['refund', 'fee', 'currency', 'supplierCancelRef', 'note', 'confirmedWithSupplier']
const isOutcomeField = (f: string): f is OutcomeField => (OUTCOME_FIELDS as string[]).includes(f)
// The names the server uses for the same inputs.
const SERVER_FIELD: Record<string, OutcomeField> = { refundCents: 'refund', feeCents: 'fee' }

export function RecordOutcomeForm({ cancellation }: { cancellation: FlightCancellation }) {
  const uid = useId()
  const { showToast } = useToast()
  const mutation = useRecordCancellationOutcome(cancellation.reference)
  const [outcome, setOutcome] = useState<OutcomeChoice>('CANCELLED')
  const [form, setForm] = useState<OutcomeForm>({ ...EMPTY_OUTCOME_FORM, currency: cancellation.airline?.currency ?? '' })
  const [touched, setTouched] = useState<Partial<Record<OutcomeField, boolean>>>({})
  const [serverErrors, setServerErrors] = useState<Partial<Record<OutcomeField, string>>>({})
  const [failure, setFailure] = useState('')
  const sending = useRef(false)

  const cancelled = outcome === 'CANCELLED'
  const errors = outcomeFormErrors(outcome, form)
  const busy = mutation.isPending
  const canSubmit = !busy && Object.keys(errors).length === 0

  const set = <K extends keyof OutcomeForm>(key: K, value: OutcomeForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    const field: OutcomeField = key === 'confirmed' ? 'confirmedWithSupplier' : (key as OutcomeField)
    setServerErrors((e) => ({ ...e, [field]: undefined }))
    setFailure('')
  }
  // Only once something was typed: an untouched box is never flagged.
  const touch = (field: OutcomeField, value: string) => {
    if (value) setTouched((t) => ({ ...t, [field]: true }))
  }
  const errorFor = (field: OutcomeField) => serverErrors[field] ?? (touched[field] ? errors[field] : undefined)
  const id = (name: string) => `${uid}-${name}`
  const describe = (field: OutcomeField, hasHint = false) => ({
    'aria-invalid': !!errorFor(field),
    'aria-describedby': errorFor(field) || hasHint ? `${id(field)}-msg` : undefined,
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const body = outcomeBody(outcome, form)
    if (!body || sending.current) return
    sending.current = true
    setFailure('')
    setServerErrors({})
    try {
      const updated = await mutation.mutateAsync(body)
      showToast(outcomeToast(updated))
    } catch (err) {
      const info = auditError(err, 'Something went wrong.')
      if (info.status === 400 || info.status === 422) {
        const byField: Partial<Record<OutcomeField, string>> = {}
        const other: string[] = []
        for (const f of info.fieldErrors) {
          const key = SERVER_FIELD[f.field] ?? f.field
          if (isOutcomeField(key)) byField[key] = f.message
          else other.push(f.message)
        }
        setServerErrors(byField)
        // A total that doesn't match the fare, a wrong currency…: the server's own words; nothing changed.
        if (!info.fieldErrors.length) setFailure(refMessage(info))
        else if (other.length) setFailure(other.join(' '))
      } else if (info.status === 409) {
        setFailure(`${refMessage(info)} The page has been reloaded.`)
      } else if (info.status === 404) {
        setFailure('Cancellation not found.')
      } else if (info.forbidden) {
        setFailure("You don't have permission to record this outcome.")
      } else {
        setFailure(unsavedMessage(info))
      }
    } finally {
      sending.current = false
    }
  }

  const paid = cancellation.airline

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Record outcome">
      <fieldset disabled={busy} className="space-y-2">
        <legend className="mb-1 text-sm font-medium text-gray-700">What did the airline decide?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ['CANCELLED', 'Cancelled', 'The airline cancelled it.'],
              ['REJECTED', 'Airline declined', "The airline won't cancel it. The booking stays confirmed."],
            ] as const
          ).map(([value, label, hint]) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm',
                outcome === value ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200 bg-white hover:bg-gray-50',
              )}
            >
              <input type="radio" name={id('outcome')} checked={outcome === value} onChange={() => setOutcome(value)} className="mt-0.5 h-4 w-4" />
              <span>
                <span className="block font-medium text-gray-900">{label}</span>
                <span className="block text-xs text-gray-500">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {cancelled && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            Enter what the airline told you, in <strong>the airline&apos;s currency</strong>. Refund plus fee must equal what was paid to the airline
            {paid ? ` (${centsIn(paid.paidCents, paid.currency)})` : ''}. VeloxVerse checks this and works out the customer&apos;s refund — don&apos;t calculate it.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field id={id('refund')} label="Airline refund" error={errorFor('refund')} hint="e.g. 8000.00 — 0 if none">
              <input
                id={id('refund')}
                inputMode="decimal"
                value={form.refund}
                onChange={(e) => set('refund', e.target.value)}
                onBlur={() => touch('refund', form.refund)}
                required
                autoComplete="off"
                className={inputClass}
                {...describe('refund', true)}
              />
            </Field>
            <Field id={id('fee')} label="Airline fee" error={errorFor('fee')} hint="e.g. 2000.00 — 0 if none">
              <input
                id={id('fee')}
                inputMode="decimal"
                value={form.fee}
                onChange={(e) => set('fee', e.target.value)}
                onBlur={() => touch('fee', form.fee)}
                required
                autoComplete="off"
                className={inputClass}
                {...describe('fee', true)}
              />
            </Field>
            <Field id={id('currency')} label="Currency (optional)" error={errorFor('currency')} hint="Defaults to the airline's currency">
              <input
                id={id('currency')}
                value={form.currency}
                onChange={(e) => set('currency', e.target.value)}
                onBlur={() => touch('currency', form.currency)}
                maxLength={3}
                autoComplete="off"
                autoCapitalize="characters"
                className={cn(inputClass, 'font-mono uppercase')}
                {...describe('currency', true)}
              />
            </Field>
          </div>
          <Field id={id('supplierCancelRef')} label="Airline cancellation reference (optional)" error={errorFor('supplierCancelRef')}>
            <input
              id={id('supplierCancelRef')}
              value={form.supplierCancelRef}
              onChange={(e) => set('supplierCancelRef', e.target.value)}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
              className={inputClass}
              {...describe('supplierCancelRef')}
            />
          </Field>
        </div>
      )}

      <Field
        id={id('note')}
        label="Note — how did you confirm this?"
        error={errorFor('note')}
        hint={`${NOTE_MIN}–${NOTE_MAX} characters · ${form.note.trim().length} entered`}
      >
        <textarea
          id={id('note')}
          value={form.note}
          onChange={(e) => set('note', e.target.value)}
          onBlur={() => touch('note', form.note)}
          required
          rows={3}
          maxLength={NOTE_MAX}
          className={cn(inputClass, 'resize-y')}
          {...describe('note', true)}
        />
      </Field>

      <div>
        <label htmlFor={id('confirm')} className="flex items-start gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-800">
          <input
            id={id('confirm')}
            type="checkbox"
            checked={form.confirmed}
            onChange={(e) => set('confirmed', e.target.checked)}
            required
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300"
            {...describe('confirmedWithSupplier')}
          />
          <span className="font-medium">I have checked this with the airline or TravelFusion.</span>
        </label>
        {errorFor('confirmedWithSupplier') && (
          <p id={`${id('confirmedWithSupplier')}-msg`} className="mt-1 text-xs text-red-600">
            {errorFor('confirmedWithSupplier')}
          </p>
        )}
      </div>

      {failure && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {failure}
        </div>
      )}

      <p className="text-xs text-gray-500">This is final and can&apos;t be undone. The customer is emailed.</p>
      <Button type="submit" variant={cancelled ? 'primary' : 'danger'} loading={busy} disabled={!canSubmit} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
        {cancelled ? 'Record: booking cancelled' : 'Record: airline declined'}
      </Button>
    </form>
  )
}

// ── Staff cancel through TravelFusion (booking page) ────────────────
function AmountsBlock({ title, amounts }: { title: string; amounts: CancellationAmounts }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</p>
      <dl className="mt-1 space-y-0.5 text-sm">
        {(
          [
            ['Paid', amounts.paidCents],
            ['Refund', amounts.refundCents],
            ['Fee kept by the airline', amounts.feeCents],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="flex items-baseline justify-between gap-3">
            <dt className="text-gray-500">{label}</dt>
            <dd className="font-semibold text-gray-900">{centsIn(cents, amounts.currency)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

type Quote = NonNullable<CancellationPreviewData['preview']>

/** The new quote the server sent with a 409 PREVIEW_CHANGED, when it has the expected shape. */
function quoteFromDetails(details: unknown): Quote | null {
  const p = (details as { preview?: Quote } | undefined)?.preview
  return p && typeof p === 'object' && p.airline && typeof p.airline.refundCents === 'number' ? p : null
}

export function CancelThroughApiDialog({ booking, quote: initial, onClose }: { booking: FlightBookingDetail; quote: Quote; onClose: () => void }) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const mutation = useCancelThroughApi(booking.orderNo)
  const [quote, setQuote] = useState<Quote>(initial)
  // Set when the airline's quote moved and the quote on screen could not be replaced.
  const [quoteLost, setQuoteLost] = useState(false)
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState('')
  const sending = useRef(false)
  const busy = mutation.isPending

  const close = () => {
    if (!busy) onClose()
  }

  const confirm = async () => {
    if (sending.current || quoteLost) return
    sending.current = true
    setFailure('')
    setNotice('')
    try {
      // Exactly the amounts on screen — the server compares them with the airline's quote.
      const result = await mutation.mutateAsync({
        refundCents: quote.airline.refundCents,
        feeCents: quote.airline.feeCents,
        currency: quote.airline.currency,
      })
      onClose()
      showToast({
        type: 'info',
        title: 'Cancellation started',
        message: 'TravelFusion is cancelling it. The booking is only cancelled once the airline confirms.',
      })
      if (result?.reference) navigate(flightCancellationPath(result.reference))
    } catch (err) {
      const info = auditError(err, 'Something went wrong.')
      if (info.status === 409 && info.code === 'PREVIEW_CHANGED') {
        // The airline's quote moved: show the new one and ask again — never send it on its own.
        const next = quoteFromDetails(info.details)
        if (next) setQuote(next)
        else setQuoteLost(true)
        setNotice(`${refMessage(info)} ${next ? 'Check the new amounts and confirm again.' : 'Close this and open it again to see the new quote.'}`)
      } else if (info.status === 409 || info.status === 400) {
        setFailure(refMessage(info))
      } else if (info.status === 404) {
        setFailure('Booking not found.')
      } else if (info.forbidden) {
        setFailure("You don't have permission to cancel this booking.")
      } else {
        setFailure(unsavedMessage(info))
      }
    } finally {
      sending.current = false
    }
  }

  return (
    <Modal
      open
      onClose={close}
      title="Cancel through TravelFusion"
      description={`${booking.orderNo} · ${booking.origin} → ${booking.destination}`}
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Back
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={busy} disabled={busy || quoteLost}>
            Confirm cancellation
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          This is the airline&apos;s current quote. TravelFusion asks the airline again and refuses if it has moved. It can&apos;t be undone.
        </p>
        {notice && (
          <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <p className="min-w-0 break-words">{notice}</p>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AmountsBlock title="Airline (airline currency)" amounts={quote.airline} />
          {quote.customer && <AmountsBlock title="Customer's payment" amounts={quote.customer} />}
        </div>
        <p className="text-xs text-gray-500">
          The fee is the airline&apos;s own — Velox adds none. The customer&apos;s refund is worked out and started by VeloxVerse once the airline confirms.
        </p>
        {failure && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {failure}
          </div>
        )}
      </div>
    </Modal>
  )
}

// ── Staff open a cancellation (airlines without an API cancel) ──────
export function OpenCancellationDialog({ booking, onClose }: { booking: FlightBookingDetail; onClose: () => void }) {
  const uid = useId()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const mutation = useOpenCancellationRequest(booking.orderNo)
  const [note, setNote] = useState('')
  const [touched, setTouched] = useState(false)
  const [serverError, setServerError] = useState('')
  const [failure, setFailure] = useState('')
  const sending = useRef(false)
  const field = useRef<HTMLTextAreaElement>(null)
  const busy = mutation.isPending
  const length = note.trim().length
  const valid = length >= NOTE_MIN && length <= NOTE_MAX
  const error = serverError || (touched && !valid ? `Say why (at least ${NOTE_MIN} characters).` : '')

  useEffect(() => {
    field.current?.focus()
  }, [])

  const close = () => {
    if (!busy) onClose()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || sending.current) return
    sending.current = true
    setFailure('')
    setServerError('')
    try {
      const created = await mutation.mutateAsync(note.trim())
      onClose()
      showToast({
        type: 'info',
        title: 'Cancellation opened',
        message: 'Nothing is cancelled yet. Cancel it with the airline, then record what they decided.',
      })
      if (created?.reference) navigate(flightCancellationPath(created.reference))
    } catch (err) {
      const info = auditError(err, 'Something went wrong.')
      if (info.status === 400 && info.fieldErrors.length) setServerError(info.fieldErrors.map((f) => f.message).join(' '))
      else if (info.status === 409 || info.status === 400) setFailure(refMessage(info))
      else if (info.status === 404) setFailure('Booking not found.')
      else if (info.forbidden) setFailure("You don't have permission to cancel this booking.")
      else setFailure(unsavedMessage(info))
    } finally {
      sending.current = false
    }
  }

  const formId = `${uid}-form`
  const noteId = `${uid}-note`
  return (
    <Modal
      open
      onClose={close}
      title="Cancel this booking"
      description={`${booking.orderNo} · ${booking.origin} → ${booking.destination}`}
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Back
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={busy} disabled={!valid || busy}>
            Open cancellation
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-gray-600">
          This airline can&apos;t be cancelled through TravelFusion. Opening a cancellation records the request; <strong>the booking stays active</strong>{' '}
          until you cancel it with the airline and record their decision. The customer is emailed that we&apos;re working on it.
        </p>
        <Field id={noteId} label="Why is this being cancelled?" error={error} hint={`${NOTE_MIN}–${NOTE_MAX} characters · ${length} entered`}>
          <textarea
            ref={field}
            id={noteId}
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              setServerError('')
            }}
            onBlur={() => note && setTouched(true)}
            required
            disabled={busy}
            rows={4}
            maxLength={NOTE_MAX}
            className={cn(inputClass, 'resize-y')}
            aria-invalid={!!error}
            aria-describedby={`${noteId}-msg`}
          />
        </Field>
        {failure && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {failure}
          </div>
        )}
      </form>
    </Modal>
  )
}
