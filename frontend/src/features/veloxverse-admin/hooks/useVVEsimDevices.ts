import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { vvEsimDeviceService } from '../vvAdminService'
import type { EsimDeviceGuideInput } from '../types'

const KEY = ['vv-esim-devices']

export function useVVEsimDevices() {
  return useQuery({ queryKey: KEY, queryFn: vvEsimDeviceService.list })
}

export function useVVSaveEsimDevice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: EsimDeviceGuideInput }) =>
      id ? vvEsimDeviceService.update(id, input) : vvEsimDeviceService.create(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}

export function useVVDeleteEsimDevice() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => vvEsimDeviceService.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  })
}
