// On the flight booking page: its date changes, and opening one for a customer who phoned.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { auditError } from '../../audit'
import { relativeTime } from '../../flightBookings'
import { notDeparted, openCancellation } from '../../flightCancellations'
import { changeStatusMeta, datesText, flightChangePath } from '../../flightChanges'
import { useVVFlightChanges } from '../../hooks/useVVFlightChanges'
import type { FlightBookingDetail } from '../../types'
import { OpenChangeDialog } from './ChangeForms'
import { Section } from './FlightParts'

export default function ChangePanel({ booking }: { booking: FlightBookingDetail }) {
  const { data, isError, error, refetch, isFetching } = useVVFlightChanges({ orderNo: booking.orderNo, limit: 100 })
  const [open, setOpen] = useState(false)
  const canRequest = booking.status === 'SUCCEEDED' && notDeparted(booking.departureDate)
  const cancellation = openCancellation(booking)
  const failure = isError ? auditError(error, 'Could not load date changes.') : null
  const rows = data?.rows ?? []

  if (!canRequest && !cancellation && !rows.length && !failure) return null

  return (
    <Section icon={<CalendarClock className="h-4 w-4" />} title="Date changes">
      <div className="space-y-3">
        {failure && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="text-sm text-red-600">
              {failure.message}
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
              Try again
            </Button>
          </div>
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-gray-100">
            {rows.map((c) => {
              const status = changeStatusMeta(c)
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0">
                  <div className="min-w-0">
                    <Link to={flightChangePath(c.reference)} className="font-mono text-xs font-semibold text-indigo-600 hover:underline">
                      {c.reference}
                    </Link>
                    <p className="text-gray-700">
                      {datesText(c.oldDates)} → {datesText(c.quote ?? c.newDates)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-500">
                    {relativeTime(c.requestedAt)}
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {cancellation ? (
          <p className="text-sm text-gray-600">A date change can&apos;t be requested while a cancellation is open.</p>
        ) : canRequest && (
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            <CalendarClock className="h-4 w-4" aria-hidden />
            Request date change
          </Button>
        )}
      </div>
      {open && <OpenChangeDialog booking={booking} onClose={() => setOpen(false)} />}
    </Section>
  )
}
