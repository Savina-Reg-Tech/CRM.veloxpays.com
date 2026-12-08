import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import Button from '@/components/ui/Button'
import Modal from '@/components/ui/Modal'
import { useToast } from '@/app/providers/ToastProvider'
import { cn } from '@/lib/utils'
import { auditError } from '../../audit'
import { useResolveFlightBooking } from '../../hooks/useVVFlightBookings'
import {
  EMPTY_RESOLVE_FORM,
  NOTE_MAX,
  NOTE_MIN,
  SUPPLIER_REF_MAX,
  centsIn,
  paymentAllowsSuccess,
  refundPreview,
  resolveBody,
  resolveFormErrors,
  resolvedToast,
  type ResolveField,
  type ResolveForm,
  type ResolveOutcome,
} from '../../flightBookings'
import type { FlightBookingDetail } from '../../types'

export const inputClass =
  'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:bg-gray-50 disabled:text-gray-500 aria-[invalid=true]:border-red-400 sm:text-sm'

const FIELDS: ResolveField[] = ['pnr', 'supplierBookingRef', 'note', 'confirmedWithSupplier']
const isField = (f: string): f is ResolveField => (FIELDS as string[]).includes(f)

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1 text-xs text-gray-500">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Records a booking's final outcome. Mounted only while open, so every opening starts blank.
 * A refusal because the booking changed (409) goes to the page, which shows it above the reloaded
 * booking; everything else stays here with what the staff member typed.
 */
