import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { today } from '../lib/dates'
import { SupabaseRemote } from './remote'
import { LifeStore, type View } from './store'
import type { Change } from './types'

interface Toast { id: number; text: string; undo?: () => void }
interface Life extends View {
  /** Dia de hoje; vira sozinho à meia-noite. */
  today: string
  /** Minutos desde 00:00, atualizado a cada meio minuto. */
  now: number
  /** Muda os dados e mostra um aviso com Desfazer. */
  act(text: string | null, ...changes: Change[]): void
  toast: Toast | null
  say(text: string): void
  dismiss(): void
  sync(): Promise<void>
  /** Apaga os dados desta conta no aparelho (ao sair). */
  wipe(): void
}
const LifeContext = createContext<Life | null>(null)
export function useLife(): Life {
  const v = use(LifeContext)
  if (!v) throw new Error('useLife fora do LifeProvider')
  return v
}

const clock = () => { const d = new Date(); return { today: today(d), now: d.getHours() * 60 + d.getMinutes() } }

export function LifeProvider({ children, store: injected }: { children: ReactNode; store?: LifeStore }) {
  const { user, client, mode } = useAuth()
  const uid = user!.id
  const store = useMemo(
    () => injected ?? new LifeStore(uid, mode === 'supabase' && client ? new SupabaseRemote(client) : null),
    [injected, uid, mode, client],
  )
  const view = useSyncExternalStore(store.subscribe, store.getView)
  const [time, setTime] = useState(clock)
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const show = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current)
    setToast({ id: Date.now(), text, undo })
    timer.current = setTimeout(() => setToast(null), 5000)
  }, [])

  useEffect(() => {
    store.whenRejected((m) => show(m))
    void store.sync()
    const tick = setInterval(() => setTime((t) => { const n = clock(); return n.now === t.now && n.today === t.today ? t : n }), 15_000)
    const poll = setInterval(() => { if (document.visibilityState === 'visible') void store.sync() }, 60_000)
    const wake = () => { if (document.visibilityState === 'visible') { setTime(clock()); void store.sync() } }
    const other = (e: StorageEvent) => { if (store.touches(e.key)) store.reload() }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('storage', other)
    return () => {
      clearInterval(tick); clearInterval(poll)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('storage', other)
    }
  }, [store, show])
  useEffect(() => () => clearTimeout(timer.current), [])

  const value = useMemo<Life>(() => ({
    ...view, ...time, toast,
    act: (text, ...changes) => { const undo = store.change(...changes); if (text) show(text, () => { undo(); setToast(null) }) },
    say: (text) => show(text),
    dismiss: () => setToast(null),
    sync: store.sync,
    wipe: () => store.wipe(),
  }), [view, time, toast, store, show])
  return <LifeContext value={value}>{children}</LifeContext>
}
