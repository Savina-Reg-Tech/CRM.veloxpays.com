// On the flight booking page: cancel a confirmed booking, with or without a customer request.
// The server decides eligibility; this only asks (preview) and shows what it says.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Info, PlaneTakeoff } from 'lucide-react'
import Button from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import Skeleton from '@/components/ui/Skeleton'
import { auditError } from '../../audit'
import { FLIGHT_CANCELLATIONS_PATH, notDeparted } from '../../flightCancellations'
import { useCancellationPreview } from '../../hooks/useVVFlightCancellations'
import type { FlightBookingDetail } from '../../types'
import { CancelThroughApiDialog, OpenCancellationDialog } from './CancellationDialogs'

export default function CancellationPanel({ booking }: { booking: FlightBookingDetail }) {
  // Only a confirmed booking that hasn't flown can be cancelled; anything else needs no question.
  const eligible = booking.status === 'SUCCEEDED' && notDeparted(booking.departureDate)
  const { data, isLoading, isError, error, refetch, isFetching } = useCancellationPreview(booking.orderNo, eligible)
  const [dialog, setDialog] = useState<'api' | 'request' | null>(null)

  if (!eligible) return null

  const failure = isError ? auditError(error, 'Could not check cancellation options.') : null

  return (
    <Card padding="sm" className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
        <span className="text-gray-400" aria-hidden>
          <PlaneTakeoff className="h-4 w-4" />
        </span>
        Cancel this booking
      </h2>

      {isLoading ? (
        <div aria-busy="true" aria-label="Checking cancellation options">
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      ) : failure ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p role="alert" className="text-sm text-red-600">
            {failure.forbidden ? "You don't have permission to cancel bookings." : failure.message}
            {failure.requestId ? ` (Ref: ${failure.requestId})` : ''}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
            Try again
          </Button>
        </div>
      ) : data ? (
        data.problem ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" aria-hidden />
            <div className="min-w-0">
              <p className="break-words">{data.problem}</p>
              <Link to={FLIGHT_CANCELLATIONS_PATH} className="mt-1 inline-block text-indigo-600 hover:underline">
                Open flight cancellations
              </Link>
            </div>
          </div>
        ) : data.mode === 'API' && data.preview ? (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm text-gray-600">
              This airline can be cancelled through TravelFusion. You&apos;ll see the airline&apos;s quote before anything happens.
            </p>
            <Button variant="danger" className="min-h-11 shrink-0 sm:min-h-0" onClick={() => setDialog('api')}>
              <Ban className="h-4 w-4" aria-hidden />
              Cancel through TravelFusion
            </Button>
          </div>
        ) : data.mode === 'API' ? (
          <p className="text-sm text-gray-500">No cancellation quote is available right now. Try again in a moment.</p>
        ) : (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-sm text-gray-600">
              This airline can&apos;t be cancelled through TravelFusion. Open a cancellation, cancel it with the airline, then record what they decided. The
              booking stays active until then.
            </p>
            <Button variant="danger" className="min-h-11 shrink-0 sm:min-h-0" onClick={() => setDialog('request')}>
              <Ban className="h-4 w-4" aria-hidden />
              Cancel this booking
            </Button>
          </div>
        )
      ) : null}

      {dialog === 'api' && data?.preview && <CancelThroughApiDialog booking={booking} quote={data.preview} onClose={() => setDialog(null)} />}
      {dialog === 'request' && <OpenCancellationDialog booking={booking} onClose={() => setDialog(null)} />}
    </Card>
  )
}
