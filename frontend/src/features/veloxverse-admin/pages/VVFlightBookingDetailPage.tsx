// One flight booking: what ops need to check it with TravelFusion / the airline, and the two
// irreversible actions that record its final outcome (only while VeloxVerse says `canResolve`).
import { useState, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Copy, CreditCard, Hash, Info, Phone, Plane, User, Users, XCircle } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Skeleton from '@/components/ui/Skeleton'
import { useToast } from '@/app/providers/ToastProvider'
import { auditError } from '../audit'
import { Banner } from '../components/pickdrop-emails/PdUI'
import CancellationPanel from '../components/flights/CancellationPanel'
import AirlineChangePanel from '../components/flights/AirlineChangePanel'
import ChangePanel from '../components/flights/ChangePanel'
import ResolveFlightDialog from '../components/flights/ResolveFlightDialog'
import {
  FLIGHT_BOOKINGS_PATH,
  cabinLabel,
  centsIn,
  flightStatusMeta,
  moneyIn,
  passengerName,
  promoLabel,
  relativeTime,
  refundStatusLabel,
  reviewReasonInfo,
  travellersLabel,
  type ResolveOutcome,
  legNotes,
} from '../flightBookings'
import { PROMO_REFUND_NOTE, cancellationStatusMeta, flightCancellationPath, openCancellation } from '../flightCancellations'
import { flexiBenefits } from '../flightFlexi'
import { veloxTermsLabel } from '../flightMargin'
import { useVVFlightBooking } from '../hooks/useVVFlightBookings'
import { formatVisitDate } from '../loungeUtils'
import { formatDateTime } from '../utils'
import type { FlightBookingDetail } from '../types'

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

