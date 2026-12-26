import type { ReactNode } from 'react'
import { useLife } from '../data/LifeProvider'
import type { SyncStatus } from '../data/store'
import { isTestDatabase } from '../lib/env'

const TEXT: Record<SyncStatus, string> = {
  local: 'Só neste navegador', sincronizando: 'Sincronizando', ok: 'Sincronizado', offline: 'Sem conexão', esquema: 'Falta atualizar o banco', erro: 'Erro ao sincronizar',
}
/** Situação da sincronização; tocar sincroniza agora. `busy` troca o texto enquanto algo ainda não foi salvo. */
export function SyncButton({ busy }: { busy?: string }) {
  const { status, pending, sync } = useLife()
  const wait = pending > 0 && status !== 'sincronizando' ? `. ${pending} para enviar` : ''
  return <button type="button" className="sync" data-s={status} onClick={() => void sync()} disabled={status === 'local'} title="Sincronizar agora"><i />{busy ?? TEXT[status]}{!busy && wait}{isTestDatabase && <strong style={{ color: 'var(--sol)' }}>Banco de testes</strong>}</button>
}
export function SchemaNotice() {
  const { status } = useLife()
  return status === 'esquema' && (
    <div className="notice" role="alert"><p>O banco ainda não tem todas as tabelas do LIFE. Aplique as migrações pendentes pela pasta do Raiz (passo a passo em docs/BANCOS.md). O que você anotar fica guardado aqui e sobe depois.</p></div>
  )
}
export function Header({ title, sub }: { title: string; sub?: ReactNode }) {
  return (
    <>
      <header className="head">
        <div><h1>{title}</h1>{sub && <div className="muted" style={{ marginTop: 6 }}>{sub}</div>}</div>
        <SyncButton />
      </header>
      <SchemaNotice />
    </>
  )
}
