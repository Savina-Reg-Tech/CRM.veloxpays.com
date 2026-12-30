// The four actions on a flight date change: send a price, record the change, refuse it (refunding a
// paid one) and open one for a customer. Each is sent once, never retried, and shows the server's
// own message when it is refused.
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import Button from '@/components/ui/Button'
import Modal from '@/components/ui/Modal'
import { useToast } from '@/app/providers/ToastProvider'
import { cn } from '@/lib/utils'
import { auditError } from '../../audit'
import { centsIn } from '../../flightBookings'
import { NOTE_MAX, NOTE_MIN } from '../../flightCancellations'
import {
  changeRefundMeta,
  completeBody,
  completeErrors,
  datesErrors,
  datesText,
  emptyCompleteForm,
  emptyQuoteForm,
  flightChangePath,
  legErrors,
  newLeg,
  noteError,
  openBody,
  quoteBody,
  quoteErrors,
  type CompleteForm,
  type LegForm,
  type QuoteForm,
} from '../../flightChanges'
import { useCompleteChange, useOpenChange, useQuoteChange, useRejectChange } from '../../hooks/useVVFlightChanges'
import type { FlightBookingDetail, FlightChange, FlightChangeLeg } from '../../types'
import { refMessage, unsavedMessage } from './CancellationDialogs'
import { Field, inputClass } from './ResolveFlightDialog'

/** The server's own words when it refused; otherwise that it may or may not have been saved. */
function failureText(err: unknown): string {
  const info = auditError(err, '')
  if (info.forbidden) return "You don't have permission to do this."
  if (info.status && info.message && [400, 404, 409, 422, 503].includes(info.status)) {
    const details = info.fieldErrors.map((f) => f.message).filter((m) => m && !info.message.includes(m))
    return [refMessage(info), ...details].join(' ')
  }
  return unsavedMessage(auditError(err, 'Something went wrong.'))
}

/** Sends once at a time and keeps the message of a failed try. */
function useSend() {
  const sending = useRef(false)
  const [failure, setFailure] = useState('')
  const send = async (action: () => Promise<void>) => {
    if (sending.current) return
    sending.current = true
    setFailure('')
    try {
      await action()
    } catch (err) {
      setFailure(failureText(err))
    } finally {
      sending.current = false
    }
  }
  return { failure, send }
}

function Failure({ text }: { text: string }) {
  if (!text) return null
  return (
    <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
      {text}
    </div>
  )
}

function Confirm({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-800">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300" />
      <span className="font-medium">{children}</span>
    </label>
  )
}