/** Label above value on phones, side by side from `sm`. Empty values are left out. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children == null || children === '' || children === false) return null
  return (
    <div className="flex flex-col gap-0.5 py-1.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-gray-500">{label}</dt>
      <dd className="min-w-0 break-words font-medium text-gray-900 sm:text-right">{children}</dd>
    </div>
  )
}

/** A reference ops quote to TravelFusion / the airline, with a copy button. */
function Reference({ label, value }: { label: string; value: string | null }) {
  const { showToast } = useToast()
  const [copied, setCopied] = useState(false)
  const failed = () => showToast({ type: 'error', title: 'Could not copy', message: 'Select the text and copy it by hand.' })
  const copy = () => {
    if (!value) return
    if (!navigator.clipboard) return failed()
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }, failed)
  }
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <dt className="text-xs text-gray-500">{label}</dt>
        <dd className={value ? 'break-all font-mono text-sm text-gray-900' : 'text-sm text-gray-400'}>{value || 'Not available'}</dd>
      </div>
      {value && (
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label}`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-600" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
        </button>
      )}
    </div>
  )
}

function Resolution({ resolution }: { resolution: NonNullable<FlightBookingDetail['resolution']> }) {
  const succeeded = resolution.outcome === 'SUCCEEDED'
  const reason = reviewReasonInfo(resolution.reviewReason)
  return (
    <Section
      icon={succeeded ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
      title={`Closed by staff as ${succeeded ? 'succeeded' : 'failed'}`}
    >
      <dl>
        <Row label="Closed by">{resolution.byEmail || resolution.byUserId}</Row>
        <Row label="Closed at">{formatDateTime(resolution.at)}</Row>
        <Row label="Status before">{flightStatusMeta(resolution.previousStatus).label}</Row>
        <Row label="Review reason">{reason?.label}</Row>
      </dl>
      <p className="mt-2 text-xs text-gray-500">Note</p>
      <p className="whitespace-pre-wrap break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-900">{resolution.note}</p>
    </Section>
  )
}

/** The amounts, kept apart and in order (airline → booking total → promo code → credit → paid → card), refunds separately. */
function PaymentCard({ booking }: { booking: FlightBookingDetail }) {
  const { payment, pricing, charge, velox } = booking
  if (!pricing) {
    // Older VeloxVerse without `pricing`: the single-amount view.
    const credit = payment?.creditAppliedCents ?? 0
    const promo = payment?.promoDiscountCents ?? 0
    return payment ? (
      <dl>
        <Row label="Status">{payment.status}</Row>
        <Row label="Amount">{centsIn(payment.amountCents, payment.currency)}</Row>
        <Row label={promoLabel(payment.promoCode)}>{promo > 0 ? <>−{centsIn(promo, payment.currency)}</> : null}</Row>
        <Row label="Wallet credit used">{credit > 0 ? centsIn(credit, payment.currency) : null}</Row>
        <Row label="Charged to card">{payment.cardAmountCents != null ? centsIn(payment.cardAmountCents, payment.cardCurrency) : null}</Row>
        <Row label="Refund">{booking.refundState === 'issued' ? 'Issued' : booking.refundState === 'pending' ? 'Pending' : null}</Row>
        <Row label="Payment ID">
          <span className="break-all font-mono text-xs">{payment.id}</span>
        </Row>
      </dl>
    ) : (
      <p className="text-sm text-gray-500">No payment found for this booking.</p>
    )
  }
  const { paymentState } = pricing
  const takenOff = [pricing.promo && 'promo code', pricing.credit && 'credit'].filter(Boolean).join(' and ')
  const estimate = charge?.estimateShown
  const diff = charge?.chargeMinusEstimateCents ?? null
  return (
    <div className="space-y-2">
      <dl>
        <Row label="Airline fare">{moneyIn(pricing.airline)}</Row>
        {velox && (
          <Row label="Velox margin">
            {centsIn(velox.marginCents, velox.currency)}
            <span className="block text-xs font-normal text-gray-500">{veloxTermsLabel(velox, booking.travellers)}</span>
            <span className="block text-xs font-normal text-gray-500">On cancellation: option {velox.refundOption}</span>
          </Row>
        )}
        {velox && velox.addOnCents > 0 && (
          <Row label="Flexi add-on">
            {centsIn(velox.addOnCents, velox.currency)}
            {velox.terms.flexi && <span className="block text-xs font-normal text-gray-500">{flexiBenefits(velox.terms.flexi)}</span>}
          </Row>
        )}
        {velox && (velox.changeHelpCents ?? 0) > 0 && (
          <Row label="Paid by Velox for date changes">{centsIn(velox.changeHelpCents, velox.currency)}</Row>
        )}
        {velox?.capLeftCents != null && <Row label="Flexi limit left">{centsIn(velox.capLeftCents, velox.currency)}</Row>}
        {velox && (velox.coveredCents ?? 0) > 0 && (
          <Row label="Free extras paid by Velox">−{centsIn(velox.coveredCents, velox.currency)}</Row>
        )}
        <Row label="Booking total">
          {pricing.approved ? moneyIn(pricing.approved) : <span className="font-normal text-gray-500">— booked before preferred-currency pricing</span>}
        </Row>
        {pricing.promo && (
          <Row label={promoLabel(pricing.promo.code)}>
            −{moneyIn(pricing.promo)}
            <span className="block text-xs font-normal text-gray-500">{PROMO_REFUND_NOTE}</span>
          </Row>
        )}
        <Row label="Account credit applied">{pricing.credit ? moneyIn(pricing.credit) : null}</Row>
        {paymentState !== 'none' && paymentState !== 'not_charged' && (
          <Row label={takenOff ? `Paid after ${takenOff}` : 'Paid'}>{pricing.payment ? moneyIn(pricing.payment) : null}</Row>
        )}
        <Row label="Charged to card (AUD)">
          {pricing.card && (
            <>
              {moneyIn(pricing.card)}
            </>
          )}
        </Row>
        {paymentState === 'not_charged' && <Row label="Payment">Not charged</Row>}
        <Row label="Payment status">{payment?.status}</Row>
      </dl>
      {charge && paymentState !== 'none' && (
        <div className="space-y-0.5 border-t border-gray-100 pt-2 text-xs text-gray-500">
          <p className="font-semibold uppercase tracking-wide">Charge details (staff only)</p>
          {charge.fxRate != null && (
            <p>
              Rate used: 1 {pricing.approved?.currency ?? 'customer currency'} = AUD {charge.fxRate}
              {charge.fxRateAt ? ` · fixed ${formatDateTime(charge.fxRateAt)}` : ''}
              {charge.fxProvider ? ` · ${charge.fxProvider}` : ''}
            </p>
          )}
          {charge.approvedAt && (
            <p>
              Approved by customer {formatDateTime(charge.approvedAt)}
              {charge.approvedAuto ? ' — no change, approved automatically' : ''}
            </p>
          )}
          {estimate ? (
            <p className={diff ? 'rounded bg-amber-50 px-2 py-1 font-medium text-amber-900' : undefined}>
              Estimate shown to the customer: {centsIn(estimate.amountCents, estimate.currency ?? 'AUD')} — charged {moneyIn(pricing.card)}
              {diff != null ? ` (difference ${centsIn(diff, 'AUD')})` : ''}
            </p>
          ) : (
            <p>Estimate shown to the customer: Not recorded (booked before this was stored).</p>
          )}
        </div>
      )}
      {pricing.refunds.length > 0 && (
        <div className="border-t border-gray-100 pt-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Refunds</p>
          <ul className="divide-y divide-gray-100">
            {pricing.refunds.map((r, i) => (
              <li key={i} className="py-1.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-gray-900">{moneyIn(r.total)}</span>
                  <Badge variant={r.status === 'SUCCEEDED' ? 'success' : r.status === 'FAILED' ? 'danger' : 'warning'}>
                    {refundStatusLabel(r.status)}
                  </Badge>
                </div>
                <p className="text-xs text-gray-500">
                  {[r.card && `${moneyIn(r.card)} to card`, r.credit && `${moneyIn(r.credit)} as credit`, r.at && formatDateTime(r.at)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {r.status === 'FAILED' && <p className="text-xs font-medium text-red-700">Failed attempt — check Billing.</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {payment && (
        <p className="break-all text-xs text-gray-400">
          Payment ID <span className="font-mono">{payment.id}</span>
        </p>
      )}
    </div>
  )
}

/** What the customer entered or chose for one passenger, or (null) for the whole booking. */
function Extras({ booking, passengerIndex }: { booking: FlightBookingDetail; passengerIndex: number | null }) {
  const answers = (booking.airlineAnswers ?? []).filter((a) => a.passengerIndex === passengerIndex)
  const addOns = (booking.addOns ?? []).filter((a) => a.passengerIndex === passengerIndex)
  if (answers.length + addOns.length === 0) return null
  return (
    <ul className="mt-1 space-y-0.5 break-words text-xs text-gray-500">
      {answers.map((a, i) => (
        <li key={`answer-${i}`}>
          {a.label}: {a.value}
        </li>
      ))}
      {addOns.map((a, i) => (
        <li key={`addon-${i}`}>
          {a.label}: {a.detail}
          {a.flight ? ` (${a.flight})` : ''}
        </li>
      ))}
    </ul>
  )
}

function ContactCard({ contact }: { contact: NonNullable<FlightBookingDetail['contact']> }) {
  const { address } = contact
  return (
    <Section icon={<Phone className="h-4 w-4" />} title="Contact given to the airline">
      <dl>
        <Row label="Email">{contact.email}</Row>
        <Row label="Mobile phone">{contact.mobilePhone}</Row>
        <Row label="Home phone">
          {contact.homePhone}
          {contact.homePhone === contact.mobilePhone && (
            <span className="block text-xs font-normal text-gray-500">Same as mobile</span>
          )}
        </Row>
        <Row label="Address">
          {[address.street, address.city, address.state, address.postcode, address.countryCode].filter(Boolean).join(', ')}
        </Row>
      </dl>
    </Section>
  )
}

function Booking({ booking }: { booking: FlightBookingDetail }) {
  const { customer, travellers } = booking
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Section icon={<User className="h-4 w-4" />} title="Customer">
        <dl>
          <Row label="Name">{customer.name}</Row>
          <Row label="Email">
            {customer.email ? (
              <a href={`mailto:${customer.email}`} className="break-all text-indigo-600 hover:underline">
                {customer.email}
              </a>
            ) : (
              'Not available'
            )}
          </Row>
          <Row label="Account">
            <Link to={`/dashboard/veloxverse/users/${encodeURIComponent(customer.userId)}`} className="text-indigo-600 hover:underline">
              Open app user
            </Link>
          </Row>
        </dl>
      </Section>

      <Section icon={<Plane className="h-4 w-4" />} title="Flight">
        <dl>
          <Row label="Route">
            {booking.origin} → {booking.destination}
          </Row>
          <Row label="Departure">{formatVisitDate(booking.departureDate)}</Row>
          <Row label="Return">{booking.returnDate ? formatVisitDate(booking.returnDate) : 'One way'}</Row>
          {(booking.flights ?? []).map((f, i) => (
            <Row key={i} label={f.flightCode || (f.flightNumber ? `Flight ${f.flightNumber}` : `Flight ${i + 1}`)}>
              {f.origin} → {f.destination}
              {/* Airport local times, shown as sent: never shifted to the viewer's time zone. */}
              <span className="block text-xs font-normal text-gray-500">
                {[f.departs, f.arrives].map((t) => t?.replace('-', ' ') ?? '—').join(' → ')}
              </span>
              {legNotes(f).map((note) => (
                <span key={note} className="block text-xs font-medium text-amber-700">{note}</span>
              ))}
            </Row>
          ))}
          <Row label="Airline">
            {booking.airline ? `${booking.airline}${booking.airlineCode ? ` (${booking.airlineCode})` : ''}` : booking.airlineCode}
          </Row>
          <Row label="Supplier">{booking.supplier}</Row>
          <Row label="Cabin">{cabinLabel(booking.cabinClass)}</Row>
          <Row label="Fare">{booking.fareCard && `${booking.fareCard.name}${booking.fareCard.kind === 'AIRLINE' ? ' (airline fare)' : ''}`}</Row>
          <Row label="Travellers">{travellersLabel(travellers)}</Row>
          <Row label="Airline fare">{moneyIn(booking.pricing?.airline ?? booking.fare)}</Row>
          <Row label="Booked on">{formatDateTime(booking.createdAt)}</Row>
          <Row label="Sent to airline">{booking.sentToAirlineAt ? formatDateTime(booking.sentToAirlineAt) : 'Not recorded'}</Row>
        </dl>
      </Section>

      <Section icon={<Users className="h-4 w-4" />} title="Passengers">
        {booking.passengers.length === 0 ? (
          <p className="text-sm text-gray-500">No passengers recorded.</p>
        ) : (
          <ol className="divide-y divide-gray-100">
            {booking.passengers.map((p, i) => (
              <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words text-sm font-semibold text-gray-900">{passengerName(p)}</p>
                  <Badge variant="neutral">{p.type.charAt(0) + p.type.slice(1).toLowerCase()}</Badge>
                </div>
                <p className="mt-0.5 break-words text-xs text-gray-500">
                  {[
                    `Born ${formatVisitDate(p.dateOfBirth)}`,
                    p.nationality,
                    p.passportNumber && `Passport ${p.passportNumber}`,
                    p.passportExpiry && `Expires ${formatVisitDate(p.passportExpiry)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {(p.email || p.phone) && (
                  <p className="break-all text-xs text-gray-500">{[p.email, p.phone].filter(Boolean).join(' · ')}</p>
                )}
                <Extras booking={booking} passengerIndex={i} />
              </li>
            ))}
          </ol>
        )}
        <Extras booking={booking} passengerIndex={null} />
      </Section>

      <div className="min-w-0 space-y-4">
        {booking.contact && <ContactCard contact={booking.contact} />}
        <Section icon={<Hash className="h-4 w-4" />} title="Supplier references">
          <dl className="divide-y divide-gray-100">
            <Reference label="TravelFusion booking ID" value={booking.tfBookingId} />
            <Reference label="TravelFusion routing ID" value={booking.tfRoutingId} />
            <Reference label="PNR" value={booking.pnr} />
            <Reference label="Supplier reference" value={booking.supplierBookingRef} />
          </dl>
          <dl className="mt-2 border-t border-gray-100 pt-2">
            <Row label="Last TravelFusion status">{booking.tfStatus ?? 'None received'}</Row>
            <Row label="Booking error">{booking.startBookingError}</Row>
          </dl>
        </Section>

        <Section icon={<CreditCard className="h-4 w-4" />} title="Payment">
          <PaymentCard booking={booking} />
        </Section>
      </div>
    </div>
  )
}

