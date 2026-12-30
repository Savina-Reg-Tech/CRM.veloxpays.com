// Fare cards part of the pricing rule form: which airlines, what customers see, and our cards in order.
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import Button from '@/components/ui/Button'
import Switch from '@/components/ui/Switch'
import { CARD_LIMITS, showsCards, type CardForm, type CardsForm, type CardsFormErrors } from '../../flightCards'
import { TIER_LABELS } from '../../flightMargin'
import type { FareTier } from '../../types'
import { Field, inputClass } from '../flights/ResolveFlightDialog'
import { Note, choiceClass, legendClass } from './FlightRuleFields'

export function Choices<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string
  value: T
  options: ReadonlyArray<readonly [T, string]>
  onChange: (v: T) => void
}) {
  const name = useId()
  return (
    <fieldset>
      <legend className={legendClass}>{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map(([v, label]) => (
          <label key={v} className={choiceClass(value === v)}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function CardPanel({
  card,
  index,
  count,
  errors,
  onChange,
  onMove,
}: {
  card: CardForm
  index: number
  count: number
  errors: { name?: string; bullets?: string }
  onChange: (patch: Partial<CardForm>) => void
  onMove: (by: -1 | 1) => void
}) {
  const uid = useId()
  const id = (f: string) => `${uid}-${f}`
  const tier = TIER_LABELS[card.tier]
  const text = (f: 'name' | 'badge' | 'description' | 'bullets', error?: string) => ({
    id: id(f),
    value: card[f],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ [f]: e.target.value }),
    autoComplete: 'off',
    className: inputClass,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': `${id(f)}-msg`,
  })
  const used = (f: 'name' | 'badge' | 'description') => `${card[f].length} of ${CARD_LIMITS[f]} characters`

  return (
    <fieldset className="space-y-3 rounded-lg border border-gray-200 bg-white p-3 sm:p-4">
      <legend className="sr-only">
        Card {index + 1}: {tier}
      </legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900" aria-hidden>
          {index + 1}. {tier}
        </p>
        <div className="flex gap-2">
          {(
            [
              [-1, 'up', ArrowUp],
              [1, 'down', ArrowDown],
            ] as const
          ).map(([by, word, Icon]) => (
            <Button
              key={word}
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 sm:min-h-0"
              data-move={`${card.tier}${by}`}
              disabled={by === -1 ? index === 0 : index === count - 1}
              onClick={() => onMove(by)}
              aria-label={`Move ${tier} ${word}`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden /> Move {word}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <Switch checked={card.enabled} onChange={(enabled) => onChange({ enabled })} label={`Show the ${tier} card`} />
        {card.tier === 'FLEXI' && (
          <p className="mt-1 text-xs text-gray-500">
            Shown only on flights where a published Flexi rule applies. Its benefits are added to the card automatically, so do not repeat them
            in the bullets.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field id={id('name')} label="Name" hint={used('name')} error={errors.name}>
          <input {...text('name', errors.name)} maxLength={CARD_LIMITS.name} />
        </Field>
        <Field id={id('badge')} label="Badge (optional)" hint={used('badge')}>
          <input {...text('badge')} maxLength={CARD_LIMITS.badge} />
        </Field>
      </div>
      <Field id={id('description')} label="Description (optional)" hint={used('description')}>
        <textarea {...text('description')} rows={2} maxLength={CARD_LIMITS.description} />
      </Field>
      <Field
        id={id('bullets')}
        label="Bullets (optional)"
        hint={`One per line: up to ${CARD_LIMITS.bullets}, each up to ${CARD_LIMITS.bullet} characters.`}
        error={errors.bullets}
      >
        <textarea {...text('bullets', errors.bullets)} rows={3} />
      </Field>
      {card.tier === 'VV_SPECIAL' && (
        <Switch
          checked={card.strikeThrough}
          onChange={(strikeThrough) => onChange({ strikeThrough })}
          label="Show the Saver price struck through"
          className="[&>button]:shrink-0"
        />
      )}
    </fieldset>
  )
}

export function FlightCardsFields({
  form,
  errors,
  general,
  onChange,
}: {
  form: CardsForm
  /** Only the ones to show now. */
  errors: CardsFormErrors
  /** The other all-airlines rule with cards, if there is one. */
  general: 'PUBLISHED' | 'DRAFT' | null
  onChange: (patch: Partial<CardsForm>) => void
}) {
  const airlinesId = useId()
  const list = useRef<HTMLDivElement>(null)
  // Reordering moves the button that was pressed: keep the focus on it, or on its pair at either end.
  const [moved, setMoved] = useState<{ tier: FareTier; by: -1 | 1 } | null>(null)
  useEffect(() => {
    if (!moved) return
    const find = (by: number) => list.current?.querySelector<HTMLButtonElement>(`[data-move="${moved.tier}${by}"]`)
    const same = find(moved.by)
    ;(same && !same.disabled ? same : find(-moved.by))?.focus()
  }, [moved])

  const move = (index: number, by: -1 | 1) => {
    const cards = [...form.cards]
    ;[cards[index], cards[index + by]] = [cards[index + by], cards[index]]
    onChange({ cards })
    setMoved({ tier: form.cards[index].tier, by })
  }

  return (
    <div className="space-y-4">
      <Choices
        legend="Which airlines"
        value={form.allAirlines ? 'ALL' : 'NAMED'}
        options={[
          ['ALL', 'All airlines'],
          ['NAMED', 'Only these airlines'],
        ]}
        onChange={(v) => onChange({ allAirlines: v === 'ALL' })}
      />
      {!form.allAirlines && (
        <Field id={airlinesId} label="Airlines" hint="Codes or TravelFusion supplier names, separated by commas." error={errors.airlines}>
          <input
            id={airlinesId}
            value={form.airlines}
            onChange={(e) => onChange({ airlines: e.target.value })}
            autoComplete="off"
            placeholder="IX, 6E"
            className={inputClass}
            aria-invalid={errors.airlines ? true : undefined}
            aria-describedby={`${airlinesId}-msg`}
          />
        </Field>
      )}
      <Choices
        legend="What customers see"
        value={form.mode}
        options={[
          ['VELOX', 'Our cards'],
          ['AIRLINE', "The airline's own fares"],
        ]}
        onChange={(mode) => onChange({ mode })}
      />
      {form.mode === 'VELOX' && !form.allAirlines && (
        <div className="space-y-2">
          <Choices
            legend="Cards for these airlines"
            value={form.inherit ? 'SAME' : 'OWN'}
            options={[
              ['SAME', 'Use the cards from the all-airlines rule'],
              ['OWN', 'Different cards for these airlines'],
            ]}
            onChange={(v) => onChange({ inherit: v === 'SAME' })}
          />
          {form.inherit && general !== 'PUBLISHED' && (
            <p className="text-xs text-amber-800">
              {general ? 'The all-airlines rule is still a draft' : 'There is no all-airlines rule with cards yet'}: these airlines show no
              cards until one is published.
            </p>
          )}
        </div>
      )}

      {showsCards(form) && (
        <div ref={list} className="space-y-3">
          <p className="text-sm font-medium text-gray-700">Cards, in the order customers see them</p>
          {form.cards.map((card, i) => (
            <CardPanel
              key={card.tier}
              card={card}
              index={i}
              count={form.cards.length}
              errors={errors.cards[card.tier] ?? {}}
              onChange={(patch) => onChange({ cards: form.cards.map((c) => (c.tier === card.tier ? { ...c, ...patch } : c)) })}
              onMove={(by) => move(i, by)}
            />
          ))}
          <p className="sr-only" aria-live="polite">
            {moved && `${TIER_LABELS[moved.tier]} is now card ${form.cards.findIndex((c) => c.tier === moved.tier) + 1} of ${form.cards.length}`}
          </p>
        </div>
      )}

      <Note>
        <p>
          A rule for named airlines beats the all-airlines rule. Each card uses its tier&apos;s margin rule: publish those first, or cards show
          the same price. A search keeps the cards it started with; bookings never change.
        </p>
      </Note>
    </div>
  )
}
