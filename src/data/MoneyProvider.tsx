import type { SupabaseClient } from '@supabase/supabase-js'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { today } from '../lib/dates'
import { postDue } from './monthly'
import { FinanceError, FinanceService, UNKNOWN_FAILURE } from '../raiz/financeiro/service'

/** Acesso ao Financeiro do Raiz. `null` na demonstração, que não tem conta. */
interface Money { service: FinanceService; db: SupabaseClient }
const MoneyContext = createContext<Money | null>(null)
export const useMoney = () => use(MoneyContext)

export function MoneyProvider({ children }: { children: ReactNode }) {
  const { client, mode } = useAuth()
  const value = useMemo(() => (mode === 'supabase' && client ? { service: new FinanceService(client), db: client } : null), [client, mode])
  // compras mensais: lança o que venceu ao abrir e ao voltar para o app; sem conexão, tenta na próxima
  useEffect(() => {
    if (!value) return
    const post = () => { if (document.visibilityState === 'visible') postDue(value.service, value.db, today()).catch(() => undefined) }
    post()
    document.addEventListener('visibilitychange', post)
    window.addEventListener('online', post)
    return () => { document.removeEventListener('visibilitychange', post); window.removeEventListener('online', post) }
  }, [value])
  return <MoneyContext value={value}>{children}</MoneyContext>
}

export const moneyError = (e: unknown) =>
  !navigator.onLine || !(e instanceof FinanceError) || e.message === UNKNOWN_FAILURE
    ? 'Não foi possível falar com o banco. O Financeiro precisa de internet: confira a conexão e tente de novo.'
    : e.message

/**
 * Busca dados do Financeiro e atualiza quando algo é gravado aqui ou quando a
 * pessoa volta para o app (pode ter lançado no Raiz). O Dinheiro não guarda
 * cópia no aparelho.
 */
export function useMoneyData<T>(key: string, load: ((m: Money) => Promise<T>) | null) {
  const money = useMoney()
  const [got, setGot] = useState<{ key: string; data?: T; error?: string } | null>(null)
  const latest = useRef(load)
  useEffect(() => { latest.current = load })
  const turn = useRef(0)
  const on = !!money && !!load
  const reload = useCallback(() => {
    if (!money || !latest.current) return
    const mine = ++turn.current
    latest.current(money).then(
      (data) => { if (mine === turn.current) setGot({ key, data }) },
      // com dados do mesmo assunto na tela, eles ficam, com o aviso junto
      (e: unknown) => { if (mine === turn.current) setGot((old) => ({ key, data: old?.key === key ? old.data : undefined, error: moneyError(e) })) },
    )
  }, [money, key])
  const cancel = useCallback(() => { turn.current++ }, [])
  useEffect(() => {
    if (!money || !on) return
    reload()
    const back = () => { if (document.visibilityState === 'visible') reload() }
    const off = money.service.subscribe(reload)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', back)
    return () => { cancel(); off(); document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back) }
  }, [money, on, reload, cancel])
  const now = got?.key === key ? got : null
  return { data: now?.data, error: now?.error ?? null, reload }
}