function Detail({ orderNo }: { orderNo: string }) {
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  const backTo = from ? `${FLIGHT_BOOKINGS_PATH}?${from}` : FLIGHT_BOOKINGS_PATH
  const { data: booking, isLoading, isError, error, refetch, isFetching } = useVVFlightBooking(orderNo)
  const [dialog, setDialog] = useState<ResolveOutcome | null>(null)
  const [conflict, setConflict] = useState('')

  const failure = isError ? auditError(error, 'Could not load this booking.') : null
  const reason = booking?.needsReview ? reviewReasonInfo(booking.reviewReason) : null
  const status = booking ? flightStatusMeta(booking.status) : null
  const cancellation = booking ? openCancellation(booking) : null
  const cancellationStatus = cancellation && cancellationStatusMeta(cancellation.status)

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <Link to={backTo} className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Back to flight bookings
      </Link>

      <header className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="min-w-0 break-all text-2xl font-bold text-gray-900">{orderNo}</h1>
          {status && <Badge variant={status.variant}>{status.label}</Badge>}
          {cancellationStatus && <Badge variant={cancellationStatus.variant}>{cancellationStatus.label}</Badge>}
          {booking?.needsReview && <Badge variant="warning">Needs review</Badge>}
          {booking?.simulated && <Badge variant="neutral">Test booking</Badge>}
        </div>
      </header>

      {conflict && (
        <Banner tone="error" title={conflict} onDismiss={() => setConflict('')}>
          The booking below has been reloaded.
        </Banner>
      )}

      {isLoading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading booking">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : failure?.notFound ? (
        <Card className="py-10 text-center text-sm text-gray-500">Booking not found.</Card>
      ) : !booking ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p role="alert" className="text-sm text-red-600">
            {failure?.forbidden ? "You don't have permission to see this booking." : failure?.message}
            {failure?.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <>
          {failure && (
            <Banner
              tone="warning"
              title="Couldn't refresh this booking — it may be out of date."
              action={
                <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
                  Try again
                </Button>
              }
            >
              {failure.message}
            </Banner>
          )}

          {cancellation && (
            <Banner
              tone="warning"
              title={
                <>
                  Cancellation{' '}
                  <Link to={flightCancellationPath(cancellation.reference)} className="break-all underline">
                    {cancellation.reference}
                  </Link>{' '}
                  is open: {cancellationStatus?.label}.
                </>
              }
            />
          )}

          {reason && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{reason.label}</p>
                {reason.check && <p className="text-sm">What to check: {reason.check}</p>}
                {booking.reviewFlaggedAt && (
                  <p className="mt-0.5 text-xs opacity-80" title={formatDateTime(booking.reviewFlaggedAt)}>
                    Flagged {relativeTime(booking.reviewFlaggedAt)}
                  </p>
                )}
              </div>
            </div>
          )}

          {booking.canResolve ? (
            <Card padding="sm" className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <p className="text-sm text-gray-600">
                Check this booking with TravelFusion or the airline, then record the final outcome. It can&apos;t be undone.
              </p>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Button className="min-h-11 sm:min-h-0" onClick={() => { setConflict(''); setDialog('SUCCEEDED') }}>
                  <CheckCircle2 className="h-4 w-4" aria-hidden />
                  Mark as succeeded
                </Button>
                <Button variant="danger" className="min-h-11 sm:min-h-0" onClick={() => { setConflict(''); setDialog('FAILED') }}>
                  <XCircle className="h-4 w-4" aria-hidden />
                  Mark as failed and refund
                </Button>
              </div>
            </Card>
          ) : (
            booking.cannotResolveReason && (
              <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                <p className="min-w-0 break-words">{booking.cannotResolveReason}</p>
              </div>
            )
          )}

          {booking.resolution && <Resolution resolution={booking.resolution} />}

          <AirlineChangePanel orderNo={booking.orderNo} />

          <ChangePanel booking={booking} />

          <CancellationPanel booking={booking} />

          <Booking booking={booking} />

          {dialog && (
            <ResolveFlightDialog
              booking={booking}
              outcome={dialog}
              onClose={() => setDialog(null)}
              onConflict={(message) => {
                setDialog(null)
                setConflict(message)
              }}
            />
          )}
        </>
      )}
    </div>
  )
}

export default function VVFlightBookingDetailPage() {
  const { orderNo = '' } = useParams()
  // Keyed, so an open dialog or message never carries over to another booking.
  return <Detail key={orderNo} orderNo={orderNo} />
}