/** Errors show once the form was submitted, so an untouched box is never flagged. */
function errorProps(id: string, error: string | undefined, hint = false) {
  return { 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-msg` : undefined }
}

const noteHint = (note: string) => `${NOTE_MIN}–${NOTE_MAX} characters · ${note.trim().length} entered`

// ── Send or replace the price ───────────────────────────────────────
export function QuoteChangeForm({ change }: { change: FlightChange }) {
  const uid = useId()
  const { showToast } = useToast()
  const mutation = useQuoteChange(change.reference)
  const [form, setForm] = useState<QuoteForm>(() => emptyQuoteForm(change))
  const [submitted, setSubmitted] = useState(false)
  const { failure, send } = useSend()
  const roundTrip = !!change.newDates.returnDate
  const errors = submitted ? quoteErrors(form, roundTrip) : {}
  const id = (name: string) => `${uid}-${name}`
  const set = <K extends keyof QuoteForm>(key: K, value: QuoteForm[K]) => setForm((f) => ({ ...f, [key]: value }))

  const input = (key: 'due' | 'fee' | 'currency' | 'expiresAt' | 'departureDate' | 'returnDate', label: string, hint: string, props: object = {}) => (
    <Field id={id(key)} label={label} error={errors[key]} hint={hint}>
      <input id={id(key)} value={form[key]} onChange={(e) => set(key, e.target.value)} autoComplete="off" className={inputClass} {...errorProps(id(key), errors[key], true)} {...props} />
    </Field>
  )

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const body = quoteBody(form, change.newDates)
    if (!body) return
    void send(async () => {
      const updated = await mutation.mutateAsync(body)
      setForm(emptyQuoteForm(updated))
      setSubmitted(false)
      const q = updated.quote
      showToast({ type: 'success', title: 'Price sent to the customer', message: q ? `They pay ${centsIn(q.totalCents, q.currency)}.` : updated.reference })
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Send price">
      <p className="text-sm text-gray-600">
        Enter the airline&apos;s <strong>full price and full fee, in the airline&apos;s currency</strong>. VeloxVerse converts it, takes off any Flexi help and emails the
        customer — don&apos;t calculate it. If the airline owes money back, it can&apos;t be entered here yet.
      </p>
      {change.status === 'ACCEPTED' && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The customer already accepted a price. A new one asks them again.</p>}
      {change.mode === 'API' && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">This is an online change. Sending your own price makes it a staff change, so your team makes it with the airline.</p>
      )}
      <Field id={id('flights')} label="New flights" error={errors.flights} hint="The customer sees this, e.g. AK 702, 3 Feb 09:10–10:15; return AK 709, 12 Feb 18:00–19:05">
        <textarea id={id('flights')} rows={2} maxLength={500} value={form.flights} onChange={(e) => set('flights', e.target.value)} className={cn(inputClass, 'resize-y')} {...errorProps(id('flights'), errors.flights, true)} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {input('due', 'Airline asks in total', 'Fare difference + fee', { inputMode: 'decimal' })}
        {input('fee', 'Change fee inside it', '0 if none', { inputMode: 'decimal' })}
        {input('currency', 'Airline currency', 'e.g. MYR', { maxLength: 3, className: cn(inputClass, 'font-mono uppercase') })}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {input('expiresAt', 'Price valid until', `Your time (${Intl.DateTimeFormat().resolvedOptions().timeZone})`, { type: 'datetime-local' })}
        {input('departureDate', 'Departure', 'Change only to offer another date', { type: 'date' })}
        {roundTrip && input('returnDate', 'Return', 'Change only to offer another date', { type: 'date' })}
      </div>
      <Field id={id('note')} label="Staff note (optional)" error={errors.note} hint="e.g. Quoted by airline agent, ref 123">
        <textarea id={id('note')} rows={2} maxLength={NOTE_MAX} value={form.note} onChange={(e) => set('note', e.target.value)} className={cn(inputClass, 'resize-y')} {...errorProps(id('note'), errors.note, true)} />
      </Field>
      <Confirm checked={form.confirmed} onChange={(v) => set('confirmed', v)}>
        The airline gave this price.
      </Confirm>
      {errors.confirmedWithSupplier && <p className="text-xs text-red-600">{errors.confirmedWithSupplier}</p>}
      <Failure text={failure} />
      <Button type="submit" loading={mutation.isPending} disabled={mutation.isPending} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
        {change.quote ? 'Replace price' : 'Send price'}
      </Button>
    </form>
  )
}

// ── Record the change the airline made ──────────────────────────────
function LegFields({ leg, title, showErrors, onChange, onRemove }: { leg: LegForm; title: string; showErrors: boolean; onChange: (leg: LegForm) => void; onRemove?: () => void }) {
  const uid = useId()
  const errors = showErrors ? legErrors(leg) : {}
  const input = (key: 'flightNumber' | 'origin' | 'destination' | 'departs' | 'arrives', label: string, props: object = {}) => {
    const id = `${uid}-${key}`
    return (
      <Field id={id} label={label} error={errors[key]}>
        <input id={id} value={leg[key]} onChange={(e) => onChange({ ...leg, [key]: e.target.value })} autoComplete="off" className={inputClass} {...errorProps(id, errors[key])} {...props} />
      </Field>
    )
  }
  const airport = { maxLength: 3, className: cn(inputClass, 'font-mono uppercase') }
  return (
    <fieldset className="rounded-lg border border-gray-200 p-3">
      <legend className="px-1 text-sm font-semibold text-gray-700">{title}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {input('flightNumber', 'Flight number', { maxLength: 12, className: cn(inputClass, 'font-mono uppercase') })}
        {input('origin', 'From', airport)}
        {input('destination', 'To', airport)}
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {input('departs', 'Departs (local time)', { type: 'datetime-local' })}
        {input('arrives', 'Arrives (local time)', { type: 'datetime-local' })}
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline">
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          Remove {title.toLowerCase()}
        </button>
      )}
    </fieldset>
  )
}

const MAX_LEGS = 12

export function CompleteChangeForm({ change }: { change: FlightChange }) {
  const uid = useId()
  const { showToast } = useToast()
  const mutation = useCompleteChange(change.reference)
  const [form, setForm] = useState<CompleteForm>(() => emptyCompleteForm(change))
  const [submitted, setSubmitted] = useState(false)
  const { failure, send } = useSend()
  const sold = change.quote
  if (!sold) return <p className="text-sm text-gray-500">This change has no price, so it can&apos;t be recorded.</p>

  const errors = submitted ? completeErrors(form, sold) : {}
  const id = (name: string) => `${uid}-${name}`
  const set = <K extends keyof CompleteForm>(key: K, value: CompleteForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const legsOf = (direction: FlightChangeLeg['direction']) => form.legs.filter((l) => l.direction === direction)
  // Always outward flights first, then return ones, in the order they were added.
  const setLegs = (direction: FlightChangeLeg['direction'], legs: LegForm[]) =>
    set('legs', direction === 'outward' ? [...legs, ...legsOf('return')] : [...legsOf('outward'), ...legs])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const body = completeBody(form, sold)
    if (!body) return
    void send(async () => {
      const updated = await mutation.mutateAsync(body)
      showToast({ type: 'success', title: 'Change recorded', message: `${updated.orderNo} now has the new dates. The customer is emailed.` })
    })
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4" aria-label="Record the change">
      <p className="text-sm text-gray-600">
        Only after the airline made the change to <strong>{datesText(sold)}</strong>. This updates the booking in VeloxVerse and emails the customer; it can&apos;t be undone.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id={id('pnr')} label="Airline reference (PNR) after the change" error={errors.pnr} hint={change.pnr ? `It was ${change.pnr}. Enter it even if it is the same.` : 'Enter it even if it is the same.'}>
          <input id={id('pnr')} value={form.pnr} onChange={(e) => set('pnr', e.target.value)} maxLength={20} autoComplete="off" spellCheck={false} className={cn(inputClass, 'font-mono uppercase')} {...errorProps(id('pnr'), errors.pnr, true)} />
        </Field>
        <Field id={id('tf')} label="New TravelFusion reference (optional)" hint="Only when the change was made in TravelFusion and gave a new one">
          <input id={id('tf')} value={form.tfBookingReference} onChange={(e) => set('tfBookingReference', e.target.value)} maxLength={255} autoComplete="off" spellCheck={false} className={cn(inputClass, 'font-mono')} {...errorProps(id('tf'), undefined, true)} />
        </Field>
      </div>

      {(['outward', ...(sold.returnDate ? (['return'] as const) : [])] as const).map((direction) => {
        const legs = legsOf(direction)
        const name = direction === 'outward' ? 'Outward flight' : 'Return flight'
        return (
          <div key={direction} className="space-y-2">
            {legs.map((leg, i) => (
              <LegFields
                key={leg.key}
                leg={leg}
                title={legs.length > 1 ? `${name} ${i + 1}` : name}
                showErrors={submitted}
                onChange={(next) => setLegs(direction, legs.map((l) => (l.key === leg.key ? next : l)))}
                onRemove={legs.length > 1 ? () => setLegs(direction, legs.filter((l) => l.key !== leg.key)) : undefined}
              />
            ))}
            {form.legs.length < MAX_LEGS && (
              <Button type="button" variant="outline" size="sm" onClick={() => setLegs(direction, [...legs, newLeg(direction, null)])}>
                <Plus className="h-4 w-4" aria-hidden />
                Add connecting {name.toLowerCase()}
              </Button>
            )}
          </div>
        )
      })}
      {errors.flights && <p className="text-xs text-red-600">{errors.flights}</p>}

      <fieldset>
        <legend className="mb-1 text-sm font-medium text-gray-700">Did the seats, meals and bags carry over?</legend>
        <div className="flex flex-col gap-2 text-sm sm:flex-row sm:gap-5">
          {(
            [
              [true, 'Yes, all carried over'],
              [false, 'No — remove them from the ticket'],
            ] as const
          ).map(([value, label]) => (
            <label key={label} className="flex items-center gap-2">
              <input type="radio" name={id('extras')} checked={form.extrasKept === value} onChange={() => set('extrasKept', value)} className="h-4 w-4" />
              {label}
            </label>
          ))}
        </div>
        <p className={`mt-1 text-xs ${errors.extrasKept ? 'text-red-600' : 'text-gray-500'}`}>{errors.extrasKept ?? 'Ask the airline. “No” also tells the customer.'}</p>
      </fieldset>

      <Field id={id('note')} label="Note — how did the airline confirm this?" error={errors.note} hint={noteHint(form.note)}>
        <textarea id={id('note')} rows={3} maxLength={NOTE_MAX} value={form.note} onChange={(e) => set('note', e.target.value)} className={cn(inputClass, 'resize-y')} {...errorProps(id('note'), errors.note, true)} />
      </Field>
      <Confirm checked={form.confirmed} onChange={(v) => set('confirmed', v)}>
        The airline has made this change.
      </Confirm>
      {errors.confirmedWithSupplier && <p className="text-xs text-red-600">{errors.confirmedWithSupplier}</p>}
      <Failure text={failure} />
      <Button type="submit" loading={mutation.isPending} disabled={mutation.isPending} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
        Record the change
      </Button>
    </form>
  )
}

// ── Can't be changed / not made ─────────────────────────────────────
export function RejectChangeDialog({ change, onClose }: { change: FlightChange; onClose: () => void }) {
  const uid = useId()
  const { showToast } = useToast()
  const mutation = useRejectChange(change.reference)
  const [note, setNote] = useState('')
  const [notMade, setNotMade] = useState(false)
  const { failure, send } = useSend()
  const paid = change.status === 'PAID'
  const refunds = paid && !!change.paymentId
  const valid = !noteError(note) && (!paid || notMade)
  const busy = mutation.isPending
  const close = () => {
    if (!busy) onClose()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    void send(async () => {
      const updated = await mutation.mutateAsync(note.trim())
      onClose()
      const refund = updated.status === 'FAILED' && updated.paymentId ? changeRefundMeta(updated.refundStatus) : null
      showToast({
        type: refund && updated.refundStatus !== 'ISSUED' ? 'info' : 'success',
        title: updated.status === 'FAILED' ? 'Recorded as not made' : 'Change refused',
        message: refund ? `${refund.label}. ${refund.text}` : 'The booking stands and the customer is emailed.',
      })
    })
  }

  return (
    <Modal
      open
      onClose={close}
      title={refunds ? 'Not made — refund the customer' : paid ? 'Record as not made' : "Can't be changed"}
      description={`${change.reference} · ${change.orderNo}`}
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Back
          </Button>
          <Button type="submit" form={`${uid}-form`} variant="danger" loading={busy} disabled={!valid || busy}>
            {refunds ? 'Not made, refund' : paid ? 'Not made' : 'Refuse this change'}
          </Button>
        </>
      }
    >
      <form id={`${uid}-form`} onSubmit={submit} noValidate className="space-y-4">
        {paid ? (
          <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-900">
            {refunds ? (
              <p>
                This refunds the customer&apos;s payment for the change <strong>in full</strong>
                {change.quote ? ` (${centsIn(change.quote.totalCents, change.quote.currency)})` : ''}. It can&apos;t be undone.
              </p>
            ) : (
              <p>The customer paid nothing for this change, so there is nothing to refund. It can&apos;t be undone.</p>
            )}
            <p className="mt-1">Use it only when the airline has not made the change. The original booking stands.</p>
          </div>
        ) : (
          <p className="text-sm text-gray-600">The booking stands exactly as it was. The customer is emailed, without your note.</p>
        )}
        <Field id={`${uid}-note`} label="Why?" hint={noteHint(note)}>
          <textarea id={`${uid}-note`} rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} className={cn(inputClass, 'resize-y')} aria-describedby={`${uid}-note-msg`} />
        </Field>
        {paid && (
          <Confirm checked={notMade} onChange={setNotMade}>
            I checked: the airline has not made this change.
          </Confirm>
        )}
        <Failure text={failure} />
      </form>
    </Modal>
  )
}

// ── Staff open one for a customer ───────────────────────────────────
export function OpenChangeDialog({ booking, onClose }: { booking: FlightBookingDetail; onClose: () => void }) {
  const uid = useId()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const mutation = useOpenChange(booking.orderNo)
  const roundTrip = !!booking.returnDate
  const [dates, setDates] = useState({ departureDate: booking.departureDate, returnDate: booking.returnDate ?? '' })
  const [note, setNote] = useState('')
  const { failure, send } = useSend()
  const errors = datesErrors(dates, roundTrip)
  const body = openBody(dates, note, roundTrip)
  const busy = mutation.isPending
  const close = () => {
    if (!busy) onClose()
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!body) return
    void send(async () => {
      const created = await mutation.mutateAsync(body)
      onClose()
      showToast({ type: 'success', title: 'Date change opened', message: 'Check the price with the airline, then send it.' })
      navigate(flightChangePath(created.reference))
    })
  }

  const date = (key: 'departureDate' | 'returnDate', label: string) => (
    <Field id={`${uid}-${key}`} label={label} error={errors[key]}>
      <input id={`${uid}-${key}`} type="date" value={dates[key]} onChange={(e) => setDates((d) => ({ ...d, [key]: e.target.value }))} disabled={busy} className={inputClass} {...errorProps(`${uid}-${key}`, errors[key])} />
    </Field>
  )

  return (
    <Modal
      open
      onClose={close}
      title="Request date change"
      description={`${booking.orderNo} · ${booking.origin} → ${booking.destination} · now ${datesText(booking)}`}
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Back
          </Button>
          <Button type="submit" form={`${uid}-form`} loading={busy} disabled={!body || busy}>
            Open date change
          </Button>
        </>
      }
    >
      <form id={`${uid}-form`} onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-gray-600">The booking stays as it is until the customer accepts a price, pays it, and the airline makes the change.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {date('departureDate', 'New departure')}
          {roundTrip && date('returnDate', 'New return')}
        </div>
        <Field id={`${uid}-note`} label="Note" hint={`e.g. Customer phoned · ${noteHint(note)}`}>
          <textarea id={`${uid}-note`} rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} className={cn(inputClass, 'resize-y')} aria-describedby={`${uid}-note-msg`} />
        </Field>
        <Failure text={failure} />
      </form>
    </Modal>
  )
}
