import type { SupabaseClient } from '@supabase/supabase-js'
import { createContext, use } from 'react'

export interface User { id: string; email: string | null; name: string }
export type Result = { ok: true } | { ok: false; error: string }

export interface Auth {
  /** `demo`: só em desenvolvimento e sem .env.local; os dados ficam neste navegador. */
  mode: 'supabase' | 'demo' | 'sem-config'
  status: 'carregando' | 'dentro' | 'fora'
  user: User | null
  configError: string | null
  client: SupabaseClient | null
  signIn(email: string, password: string): Promise<Result>
  /** A resposta é a mesma se o e-mail já tiver conta. */
  signUp(email: string, password: string): Promise<Result>
  /** Apaga a conta e tudo dela no banco. Confere a senha antes. */
  deleteAccount(password: string): Promise<Result>
  requestReset(email: string): Promise<Result>
  updatePassword(password: string): Promise<Result>
  enterDemo(): void
  /** Demonstração pública: dados inventados, num banco que só existe nesta aba. */
  showcase: boolean
  openDemo(): Promise<Result>
  signOut(): Promise<Result>
}
export const AuthContext = createContext<Auth | null>(null)
export function useAuth(): Auth {
  const v = use(AuthContext)
  if (!v) throw new Error('useAuth fora do AuthProvider')
  return v
}
