// On the flight booking page: what the airline changed on it.
import { Link } from 'react-router-dom'
import { PlaneTakeoff } from 'lucide-react'
import Badge from '@/components/ui/Badge'
import Button from '@/components/ui/Button'
import { auditError } from '../../audit'
import { airlineChangePath, airlineStatusMeta, reasonLabel, severityMeta } from '../../airlineChanges'
import { relativeTime } from '../../flightBookings'
import { useVVAirlineChanges } from '../../hooks/useVVAirlineChanges'
import { Section } from './FlightParts'

export default function AirlineChangePanel({ orderNo }: { orderNo: string }) {
  const { data, isError, error, refetch, isFetching } = useVVAirlineChanges({ orderNo, limit: 100 })
  const rows = data?.rows ?? []
  if (!rows.length && !isError) return null

  return (
    <Section icon={<PlaneTakeoff className="h-4 w-4" />} title="Changes by the airline">
      {isError && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-sm text-red-600">
            {auditError(error, 'Could not load airline changes.').message}
          </p>
          <Button variant="outline" size="sm" onClick={() => void refetch()} loading={isFetching}>
            Try again
          </Button>
        </div>
      )}
      <ul className="divide-y divide-gray-100">
        {rows.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0">
            <div className="min-w-0">
              <Link to={airlineChangePath(c.reference)} className="font-mono text-xs font-semibold text-indigo-600 hover:underline">
                {c.reference}
              </Link>
              <p className="text-gray-700">{c.reasons.map(reasonLabel).join(' · ')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
              {relativeTime(c.foundAt)}
              <Badge variant={severityMeta(c.severity).variant}>{severityMeta(c.severity).label}</Badge>
              <Badge variant={airlineStatusMeta(c.status).variant}>{airlineStatusMeta(c.status).label}</Badge>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
