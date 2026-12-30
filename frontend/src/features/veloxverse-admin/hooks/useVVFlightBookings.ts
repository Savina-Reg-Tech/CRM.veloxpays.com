import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { vvFlightBookingService } from '../vvAdminService'
import type { FlightBookingListParams, ResolveFlightBookingInput } from '../types'

export const FLIGHT_KEYS = {
  all: ['vv-flights'] as const,
  lists: ['vv-flights', 'list'] as const,
  list: (params: FlightBookingListParams) => ['vv-flights', 'list', params] as const,
  detail: (orderNo: string) => ['vv-flights', 'detail', orderNo] as const,
  badge: ['vv-flights', 'badge'] as const,
}

/** 403 / 404 won't change on a second try. */
const retryRead = (count: number, err: unknown) => {
  const status = (err as { response?: { status?: number } })?.response?.status
  return status !== 403 && status !== 404 && count < 1
}

export function useVVFlightBookings(params: FlightBookingListParams, options?: { enabled?: boolean }) {
  const qc = useQueryClient()
  return useQuery({
    queryKey: FLIGHT_KEYS.list(params),
    queryFn: async () => {
      const data = await vvFlightBookingService.list(params)
      // Every list answer carries the queue size — keep the menu badge in step with the page.
      qc.setQueryData(FLIGHT_KEYS.badge, data.summary.needsReview)
      return data
    },
    // Keep the rows on screen while paging or filtering, but never show one tab's rows on the other.
    placeholderData: (prev, prevQuery) =>
      (prevQuery?.queryKey[2] as FlightBookingListParams | undefined)?.needsReview === params.needsReview ? prev : undefined,
    staleTime: 30_000,
    retry: retryRead,
    enabled: options?.enabled ?? true,
  })
}

/** One customer's flights, newest first (the latest 100). */
export function useVVCustomerFlights(userId: string | undefined) {
  const params: FlightBookingListParams = { userId, limit: 100 }
  return useQuery({
    queryKey: FLIGHT_KEYS.list(params),
    queryFn: async () => {
      const data = await vvFlightBookingService.list(params)
      // An older VeloxVerse ignores `userId` and sends everyone's — never show another customer's.
      return data.bookings.filter((b) => b.customer.userId === userId)
    },
    enabled: !!userId,
    staleTime: 30_000,
    retry: retryRead,
  })
}

/** How many bookings are flagged for review (`summary.needsReview`) — the menu badge. */
export function useFlightReviewBadge() {
  return useQuery({
    queryKey: FLIGHT_KEYS.badge,
    queryFn: async () => (await vvFlightBookingService.list({ needsReview: true, limit: 1 })).summary.needsReview,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: false,
  })
}

export function useVVFlightBooking(orderNo: string | undefined) {
  return useQuery({
    queryKey: FLIGHT_KEYS.detail(orderNo ?? ''),
    queryFn: () => vvFlightBookingService.getDetail(orderNo!),
    enabled: !!orderNo,
    // `canResolve` decides whether staff get the close buttons — always ask again on opening.
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: retryRead,
  })
}

/** Lists, badge and billing reports are out of date once a booking was closed (or changed under us). */
function refreshQueues(qc: QueryClient) {
  // A cached list that isn't on screen would flash the old queue when reopened — drop it.
  qc.removeQueries({ queryKey: FLIGHT_KEYS.lists, type: 'inactive' })
  void qc.invalidateQueries({ queryKey: FLIGHT_KEYS.lists })
  void qc.invalidateQueries({ queryKey: FLIGHT_KEYS.badge })
}

export function useResolveFlightBooking(orderNo: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: ResolveFlightBookingInput) => vvFlightBookingService.resolve(orderNo, input),
    // Irreversible (and may move money): sent once, now — never retried, and never held back to be
    // sent later when a lost connection returns.
    retry: false,
    networkMode: 'always',
    onSuccess: async (booking) => {
      // A read still in flight could overwrite the closed booking with its old state.
      await qc.cancelQueries({ queryKey: FLIGHT_KEYS.detail(orderNo) })
      qc.setQueryData(FLIGHT_KEYS.detail(orderNo), booking)
      refreshQueues(qc)
      void qc.invalidateQueries({ queryKey: ['vv-billing'] })
    },
    // A 400 changed nothing. Anything else (409, 404, timeout, 5xx) means what is on screen may be
    // wrong — ask VeloxVerse again.
    onError: (err) => {
      if ((err as { response?: { status?: number } })?.response?.status === 400) return
      void qc.invalidateQueries({ queryKey: FLIGHT_KEYS.detail(orderNo) })
      refreshQueues(qc)
    },
  })
}
