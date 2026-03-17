import { useQuery } from '@tanstack/react-query'
import { getCompras } from '../lib/api'
import { useApiToken } from './useApiToken'

export function useCompras() {
  const getToken = useApiToken()
  return useQuery({
    queryKey: ['compras'],
    queryFn: async () => {
      const token = await getToken()
      return getCompras(token)
    },
  })
}
