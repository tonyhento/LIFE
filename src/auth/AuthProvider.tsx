import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { hasUploads, supabaseEnv } from '../lib/env'
import { supabase } from '../lib/supabase'
import { AuthContext, type Auth, type Result, type User } from './context'
import { authError } from './errors'

/** Quem entrou por último neste aparelho: permite abrir sem internet, quando o token não renova. */
const LAST_USER = 'life:conta'
const DEMO = 'life:demo'
/** Demonstração aberta nesta aba: recarregar a página abre outra, do começo. */
const SHOWCASE = 'life:demonstracao'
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
function showcase(on?: boolean): boolean {
  try {
    if (on === undefined) return sessionStorage.getItem(SHOWCASE) === '1'
    if (on) sessionStorage.setItem(SHOWCASE, '1'); else sessionStorage.removeItem(SHOWCASE)
  } catch { /* navegação privada */ }
  return !!on
}
function lastUser(): User | null {
  try { return JSON.parse(read(LAST_USER) ?? 'null') as User | null } catch { return null }
}

/** O banco não apaga os arquivos enviados pelo Raiz; eles saem antes, com a permissão da própria pessoa. */
async function removeUploads(c: SupabaseClient, uid: string): Promise<{ error: { message: string } } | null> {
  if (!hasUploads()) return null
  for (const bucket of ['arquivos', 'avatares', 'vitrines']) {
    for (;;) {
      const { data, error } = await c.storage.from(bucket).list(uid, { limit: 100 })
      if (error) return { error }
      if (!data.length) break
      const r = await c.storage.from(bucket).remove(data.map((f) => `${uid}/${f.name}`))
      if (r.error) return { error: r.error }
      // nada saiu: parar é melhor que repetir para sempre
      if (!r.data.length) return { error: { message: 'uploads' } }
    }
  }
  return null
}

export function AuthProvider({ children, client = supabase }: { children: ReactNode; client?: SupabaseClient | null }) {
  const mode: Auth['mode'] = client ? 'supabase' : import.meta.env.DEV && supabaseEnv.status === 'missing' ? 'demo' : 'sem-config'
  const [user, setUser] = useState<User | null>(() => (mode === 'supabase' ? lastUser() : mode === 'demo' && read(DEMO) ? DEMO_USER : null))
  // com conta lembrada, abre na hora e confere a sessão em seguida
  const [ready, setReady] = useState(() => mode !== 'supabase' || !!lastUser())

  const [demo, setDemo] = useState<{ client: SupabaseClient; user: User; close(): void } | null>(null)
  const [opening, setOpening] = useState(() => showcase() && !lastUser())
  const launch = useCallback(async (): Promise<Result> => {
    try {
      // só quem abre a demonstração baixa o banco dela
      const d = await (await import('../demo/start')).startDemo()
      showcase(true)
      setDemo({ ...d, user: { id: d.uid, email: null, name: 'Ana' } })
      return { ok: true }
    } catch {
      showcase(false)
      return { ok: false, error: 'Não foi possível abrir a demonstração. Confira a internet e tente de novo.' }
    } finally { setOpening(false) }
  }, [])
  // a página foi recarregada no meio da demonstração
  const [resume] = useState(opening)
  useEffect(() => {
    if (!resume) return
    const t = setTimeout(() => void launch())
    return () => clearTimeout(t)
  }, [resume, launch])
  const openDemo = useCallback(() => { setOpening(true); return launch() }, [launch])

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
      mode: demo ? 'supabase' : mode,
      status: demo ? 'dentro' : opening || !ready ? 'carregando' : user ? 'dentro' : 'fora',
      user: demo?.user ?? user,
      showcase: !!demo,
      openDemo,
      configError: supabaseEnv.status === 'invalid' ? supabaseEnv.reason : null,
      client: demo?.client ?? client,
      signIn: (email, password) => call((c) => c.auth.signInWithPassword({ email: email.trim(), password })),
      signUp: (email, password) => call(async (c) => {
        const r = await c.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${location.origin}/entrar?confirmado=1` } })
        return r.error && /already registered/i.test(r.error.message) ? { error: null } : r
      }),
      deleteAccount: async (password) => {
        const email = user?.email
        if (!client || !user || !email) return { ok: false, error: 'Entre na conta para excluir.' }
        const check = await call((c) => c.auth.signInWithPassword({ email, password }))
        if (!check.ok) return check.error.startsWith('E-mail ou senha') ? { ok: false, error: 'A senha não confere.' } : check
        const gone = await call(async (c) => await removeUploads(c, user.id) ?? await c.rpc('life_delete_account'))
        if (!gone.ok) return gone
        // a conta já não existe: sair limpa a sessão guardada neste aparelho
        await client.auth.signOut({ scope: 'local' }).catch(() => {})
        write(LAST_USER, null); setUser(null)
        return { ok: true }
      },
      // a resposta é a mesma exista ou não a conta
      requestReset: (email) => call(async (c) => {
        const r = await c.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/nova-senha` })
        return r.error && /user not found/i.test(r.error.message) ? { error: null } : r
      }),
      updatePassword: (password) => call((c) => c.auth.updateUser({ password })),
      enterDemo: () => { if (mode === 'demo') { write(DEMO, '1'); setUser(DEMO_USER) } },
      signOut: async () => {
        if (demo) { showcase(false); setDemo(null); demo.close(); return { ok: true } }
        if (mode === 'demo') { write(DEMO, null); setUser(null); return { ok: true } }
        // `local`: sai só deste aparelho; Raiz e celular continuam conectados
        const r = await call((c) => c.auth.signOut({ scope: 'local' }))
        if (r.ok) { write(LAST_USER, null); setUser(null) }
        return r
      },
    }
  }, [client, mode, ready, user, demo, opening, openDemo])

  return <AuthContext value={value}>{children}</AuthContext>
}
