import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getListas, deleteLista, deleteListas } from '../lib/api'
import { useApiToken } from './useApiToken'

export function useListas() {
  const getToken = useApiToken()
  const { data: listas = [], isLoading, refetch } = useQuery({
    queryKey: ['listas'],
    queryFn: async () => {
      const token = await getToken()
      return getListas(token)
    },
  })
  return { listas, isLoading, refetch }
}

export function useDeleteLista() {
  const getToken = useApiToken()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const token = await getToken()
      return deleteLista(token, id)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['listas'] })
    },
  })
}

export function useDeleteListas() {
  const getToken = useApiToken()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const token = await getToken()
      return deleteListas(token, ids)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['listas'] })
    },
  })
}
