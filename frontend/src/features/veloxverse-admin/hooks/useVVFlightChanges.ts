import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { vvFlightChangeService } from '../vvAdminService'
import { canRecordChange } from '../flightChanges'
import { FLIGHT_KEYS } from './useVVFlightBookings'
import { CANCELLATION_KEYS } from './useVVFlightCancellations'
import type { CompleteFlightChangeInput, FlightChange, FlightChangeListParams, OpenFlightChangeInput, QuoteFlightChangeInput } from '../types'

export const CHANGE_KEYS = {
  all: ['vv-flight-changes'] as const,
  list: (params: FlightChangeListParams) => ['vv-flight-changes', 'list', params] as const,
  detail: (reference: string) => ['vv-flight-changes', 'detail', reference] as const,
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } })?.response?.status

/** 403 / 404 won't change on a second try. */
const retryRead = (count: number, err: unknown) => statusOf(err) !== 403 && statusOf(err) !== 404 && count < 1

const listQuery = (params: FlightChangeListParams) => ({
  queryKey: CHANGE_KEYS.list(params),
  queryFn: () => vvFlightChangeService.list(params),
  staleTime: 30_000,
  retry: retryRead,
})

export function useVVFlightChanges(params: FlightChangeListParams, options?: { enabled?: boolean }) {
  return useQuery({ ...listQuery(params), enabled: options?.enabled ?? true })
}

const PAID: FlightChangeListParams = { status: 'PAID', page: 1, limit: 100 }
const LIVE = { refetchInterval: 60_000, refetchIntervalInBackground: false, refetchOnWindowFocus: true } as const

/** The open queue. Paid ones are read on their own too, so they are never lost behind 100 older requests. */
export function useChangeQueue(enabled: boolean) {
  return useQueries({ queries: [PAID, { open: true as const, page: 1, limit: 100 }].map((p) => ({ ...listQuery(p), ...LIVE, enabled })) })
}

/** Online changes that need staff (`total` of a 1-row read). */
export function useChangeReviewCount() {
  return useQuery({ ...listQuery({ review: true, page: 1, limit: 1 }), ...LIVE, retry: false }).data?.total
}

/** Waiting on staff: requests to price, and paid changes to make or check. */
export function useChangeBadge(): number {
  const [requested, paid] = useQueries({
    queries: [{ status: 'REQUESTED' as const, page: 1, limit: 1 }, PAID].map((p) => ({ ...listQuery(p), ...LIVE, retry: false })),
  })
  return (requested.data?.total ?? 0) + (paid.data?.rows.filter(canRecordChange).length ?? 0)
}

export function useVVFlightChange(reference: string) {
  return useQuery({
    queryKey: CHANGE_KEYS.detail(reference),
    queryFn: () => vvFlightChangeService.get(reference),
    enabled: !!reference,
    // What staff may do depends on the live status — always ask again on opening, and while it can move by itself.
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: (q) => (q.state.data?.status === 'PAID' || q.state.data?.status === 'ACCEPTED' ? 30_000 : false),
    retry: retryRead,
  })
}

/** Sent once, now — never retried, never held back until a connection returns. */
function useChangeMutation<T>(send: (input: T) => Promise<FlightChange>) {
  const qc = useQueryClient()
  const refresh = () => {
    // The booking, whether it can be cancelled, and the billing reports can all have moved.
    for (const queryKey of [CHANGE_KEYS.all, FLIGHT_KEYS.all, CANCELLATION_KEYS.all, ['vv-billing']]) void qc.invalidateQueries({ queryKey })
  }
  return useMutation({
    mutationFn: send,
    retry: false,
    networkMode: 'always',
    onSuccess: async (updated) => {
      await qc.cancelQueries({ queryKey: CHANGE_KEYS.detail(updated.reference) })
      qc.setQueryData(CHANGE_KEYS.detail(updated.reference), updated)
      refresh()
    },
    // A 400 changed nothing; anything else may have — ask again.
    onError: (err) => {
      if (statusOf(err) !== 400) refresh()
    },
  })
}

export const useQuoteChange = (reference: string) => useChangeMutation((input: QuoteFlightChangeInput) => vvFlightChangeService.quote(reference, input))
export const useCompleteChange = (reference: string) => useChangeMutation((input: CompleteFlightChangeInput) => vvFlightChangeService.complete(reference, input))
export const useRejectChange = (reference: string) => useChangeMutation((note: string) => vvFlightChangeService.reject(reference, note))
export const useOpenChange = (orderNo: string) => useChangeMutation((input: OpenFlightChangeInput) => vvFlightChangeService.open(orderNo, input))
