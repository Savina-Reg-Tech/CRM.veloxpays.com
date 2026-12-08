import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { vvFlightCancellationService } from '../vvAdminService'
import { FLIGHT_KEYS } from './useVVFlightBookings'
import type { CancelThroughApiInput, FlightCancellation, FlightCancellationListParams, RecordCancellationOutcomeInput } from '../types'

export const CANCELLATION_KEYS = {
  all: ['vv-flight-cancellations'] as const,
  list: (params: FlightCancellationListParams) => ['vv-flight-cancellations', 'list', params] as const,
  detail: (reference: string) => ['vv-flight-cancellations', 'detail', reference] as const,
  preview: (orderNo: string) => ['vv-flight-cancellations', 'preview', orderNo] as const,
  counts: ['vv-flight-cancellations', 'counts'] as const,
}

/** 403 / 404 won't change on a second try. */
const retryRead = (count: number, err: unknown) => {
  const status = (err as { response?: { status?: number } })?.response?.status
  return status !== 403 && status !== 404 && count < 1
}

export function useVVFlightCancellations(params: FlightCancellationListParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: CANCELLATION_KEYS.list(params),
    queryFn: () => vvFlightCancellationService.list(params),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    retry: retryRead,
    enabled: options?.enabled ?? true,
  })
}

/** The "needs action" queue: open requests plus everything VeloxVerse flagged for review (two reads, merged by the page). */
export function useCancellationQueue() {
  const results = useQueries({
    queries: [{ status: 'REQUESTED' as const }, { needsReview: true as const }].map((filter) => {
      const params: FlightCancellationListParams = { ...filter, page: 1, limit: 100 }
      return {
        queryKey: CANCELLATION_KEYS.list(params),
        queryFn: () => vvFlightCancellationService.list(params),
        staleTime: 30_000,
        retry: retryRead,
      }
    }),
  })
  return results
}

const COUNT_FILTERS = [
  { status: 'REQUESTED' as const },
  { status: 'UNCONFIRMED' as const },
  { refundStatus: 'REVIEW' as const },
]

/** Dashboard counts: open requests, unconfirmed cancellations, refunds needing review (`total` of a 1-row read each). */
export function useCancellationCounts() {
  const results = useQueries({
    queries: COUNT_FILTERS.map((filter) => {
      const params: FlightCancellationListParams = { ...filter, page: 1, limit: 1 }
      return {
        queryKey: [...CANCELLATION_KEYS.counts, filter] as const,
        queryFn: async () => (await vvFlightCancellationService.list(params)).total,
        refetchInterval: 60_000,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: true,
        staleTime: 30_000,
        retry: false,
      }
    }),
  })
  const [requests, unconfirmed, review] = results.map((r) => r.data)
  return {
    requests,
    unconfirmed,
    review,
    /** Everything waiting on a person — the menu badge. */
    total: (requests ?? 0) + (unconfirmed ?? 0) + (review ?? 0),
    isError: results.some((r) => r.isError),
  }
}

export function useCancellationBadge() {
  return useCancellationCounts().total
}

export function useVVFlightCancellation(reference: string | undefined) {
  return useQuery({
    queryKey: CANCELLATION_KEYS.detail(reference ?? ''),
    queryFn: () => vvFlightCancellationService.get(reference!),
    enabled: !!reference,
    // What staff may do depends on the live status — always ask again on opening.
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: retryRead,
  })
}

/** Read-only quote; fetched fresh each time the booking page opens. */
export function useCancellationPreview(orderNo: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: CANCELLATION_KEYS.preview(orderNo ?? ''),
    queryFn: () => vvFlightCancellationService.preview(orderNo!),
    enabled: enabled && !!orderNo,
    refetchOnMount: 'always',
    staleTime: 0,
    gcTime: 0,
    retry: retryRead,
  })
}

function useRefreshAfterChange() {
  const qc = useQueryClient()
  return (orderNo?: string) => {
    qc.removeQueries({ queryKey: CANCELLATION_KEYS.all, type: 'inactive' })
    void qc.invalidateQueries({ queryKey: CANCELLATION_KEYS.all })
    // The booking, its list and the refund reports can all have moved.
    void qc.invalidateQueries({ queryKey: FLIGHT_KEYS.all })
    if (orderNo) void qc.invalidateQueries({ queryKey: FLIGHT_KEYS.detail(orderNo) })
    void qc.invalidateQueries({ queryKey: ['vv-billing'] })
  }
}

/** Irreversible mutations: sent once, now — never retried, never held back until a connection returns. */
const ONCE = { retry: false, networkMode: 'always' } as const

export function useRecordCancellationOutcome(reference: string) {
  const qc = useQueryClient()
  const refresh = useRefreshAfterChange()
  return useMutation({
    mutationFn: (input: RecordCancellationOutcomeInput) => vvFlightCancellationService.recordOutcome(reference, input),
    ...ONCE,
    onSuccess: async (updated: FlightCancellation) => {
      await qc.cancelQueries({ queryKey: CANCELLATION_KEYS.detail(reference) })
      qc.setQueryData(CANCELLATION_KEYS.detail(reference), updated)
      refresh(updated.orderNo)
    },
    // A 400 changed nothing; anything else may have — ask again.
    onError: (err) => {
      if ((err as { response?: { status?: number } })?.response?.status === 400) return
      void qc.invalidateQueries({ queryKey: CANCELLATION_KEYS.detail(reference) })
      refresh()
    },
  })
}

export function useCancelThroughApi(orderNo: string) {
  const refresh = useRefreshAfterChange()
  return useMutation({
    mutationFn: (input: CancelThroughApiInput) => vvFlightCancellationService.cancelThroughApi(orderNo, input),
    ...ONCE,
    onSuccess: () => refresh(orderNo),
    onError: (err) => {
      if ((err as { response?: { status?: number } })?.response?.status === 400) return
      refresh(orderNo)
    },
  })
}

export function useOpenCancellationRequest(orderNo: string) {
  const refresh = useRefreshAfterChange()
  return useMutation({
    mutationFn: (note: string) => vvFlightCancellationService.openRequest(orderNo, note),
    ...ONCE,
    onSuccess: () => refresh(orderNo),
    onError: (err) => {
      if ((err as { response?: { status?: number } })?.response?.status === 400) return
      refresh(orderNo)
    },
  })
}
