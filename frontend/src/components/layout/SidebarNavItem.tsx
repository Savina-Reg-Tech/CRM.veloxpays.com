import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { NavItem } from '@/types'
import { usePickdropBadge } from '@/features/veloxverse-admin/hooks/usePickdropEmails'
import { useFlightReviewBadge } from '@/features/veloxverse-admin/hooks/useVVFlightBookings'
import { useCancellationBadge } from '@/features/veloxverse-admin/hooks/useVVFlightCancellations'
import { useAirlineChangeBadge } from '@/features/veloxverse-admin/hooks/useVVAirlineChanges'
import { useChangeBadge } from '@/features/veloxverse-admin/hooks/useVVFlightChanges'
import { navTarget } from '@/features/onboarding/targets'

interface Props {
  item: NavItem
  collapsed?: boolean
  onClick?: () => void
}

/** A red count next to a menu label (top corner when the menu is collapsed); hidden at 0. */
function CountBadge({ total, label, collapsed }: { total: number; label: string; collapsed: boolean }) {
  if (!total) return null
  const text = total > 99 ? '99+' : String(total)
  return collapsed ? (
    <span
      className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white"
      aria-label={label}
    >
      {text}
    </span>
  ) : (
    <span className="ml-auto rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white" aria-label={label}>
      {text}
    </span>
  )
}

/** Open Pick & Drop drafts + unmatched ViaTovia emails. Mounted only for roles that see the entry. */
function PickdropEmailsBadge({ collapsed }: { collapsed: boolean }) {
  const { total } = usePickdropBadge()
  return <CountBadge total={total} label={`${total} need action`} collapsed={collapsed} />
}

/** Flight bookings waiting for a staff check. Mounted only for roles that see the entry. */
function FlightReviewBadge({ collapsed }: { collapsed: boolean }) {
  const total = useFlightReviewBadge().data ?? 0
  return <CountBadge total={total} label={`${total} need review`} collapsed={collapsed} />
}

/** Cancellations waiting on a person: open requests, unconfirmed ones and refunds to settle. */
function FlightCancellationsBadge({ collapsed }: { collapsed: boolean }) {
  const total = useCancellationBadge()
  return <CountBadge total={total} label={`${total} need action`} collapsed={collapsed} />
}

/** Date changes waiting on staff: to price, or paid and still to be made. */
function FlightChangesBadge({ collapsed }: { collapsed: boolean }) {
  const total = useChangeBadge()
  return <CountBadge total={total} label={`${total} need action`} collapsed={collapsed} />
}

/** Changes made by airlines that wait on staff. */
function AirlineChangesBadge({ collapsed }: { collapsed: boolean }) {
  const total = useAirlineChangeBadge()
  return <CountBadge total={total} label={`${total} need action`} collapsed={collapsed} />
}

export default function SidebarNavItem({ item, collapsed = false, onClick }: Props) {
  const Icon = item.icon

  return (
    <NavLink
      to={item.path}
      onClick={onClick}
      data-tour={navTarget(item.path)}
      className={({ isActive }) =>
        cn(
          'relative flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
          collapsed && 'justify-center px-2',
          isActive
            ? 'bg-indigo-50 text-indigo-600 shadow-sm'
            : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
        )
      }
      title={collapsed ? item.label : undefined}
    >
      {({ isActive }) => (
        <>
          <Icon
            size={18}
            className={cn(
              'shrink-0',
              isActive ? 'text-indigo-600' : 'text-gray-400'
            )}
          />
          {!collapsed && item.label}
          {item.badge === 'pickdropEmails' && <PickdropEmailsBadge collapsed={collapsed} />}
          {item.badge === 'flightReview' && <FlightReviewBadge collapsed={collapsed} />}
          {item.badge === 'flightCancellations' && <FlightCancellationsBadge collapsed={collapsed} />}
          {item.badge === 'airlineChanges' && <AirlineChangesBadge collapsed={collapsed} />}
          {item.badge === 'flightChanges' && <FlightChangesBadge collapsed={collapsed} />}
        </>
      )}
    </NavLink>
  )
}
