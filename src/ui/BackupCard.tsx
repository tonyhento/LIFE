import { useState } from 'react'
import { useAuth } from '../auth/context'
import { download, exportAccount } from '../data/backup'
import { useLife } from '../data/LifeProvider'

export function BackupCard() {
  const { client, user } = useAuth()
  const { sync, pending, state, today } = useLife()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function run() {
    setBusy(true)
    setMessage(null)
    try {
      if (!client) {
        download(`life-demonstracao-${today}.json`, JSON.stringify(state, null, 1))
        setMessage({ ok: true, text: 'Cópia da demonstração baixada.' })
        return
      }
      await sync()
      const copy = await exportAccount(client, user?.email ?? '')
      download(`life-copia-${today}.json`, JSON.stringify(copy, null, 1))
      setMessage({
        ok: true,
        text: `Cópia baixada: ${copy.linhas.toLocaleString('pt-BR')} registros.${copy.ausentes.length ? ` Este banco não tem: ${copy.ausentes.join(', ')}.` : ''}`,
      })
    } catch {
      setMessage({ ok: false, text: 'Não foi possível gerar a cópia. Confira a internet e tente de novo. Nada foi baixado.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card">
      <h2>Cópia de segurança</h2>
      <p className="muted" style={{ margin: '6px 0 12px' }}>{client
        ? 'Baixa num arquivo tudo o que é seu no LIFE e no Raiz, inclusive o Financeiro. Os documentos enviados em Arquivos, no Raiz, não vão junto. O arquivo não tem senha: guarde num lugar seguro.'
        : 'Baixa os dados desta demonstração.'}</p>
      {pending > 0 && client && <p className="muted" style={{ marginBottom: 12 }}>{pending === 1 ? 'Há 1 mudança' : `Há ${pending} mudanças`} que ainda não chegou ao banco e não entra na cópia.</p>}
      <button type="button" className="btn" disabled={busy} onClick={() => void run()}>{busy ? 'Gerando…' : 'Baixar cópia'}</button>
      {message && <p className={message.ok ? 'muted' : 'error'} role={message.ok ? 'status' : 'alert'} style={{ marginTop: 12 }}>{message.text}</p>}
    </section>
  )
}
