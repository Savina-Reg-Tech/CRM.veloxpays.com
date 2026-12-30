// Flexi add-on part of the pricing rule form. Velox pays real money here, so no amount is ever pre-filled.
import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { EXTRA_LABELS, capAboveAddOn, type FlexiForm, type FlexiFormErrors } from '../../flightFlexi'
import type { FlexiExtra } from '../../types'
import { Field, inputClass } from '../flights/ResolveFlightDialog'
import { Choices } from './FlightCardsFields'
import { Note, OnlyForFields, TripField, choiceClass, legendClass } from './FlightRuleFields'

export function FlightFlexiFields({
  form,
  errors,
  onChange,
}: {
  form: FlexiForm
  /** Only the ones to show now. */
  errors: FlexiFormErrors
  onChange: (patch: Partial<FlexiForm>) => void
}) {
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const text = (f: 'addOn' | 'cancelPercent' | 'changePercent' | 'cap', hint = false) => ({
    id: id(f),
    value: form[f],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange({ [f]: e.target.value }),
    autoComplete: 'off',
    inputMode: 'decimal' as const,
    className: inputClass,
    'aria-invalid': errors[f] ? true : undefined,
    'aria-describedby': errors[f] || hint ? `${id(f)}-msg` : undefined,
  })
  const toggle = (x: FlexiExtra) => onChange({ free: form.free.includes(x) ? form.free.filter((f) => f !== x) : [...form.free, x] })

  return (
    <div className="space-y-4">
      <Choices
        legend="Flexi on these flights"
        value={form.available ? 'YES' : 'NO'}
        options={[
          ['YES', 'Sell Flexi here'],
          ['NO', 'Do not sell Flexi here'],
        ]}
        onChange={(v) => onChange({ available: v === 'YES' })}
      />

      {form.available && (
        <>
          <Field id={id('addOn')} label="Add-on price (AUD)" hint="On top of the airline fare and the Flexi margin." error={errors.addOn}>
            <input {...text('addOn', true)} />
          </Field>
          <Choices
            legend="Charged"
            value={form.per}
            options={[
              ['PASSENGER', 'Per passenger (not infants)'],
              ['BOOKING', 'Per booking'],
            ]}
            onChange={(per) => onChange({ per })}
          />
          <fieldset>
            <legend className={legendClass}>What Velox pays for</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(Object.entries(EXTRA_LABELS) as Array<[FlexiExtra, string]>).map(([value, label]) => (
                <label key={value} className={choiceClass(form.free.includes(value))}>
                  <input type="checkbox" checked={form.free.includes(value)} onChange={() => toggle(value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <Field
            id={id('cancelPercent')}
            label="Velox pays this % of the airline's cancellation fee"
            hint="0 to 100. Leave empty for none."
            error={errors.cancelPercent}
          >
            <input {...text('cancelPercent', true)} />
          </Field>
          <Field
            id={id('changePercent')}
            label="Velox pays this % of the airline's date change fee"
            hint="0 to 100. Leave empty for none."
            error={errors.changePercent}
          >
            <input {...text('changePercent', true)} />
          </Field>
          <Field
            id={id('cap')}
            label="Most Velox pays per booking (AUD)"
            hint="Free extras, cancellation help and date change help together."
            error={errors.cap}
          >
            <input {...text('cap', true)} />
          </Field>
          <div aria-live="polite">
            {capAboveAddOn(form) && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                Velox can pay out more than the add-on on a booking.
              </p>
            )}
          </div>
        </>
      )}

      <TripField value={form.trip} onChange={(trip) => onChange({ trip })} />
      <OnlyForFields form={form} errors={errors} onChange={onChange} />

      <Note>
        <p>Velox really pays these costs: the airline still charges for the seat, meal and fee. The cap covers all of them together.</p>
        <p>One rule applies per flight: highest priority, then the most specific, then the newest.</p>
        <p>New searches only; bookings keep the terms they were sold with.</p>
        <p>
          Date change help covers the airline&apos;s change fee only, never a dearer fare. It is offered to customers only while date changes are switched on in
          VeloxVerse; until then new Flexi fares are sold without it.
        </p>
      </Note>
    </div>
  )
}
