import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getPerfil, updatePerfil, saveCredenciales } from '../lib/api'
import { useApiToken } from './useApiToken'
import type { Perfil } from '../types'

export function usePerfil() {
  const getToken = useApiToken()
  return useQuery({
    queryKey: ['perfil'],
    queryFn: async () => {
      const token = await getToken()
      return getPerfil(token)
    },
  })
}

export function useUpdatePerfil() {
  const getToken = useApiToken()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: Partial<Perfil>) => {
      const token = await getToken()
      return updatePerfil(token, data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['perfil'] })
    },
  })
}

export function useSaveCredenciales() {
  const getToken = useApiToken()
  return useMutation({
    mutationFn: async ({ email, password }: { email: string; password: string }) => {
      const token = await getToken()
      return saveCredenciales(token, email, password)
    },
  })
}