export default function ResolveFlightDialog({
  booking,
  outcome,
  onClose,
  onConflict,
}: {
  booking: FlightBookingDetail
  outcome: ResolveOutcome
  onClose: () => void
  onConflict: (message: string) => void
}) {
  const uid = useId()
  const formId = `${uid}-form`
  const { showToast } = useToast()
  const mutation = useResolveFlightBooking(booking.orderNo)
  const [form, setForm] = useState<ResolveForm>(EMPTY_RESOLVE_FORM)
  const [touched, setTouched] = useState<Partial<Record<ResolveField, boolean>>>({})
  const [serverErrors, setServerErrors] = useState<Partial<Record<ResolveField, string>>>({})
  const [failure, setFailure] = useState('')
  // `isPending` only updates on the next render; this stops a second submit in the same tick.
  const sending = useRef(false)
  const firstField = useRef<HTMLInputElement & HTMLTextAreaElement>(null)

  useEffect(() => {
    firstField.current?.focus()
  }, [])

  const succeeded = outcome === 'SUCCEEDED'
  const refund = refundPreview(booking.payment, booking.pricing)
  const errors = resolveFormErrors(outcome, form)
  const busy = mutation.isPending
  // The booking was reloaded while this was open and can no longer be closed.
  const blocked = booking.canResolve ? null : (booking.cannotResolveReason ?? 'This booking can no longer be closed.')
  const canSubmit = !blocked && !busy && Object.keys(errors).length === 0

  const set = <K extends keyof ResolveForm>(key: K, value: ResolveForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    const field: ResolveField = key === 'confirmed' ? 'confirmedWithSupplier' : (key as ResolveField)
    setServerErrors((e) => ({ ...e, [field]: undefined }))
  }
  // Only once something was typed: opening or cancelling the dialog never flags an untouched box.
  const touch = (field: ResolveField, value: string) => {
    if (value) setTouched((t) => ({ ...t, [field]: true }))
  }
  const errorFor = (field: ResolveField) => serverErrors[field] ?? (touched[field] ? errors[field] : undefined)
  const describe = (field: ResolveField, hasHint = false) => ({
    'aria-invalid': !!errorFor(field),
    'aria-describedby': errorFor(field) || hasHint ? `${uid}-${field}-msg` : undefined,
  })

  const close = () => {
    if (!busy) onClose()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const body = resolveBody(outcome, form)
    if (!body || blocked || sending.current) return
    sending.current = true
    setFailure('')
    setServerErrors({})
    try {
      const updated = await mutation.mutateAsync(body)
      onClose()
      showToast(resolvedToast(updated))
    } catch (err) {
      const info = auditError(err, 'Something went wrong.')
      const message = info.requestId ? `${info.message} (Ref: ${info.requestId})` : info.message
      if (info.status === 409) {
        onConflict(message)
        return
      }
      if (info.status === 400) {
        const byField: Partial<Record<ResolveField, string>> = {}
        const other: string[] = []
        for (const f of info.fieldErrors) {
          if (isField(f.field)) byField[f.field] = f.message
          else other.push(f.message)
        }
        setServerErrors(byField)
        if (!info.fieldErrors.length) setFailure(message)
        else if (other.length) setFailure(other.join(' '))
      } else if (info.status === 404) {
        setFailure('Booking not found.')
      } else if (info.forbidden) {
        setFailure("You don't have permission to close this booking.")
      } else {
        // No answer, or a server error: it may or may not have been saved.
        const what = info.status ? message : 'No response from the server.'
        setFailure(
          `${what.replace(/\.?$/, '.')} We couldn't confirm whether this was saved — check the booking's status before trying again.`,
        )
      }
    } finally {
      sending.current = false
    }
  }

  const pnrId = `${uid}-pnr`
  const refId = `${uid}-supplierBookingRef`
  const noteId = `${uid}-note`
  const confirmId = `${uid}-confirmedWithSupplier`

  return (
    <Modal
      open
      onClose={close}
      title={succeeded ? 'Mark as succeeded' : 'Mark as failed and refund'}
      description={`${booking.orderNo} · ${booking.origin} → ${booking.destination}`}
      size="lg"
      fullScreenOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant={succeeded ? 'primary' : 'danger'} loading={busy} disabled={!canSubmit}>
            {succeeded ? 'Confirm succeeded' : refund.kind === 'full' ? 'Confirm failed & refund' : 'Confirm failed'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        {succeeded ? (
          <p className="text-sm text-gray-600">The customer has a ticket. They will be emailed. This is final and can&apos;t be undone.</p>
        ) : (
          <>
            <p className="text-sm text-gray-600">No ticket exists. The customer will be emailed. This is final and can&apos;t be undone.</p>
            <div className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
              {refund.kind === 'full' ? (
                <div className="min-w-0">
                  <p>
                    The customer will be refunded <strong className="font-bold">{refund.total}</strong> in full.
                  </p>
                  {refund.breakdown && <p className="mt-0.5 text-xs text-red-700">{refund.breakdown}</p>}
                </div>
              ) : (
                <p className="min-w-0 font-medium">{refund.message}</p>
              )}
            </div>
          </>
        )}

        {succeeded && !paymentAllowsSuccess(booking.payment) && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            {booking.payment
              ? `The payment (${centsIn(booking.payment.amountCents, booking.payment.currency)}) is ${booking.payment.status}.`
              : 'No payment was found for this booking.'}{' '}
            VeloxVerse may not allow it to be marked as succeeded.
          </p>
        )}

        {succeeded && (
          <>
            <Field id={pnrId} label="Airline booking reference (PNR)" error={errorFor('pnr')} hint='3–20 letters, numbers or "-".'>
              <input
                ref={firstField}
                id={pnrId}
                value={form.pnr}
                onChange={(e) => set('pnr', e.target.value)}
                onBlur={() => touch('pnr', form.pnr)}
                required
                disabled={busy}
                maxLength={20}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className={cn(inputClass, 'font-mono uppercase')}
                {...describe('pnr', true)}
              />
            </Field>
            <Field id={refId} label="Supplier reference (optional)" error={errorFor('supplierBookingRef')}>
              <input
                id={refId}
                value={form.supplierBookingRef}
                onChange={(e) => set('supplierBookingRef', e.target.value)}
                onBlur={() => touch('supplierBookingRef', form.supplierBookingRef)}
                disabled={busy}
                maxLength={SUPPLIER_REF_MAX}
                autoComplete="off"
                spellCheck={false}
                className={inputClass}
                {...describe('supplierBookingRef')}
              />
            </Field>
          </>
        )}

        <Field
          id={noteId}
          label="Note — how did you confirm this?"
          error={errorFor('note')}
          hint={`${NOTE_MIN}–${NOTE_MAX} characters · ${form.note.trim().length} entered`}
        >
          <textarea
            ref={succeeded ? undefined : firstField}
            id={noteId}
            value={form.note}
            onChange={(e) => set('note', e.target.value)}
            onBlur={() => touch('note', form.note)}
            required
            disabled={busy}
            rows={4}
            maxLength={NOTE_MAX}
            className={cn(inputClass, 'resize-y')}
            {...describe('note', true)}
          />
        </Field>

        <div>
          <label htmlFor={confirmId} className="flex items-start gap-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3 text-sm text-gray-800">
            <input
              id={confirmId}
              type="checkbox"
              checked={form.confirmed}
              onChange={(e) => set('confirmed', e.target.checked)}
              required
              disabled={busy}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300"
              {...describe('confirmedWithSupplier')}
            />
            <span className="font-medium">I have checked this booking with TravelFusion or the airline.</span>
          </label>
          {errorFor('confirmedWithSupplier') && (
            <p id={`${confirmId}-msg`} className="mt-1 text-xs text-red-600">
              {errorFor('confirmedWithSupplier')}
            </p>
          )}
        </div>

        {(failure || blocked) && (
          <div role="alert" className="space-y-1 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {failure && <p>{failure}</p>}
            {blocked && <p className="font-medium">{blocked}</p>}
          </div>
        )}
      </form>
    </Modal>
  )
}
