import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { vvNotificationService } from '../vvAdminService'

/** How many customers "everyone" is right now. */
export function useVVNotificationAudience() {
  return useQuery({ queryKey: ['vv-notifications', 'audience'], queryFn: vvNotificationService.audience })
}

export function useVVNotificationSends(page: number) {
  return useQuery({
    queryKey: ['vv-notifications', 'sends', page],
    queryFn: () => vvNotificationService.sends(page),
    placeholderData: (prev) => prev,
  })
}

/** Never retried by itself. A repeat by hand carries the same `requestId`, so VeloxVerse sends it once. */
export function useVVSendNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: vvNotificationService.send,
    retry: false,
    onSettled: () => qc.invalidateQueries({ queryKey: ['vv-notifications'] }),
  })
}
