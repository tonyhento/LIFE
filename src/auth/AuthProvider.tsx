import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabaseEnv } from '../lib/env'
import { supabase } from '../lib/supabase'
import { AuthContext, type Auth, type Result, type User } from './context'
import { authError } from './errors'

/** Quem entrou por último neste aparelho: permite abrir sem internet, quando o token não renova. */
const LAST_USER = 'life:conta'
const DEMO = 'life:demo'
const DEMO_USER: User = { id: 'demo', email: null, name: 'Visitante' }

function toUser(session: Session | null): User | null {
  if (!session) return null
  const u = session.user
  const name = typeof u.user_metadata?.display_name === 'string' ? u.user_metadata.display_name : ''
  return { id: u.id, email: u.email ?? null, name: name || u.email?.split('@')[0] || 'Conta' }
}
function read(key: string): string | null {
  try { return localStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string | null) {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* navegação privada */ }
}
function lastUser(): User | null {
  try { return JSON.parse(read(LAST_USER) ?? 'null') as User | null } catch { return null }
}

export function AuthProvider({ children, client = supabase }: { children: ReactNode; client?: SupabaseClient | null }) {
  const mode: Auth['mode'] = client ? 'supabase' : import.meta.env.DEV && supabaseEnv.status === 'missing' ? 'demo' : 'sem-config'
  const [user, setUser] = useState<User | null>(() => (mode === 'supabase' ? lastUser() : mode === 'demo' && read(DEMO) ? DEMO_USER : null))
  // com conta lembrada, abre na hora e confere a sessão em seguida
  const [ready, setReady] = useState(() => mode !== 'supabase' || !!lastUser())

  useEffect(() => {
    if (!client) return
    let active = true
    const enter = (session: Session | null) => {
      const next = toUser(session)
      if (next) write(LAST_USER, JSON.stringify(next))
      setUser((old) => (old && next && old.id === next.id && old.name === next.name ? old : next))
      setReady(true)
    }
    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (data.session) enter(data.session)
      // erro de rede não derruba a sessão: segue com os dados do aparelho
      else if (error && (error.name === 'AuthRetryableFetchError' || !navigator.onLine) && lastUser()) setReady(true)
      else { write(LAST_USER, null); enter(null) }
    })
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return
      if (event === 'SIGNED_OUT') { write(LAST_USER, null); enter(null) } else if (session) enter(session)
    })
    return () => { active = false; data.subscription.unsubscribe() }
  }, [client])

  const value = useMemo<Auth>(() => {
    const call = async (fn: (c: SupabaseClient) => Promise<{ error: { message: string } | null }>): Promise<Result> => {
      if (!client) return { ok: false, error: 'O Supabase ainda não está configurado. Veja o README.' }
      const { error } = await fn(client)
      return error ? { ok: false, error: authError(error.message) } : { ok: true }
    }
    return {
      mode,
      status: !ready ? 'carregando' : user ? 'dentro' : 'fora',
      user,
      configError: supabaseEnv.status === 'invalid' ? supabaseEnv.reason : null,
      client,
      signIn: (email, password) => call((c) => c.auth.signInWithPassword({ email: email.trim(), password })),
      // a resposta é a mesma exista ou não a conta
      requestReset: (email) => call(async (c) => {
        const r = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/nova-senha` })
        return r.error && /user not found/i.test(r.error.message) ? { error: null } : r
      }),
      updatePassword: (password) => call((c) => c.auth.updateUser({ password })),
      enterDemo: () => { if (mode === 'demo') { write(DEMO, '1'); setUser(DEMO_USER) } },
      signOut: async () => {
        if (mode === 'demo') { write(DEMO, null); setUser(null); return { ok: true } }
        // `local`: sai só deste aparelho; Raiz e celular continuam conectados
        const r = await call((c) => c.auth.signOut({ scope: 'local' }))
        if (r.ok) { write(LAST_USER, null); setUser(null) }
        return r
      },
    }
  }, [client, mode, ready, user])

  return <AuthContext value={value}>{children}</AuthContext>
}
