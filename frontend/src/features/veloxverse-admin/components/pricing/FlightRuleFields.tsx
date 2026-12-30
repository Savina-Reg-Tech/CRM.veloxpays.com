// The flight-only parts of the pricing rule form: margin and refund option.
import { useId } from 'react'
import { Info } from 'lucide-react'
import Switch from '@/components/ui/Switch'
import { cn } from '@/lib/utils'
import {
  CABIN_LABELS,
  REFUND_OPTIONS,
  TIER_LABELS,
  TRIP_LABELS,
  type ConditionsForm,
  type ConditionsFormErrors,
  type MarginForm,
  type MarginFormErrors,
} from '../../flightMargin'
import type { FareTier, FlightCabin, FlightRefundOption, FlightTrip } from '../../types'
import { Field, inputClass } from '../flights/ResolveFlightDialog'

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-md bg-indigo-50 px-3 py-2 text-xs text-gray-600">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" aria-hidden />
      <div className="min-w-0 space-y-1">{children}</div>
    </div>
  )
}

export const legendClass = 'mb-1.5 block text-sm font-medium text-gray-700'
export const choiceClass = (on: boolean) =>
  cn(
    'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm text-gray-900 focus-within:ring-2 focus-within:ring-indigo-200 sm:min-h-0',
    on ? 'border-indigo-500' : 'border-gray-300',
  )

export function TripField({ value, onChange }: { value: FlightTrip; onChange: (trip: FlightTrip) => void }) {
  const id = useId()
  return (
    <Field id={id} label="Flights" hint="Domestic means both airports are in the same country, in any country.">
      <select
        id={id}
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value as FlightTrip)}
        aria-describedby={`${id}-msg`}
      >
        {Object.entries(TRIP_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** "Only for…": the conditions every flight price rule can have. */
export function OnlyForFields({
  form,
  errors,
  onChange,
}: {
  form: ConditionsForm
  errors: ConditionsFormErrors
  onChange: (patch: Partial<ConditionsForm>) => void
}) {
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const text = (f: 'airlines' | 'origin' | 'destination' | 'countries', hint = false) => ({
    id: id(f),
    value: form[f],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [f]: e.target.value }),
    autoComplete: 'off',
    className: inputClass,
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] || hint ? `${id(f)}-msg` : undefined,
  })
  const toggleCabin = (cabin: FlightCabin) =>
    onChange({ cabins: form.cabins.includes(cabin) ? form.cabins.filter((c) => c !== cabin) : [...form.cabins, cabin] })

  return (
    <fieldset className="space-y-4 border-t border-gray-200 pt-4">
      <legend className="sr-only">Only for…</legend>
      <div>
        <p className="text-sm font-medium text-gray-700" aria-hidden>
          Only for…
        </p>
        <p className="text-xs text-gray-500">Leave a field empty to match any.</p>
      </div>
      <Field id={id('airlines')} label="Airlines" hint="Codes or TravelFusion supplier names, separated by commas." error={errors.airlines}>
        <input {...text('airlines', true)} placeholder="QF, JQ" />
      </Field>
      <fieldset>
        <legend className={legendClass}>Cabins</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(Object.entries(CABIN_LABELS) as Array<[FlightCabin, string]>).map(([value, label]) => (
            <label key={value} className={choiceClass(form.cabins.includes(value))}>
              <input type="checkbox" checked={form.cabins.includes(value)} onChange={() => toggleCabin(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={id('origin')} label="Origin" hint="A route matches in both directions." error={errors.origin}>
          <input {...text('origin', true)} maxLength={3} placeholder="SYD" className={cn(inputClass, 'uppercase')} />
        </Field>
        <Field id={id('destination')} label="Destination" error={errors.destination}>
          <input {...text('destination')} maxLength={3} placeholder="MEL" className={cn(inputClass, 'uppercase')} />
        </Field>
      </div>
      <Field id={id('countries')} label="Departure countries" hint="2-letter codes, separated by commas." error={errors.countries}>
        <input {...text('countries', true)} placeholder="AU, NZ" />
      </Field>
    </fieldset>
  )
}

export function FlightMarginFields({
  form,
  errors,
  onChange,
}: {
  form: MarginForm
  /** Only the ones to show now. */
  errors: MarginFormErrors
  onChange: (patch: Partial<MarginForm>) => void
}) {
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const text = (f: 'percent' | 'amount', hint = false) => ({
    id: id(f),
    value: form[f],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [f]: e.target.value }),
    autoComplete: 'off',
    className: inputClass,
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] || hint ? `${id(f)}-msg` : undefined,
  })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id={id('tier')} label="Fare tier">
          <select id={id('tier')} className={inputClass} value={form.tier} onChange={(e) => onChange({ tier: e.target.value as FareTier })}>
            {Object.entries(TIER_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <TripField value={form.trip} onChange={(trip) => onChange({ trip })} />
      </div>

      <fieldset>
        <legend className={legendClass}>Margin type</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ['PERCENT', 'Percentage of the airline fare'],
              ['FIXED', 'Fixed AUD per passenger'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className={choiceClass(form.type === value)}>
              <input type="radio" name={id('type')} value={value} checked={form.type === value} onChange={() => onChange({ type: value })} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {form.type === 'PERCENT' ? (
        <Field id={id('percent')} label="Margin %" hint="Of the airline fare only, not bags, seats or meals." error={errors.percent}>
          <input {...text('percent', true)} inputMode="decimal" placeholder="5" />
        </Field>
      ) : (
        <>
          <Field id={id('amount')} label="Amount per passenger (AUD)" error={errors.amount}>
            <input {...text('amount')} inputMode="decimal" placeholder="15.00" />
          </Field>
          <div className="flex flex-col gap-3">
            <Switch checked={form.countInfants} onChange={(countInfants) => onChange({ countInfants })} label="Charge infants" />
            <Switch
              checked={form.perDirection}
              onChange={(perDirection) => onChange({ perDirection })}
              label="Charge each direction of a round trip"
              className="[&>button]:shrink-0"
            />
          </div>
        </>
      )}

      <OnlyForFields form={form} errors={errors} onChange={onChange} />

      <Note>
        <p>
          One rule applies per fare, they never add up: highest priority first, then the most specific, then the most recently changed. A
          search keeps the rules it started with, so a change applies to new searches. Existing bookings never change.
        </p>
        <p>The airline&apos;s own fares, and flights without cards, use the Saver rules.</p>
      </Note>
    </div>
  )
}

export function FlightRefundFields({ option, onChange }: { option: FlightRefundOption; onChange: (option: FlightRefundOption) => void }) {
  const name = useId()
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className={legendClass}>When a customer cancels</legend>
        <div className="space-y-2">
          {(Object.entries(REFUND_OPTIONS) as Array<[FlightRefundOption, string]>).map(([value, label]) => (
            <label key={value} className={choiceClass(option === value)}>
              <input type="radio" name={name} value={value} checked={option === value} onChange={() => onChange(value)} />
              <span>
                <strong className="font-semibold">{value}</strong> · {label}
                {value === 'B' && <span className="block text-xs text-gray-500">Used when no refund option is published.</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Note>
        <p>
          One refund option applies at a time: highest priority first, then the most recently changed. A search keeps the option it started
          with, so a change applies to new searches. Existing bookings never change.
        </p>
      </Note>
    </div>
  )
}
