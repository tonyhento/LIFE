import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseEnv } from './env'

/** Cliente único. `null` quando o .env.local não está configurado. */
export const supabase: SupabaseClient | null =
  supabaseEnv.status === 'ok'
    ? createClient(supabaseEnv.url, supabaseEnv.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      })
    : null
