// "What would this fare sell for with this rule?" — read only; the server does the maths.
import { useId, useState, type FormEvent } from 'react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import Modal from '@/components/ui/Modal'
import Switch from '@/components/ui/Switch'
import { cn } from '@/lib/utils'
import { centsIn } from '../../flightBookings'
import { cardsConfigOf, cardsSummary, ruleNamesAirline, struckTotalCents } from '../../flightCards'
import { flexiBenefits, flexiConfigOf, flexiSummary } from '../../flightFlexi'
import {
  CABIN_LABELS,
  TIER_LABELS,
  TRIP_LABELS,
  flightRuleSummary,
  marginConditions,
  marginConfigOf,
  marginSummary,
  previewBody,
  previewFormErrors,
  previewFormFrom,
  serverMessage,
  type PreviewForm,
} from '../../flightMargin'
import { useVVFlightMarginPreview } from '../../hooks/useVVPricing'
import type { FlightCabin, FlightMarginPreview, PricingRule } from '../../types'
import { Field, inputClass } from '../flights/ResolveFlightDialog'

function Price({ data }: { data: FlightMarginPreview }) {
  const addOn = data.addOnCents ?? 0
  const rows: Array<[label: string, cents: number, sign: string]> = [
    ['Airline fare', data.fareCents, ''],
    ['Velox margin', data.marginCents, '+ '],
    ...(addOn > 0 ? [['Flexi add-on', addOn, '+ '] as [string, number, string]] : []),
    ['Total', data.totalCents, '= '],
  ]
  return (
    <dl className="space-y-1">
      {rows.map(([label, cents, sign]) => (
        <div key={label} className={cn('flex items-baseline justify-between gap-3', label === 'Total' && 'border-t border-gray-200 pt-1')}>
          <dt className="text-gray-500">{label}</dt>
          <dd className="font-semibold text-gray-900">
            {sign}
            {centsIn(cents, data.currency)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

const warningClass = 'rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900'

/** The cards as customers see them. */
function CardsResult({ data, namesAirline, flexiOn }: { data: FlightMarginPreview; namesAirline: boolean; flexiOn: boolean }) {
  const cards = data.cards ?? []
  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      {!namesAirline && (
        <p className={warningClass}>This rule is not for this airline. Below is what customers see for it from the published rules.</p>
      )}
      {data.cardMode === 'VELOX' ? (
        <>
          {cards.every((c) => c.marginCents === 0) && <p className={warningClass}>No published margin applies to these cards</p>}
          {flexiOn && namesAirline && data.flexi === null && (
            <p className="text-gray-700">Flexi is not sold on this flight, so its card is not shown.</p>
          )}
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {cards.map((c) => {
              const struck = struckTotalCents(c, cards)
              return (
                <li key={c.tier} className="flex min-w-0 flex-col gap-2 rounded-lg border border-gray-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="min-w-0 break-words font-semibold text-gray-900">{c.name}</p>
                    {c.badge && <Badge variant="info">{c.badge}</Badge>}
                  </div>
                  {c.description && <p className="break-words text-gray-600">{c.description}</p>}
                  {!!c.bullets?.length && (
                    <ul className="list-disc space-y-0.5 pl-5 text-gray-600">
                      {c.bullets.map((b, i) => (
                        <li key={i} className="break-words">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                  {(c.addOnCents ?? 0) > 0 && (
                    <p className="text-xs text-gray-500">
                      Includes the Flexi add-on of {centsIn(c.addOnCents, data.currency)}
                      {data.flexi && `: ${flexiBenefits(data.flexi)}`}
                    </p>
                  )}
                  <p className="mt-auto">
                    {struck != null && (
                      <>
                        <span className="sr-only">Saver price </span>
                        <s className="mr-2 text-gray-500">{centsIn(struck, data.currency)}</s>
                      </>
                    )}
                    <span className="text-base font-bold text-gray-900">{centsIn(c.totalCents, data.currency)}</span>
                  </p>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <>
          <p className="text-gray-700">
            {data.cardMode === 'AIRLINE'
              ? "Customers see the airline's own fares at the Saver margin"
              : 'No fare cards for this airline: customers see one result per fare.'}
          </p>
          <Price data={data} />
        </>
      )}
      <p className="text-xs text-gray-500">
        A published rule that names this airline, or has a higher priority, is shown in place of an all-airlines rule.
      </p>
    </div>
  )
}

function FlexiResult({ data, rule }: { data: FlightMarginPreview; rule: PricingRule }) {
  const { flexi } = data
  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      {!flexi ? (
        <div className={warningClass}>
          <p className="font-semibold">Flexi is not sold on this flight</p>
          {flexiConfigOf(rule).available && <p>This rule does not apply to it, or a published rule that does not sell Flexi comes first.</p>}
        </div>
      ) : (
        <>
          {flexi.ruleId !== rule.id && (
            <p className={warningClass}>This rule does not apply to this flight. Below is the published Flexi rule that does.</p>
          )}
          <Price data={data} />
          <p className="text-gray-700">Velox pays: {flexiBenefits(flexi)} per booking</p>
        </>
      )}
      <p className="text-xs text-gray-500">{TRIP_LABELS[data.trip]} flight · On cancellation: option {data.refundOption}</p>
    </div>
  )
}

function MarginResult({ data }: { data: FlightMarginPreview }) {
  const applied = data.rule ? [marginSummary(data.rule), ...marginConditions(data.rule)].join(' · ') : null
  return (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      {data.previewedRuleApplies === false && (
        <div className={warningClass}>
          <p className="font-semibold">This rule does not apply to this flight</p>
          <p className="break-words">
            {applied ? `The rule that applies: ${applied}` : 'No other published rule applies either, so there is no margin.'}
          </p>
        </div>
      )}
      <Price data={data} />
      <p className="text-xs text-gray-500">
        {TRIP_LABELS[data.trip]} flight · {TIER_LABELS[data.tier]} fare · On cancellation: option {data.refundOption}
      </p>
    </div>
  )
}

export default function FlightPreviewDialog({ rule, onClose }: { rule: PricingRule; onClose: () => void }) {
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const forCards = rule.ruleType === 'FLIGHT_CARDS'
  const [title, summary] = forCards
    ? ['Preview fare cards', cardsSummary(cardsConfigOf(rule))]
    : rule.ruleType === 'FLIGHT_FLEXI'
      ? ['Preview Flexi add-on', flexiSummary(flexiConfigOf(rule))]
      : ['Preview flight margin', flightRuleSummary(rule)]
  const preview = useVVFlightMarginPreview()
  const [form, setForm] = useState<PreviewForm>(() => previewFormFrom(marginConfigOf(rule)))
  const [submitted, setSubmitted] = useState(false)
  const errors = submitted ? previewFormErrors(form) : {}

  // A result only ever describes the flight on screen.
  const change = (patch: Partial<PreviewForm>) => {
    setForm((f) => ({ ...f, ...patch }))
    preview.reset()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    const body = previewBody(form, rule)
    if (body) preview.mutate(body)
  }
  const text = (f: 'origin' | 'destination' | 'airlineCode' | 'fare' | 'adults' | 'children' | 'infants') => ({
    id: id(f),
    value: form[f],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => change({ [f]: e.target.value }),
    autoComplete: 'off',
    className: inputClass,
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] ? `${id(f)}-msg` : undefined,
  })
  const place = { maxLength: 3, className: cn(inputClass, 'uppercase') }

  return (
    <Modal open onClose={onClose} title={title} description={summary} size="lg" fullScreenOnMobile>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-gray-600">
          {rule.status === 'DRAFT' ? 'Tries this draft as if it were published. ' : ''}Nothing is saved and no price changes.
        </p>
        <fieldset disabled={preview.isPending} className="space-y-4">
          <legend className="sr-only">Flight to try</legend>
          <div className="grid grid-cols-2 gap-4">
            <Field id={id('origin')} label="From" error={errors.origin}>
              <input {...text('origin')} {...place} placeholder="SYD" />
            </Field>
            <Field id={id('destination')} label="To" error={errors.destination}>
              <input {...text('destination')} {...place} placeholder="MEL" />
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field id={id('cabin')} label="Cabin">
              <select
                id={id('cabin')}
                className={inputClass}
                value={form.cabinClass}
                onChange={(e) => change({ cabinClass: e.target.value as FlightCabin })}
              >
                {Object.entries(CABIN_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id={id('airlineCode')} label="Airline (optional)">
              <input {...text('airlineCode')} maxLength={40} placeholder="QF" />
            </Field>
            <Field id={id('fare')} label="Airline fare (AUD)" error={errors.fare}>
              <input {...text('fare')} inputMode="decimal" placeholder="200.00" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Field id={id('adults')} label="Adults" error={errors.adults}>
              <input {...text('adults')} inputMode="numeric" />
            </Field>
            <Field id={id('children')} label="Children" error={errors.children}>
              <input {...text('children')} inputMode="numeric" />
            </Field>
            <Field id={id('infants')} label="Infants" error={errors.infants}>
              <input {...text('infants')} inputMode="numeric" />
            </Field>
          </div>
          <Switch checked={form.roundTrip} onChange={(roundTrip) => change({ roundTrip })} disabled={preview.isPending} label="Round trip" />
        </fieldset>

        <Button type="submit" loading={preview.isPending} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
          Show price
        </Button>

        {preview.isError && (
          <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {serverMessage(preview.error, 'Could not preview this rule.')}
          </div>
        )}
        <div aria-live="polite">
          {preview.data &&
            (forCards ? (
              <CardsResult
                data={preview.data}
                namesAirline={ruleNamesAirline(cardsConfigOf(rule), form.airlineCode)}
                flexiOn={!!cardsConfigOf(rule).cards?.some((c) => c.tier === 'FLEXI' && c.enabled)}
              />
            ) : rule.ruleType === 'FLIGHT_FLEXI' ? (
              <FlexiResult data={preview.data} rule={rule} />
            ) : (
              <MarginResult data={preview.data} />
            ))}
        </div>
      </form>
    </Modal>
  )
}
