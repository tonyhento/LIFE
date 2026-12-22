import type { ReactNode } from 'react'
import { useLife } from '../data/LifeProvider'
import type { SyncStatus } from '../data/store'
import { isTestDatabase } from '../lib/env'
import { Capture } from '../ui/Capture'

const TEXT: Record<SyncStatus, string> = {
  local: 'Só neste navegador', sincronizando: 'Sincronizando', ok: 'Sincronizado', offline: 'Sem conexão', esquema: 'Falta atualizar o banco', erro: 'Erro ao sincronizar',
}
/** `capture={false}`: página sem o campo Anotar (no celular ele continua no botão +). */
export function Header({ title, sub, capture = true }: { title: string; sub?: ReactNode; capture?: boolean }) {
  const { status, pending, sync } = useLife()
  const wait = pending > 0 && status !== 'sincronizando' ? `. ${pending} para enviar` : ''
  return (
    <>
      <header className="head">
        <div><h1>{title}</h1>{sub && <p className="muted" style={{ marginTop: 6 }}>{sub}</p>}</div>
        <button type="button" className="sync" data-s={status} onClick={() => void sync()} disabled={status === 'local'} title="Sincronizar agora"><i />{TEXT[status]}{wait}{isTestDatabase && <strong style={{ color: 'var(--sol)' }}>Banco de testes</strong>}</button>
      </header>
      {status === 'esquema' && (
        <div className="notice" role="alert"><p>O banco ainda não tem todas as tabelas do LIFE. Aplique as migrações pendentes pela pasta do Raiz (passo a passo em docs/BANCOS.md). O que você anotar fica guardado aqui e sobe depois.</p></div>
      )}
      {capture && <Capture />}
    </>
  )
}
