import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { vvAirlineChangeService } from '../vvAdminService'
import { FLIGHT_KEYS } from './useVVFlightBookings'
import type { AirlineChangeListParams, CloseAirlineChangeInput } from '../types'

export const AIRLINE_CHANGE_KEYS = {
  all: ['vv-airline-changes'] as const,
  list: (params: AirlineChangeListParams) => ['vv-airline-changes', 'list', params] as const,
  detail: (reference: string) => ['vv-airline-changes', 'detail', reference] as const,
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } })?.response?.status
/** 403 / 404 won't change on a second try. */
const retryRead = (count: number, err: unknown) => statusOf(err) !== 403 && statusOf(err) !== 404 && count < 1
const LIVE = { refetchInterval: 60_000, refetchIntervalInBackground: false, refetchOnWindowFocus: true } as const

export const useVVAirlineChanges = (params: AirlineChangeListParams) =>
  useQuery({ queryKey: AIRLINE_CHANGE_KEYS.list(params), queryFn: () => vvAirlineChangeService.list(params), staleTime: 30_000, retry: retryRead, ...LIVE })

/** Waiting on staff. */
export function useAirlineChangeBadge(): number {
  const params: AirlineChangeListParams = { status: 'WAITING_STAFF', page: 1, limit: 1 }
  return useQuery({ queryKey: AIRLINE_CHANGE_KEYS.list(params), queryFn: () => vvAirlineChangeService.list(params), staleTime: 30_000, retry: false, ...LIVE }).data?.total ?? 0
}

export const useVVAirlineChange = (reference: string) =>
  useQuery({
    queryKey: AIRLINE_CHANGE_KEYS.detail(reference),
    queryFn: () => vvAirlineChangeService.get(reference),
    enabled: !!reference,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: retryRead,
  })

/** Sent once, never retried. */
export function useCloseAirlineChange(reference: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CloseAirlineChangeInput) => vvAirlineChangeService.close(reference, input),
    retry: false,
    networkMode: 'always',
    onSuccess: (updated) => qc.setQueryData(AIRLINE_CHANGE_KEYS.detail(reference), updated),
    onSettled: () => {
      for (const queryKey of [AIRLINE_CHANGE_KEYS.all, FLIGHT_KEYS.all]) void qc.invalidateQueries({ queryKey })
    },
  })
}
