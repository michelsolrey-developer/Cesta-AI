import { supabase } from '../lib/supabase'

export function useApiToken() {
  return async function getToken(): Promise<string> {
    const { data } = await supabase.auth.getSession()
    return data.session?.access_token ?? ''
  }
}
