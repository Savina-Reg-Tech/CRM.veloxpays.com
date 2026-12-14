import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { serviceCatalogClient } from '@/features/customers/customerService'
import type { CreateServiceInput, UpdateServiceInput } from '@/types'

/** Every catalog service, including those switched off. */
export function useAllServices() {
  return useQuery({ queryKey: ['service-catalog', 'all'], queryFn: serviceCatalogClient.listAll })
}

export function useCreateService() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateServiceInput) => serviceCatalogClient.create(input),
    // Also refreshes the customer form's list (same key prefix).
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['service-catalog'] }),
  })
}

export function useUpdateService() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: UpdateServiceInput }) => serviceCatalogClient.update(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['service-catalog'] }),
  })
}
