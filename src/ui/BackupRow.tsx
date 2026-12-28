import { useState } from 'react'
import { useAuth } from '../auth/context'
import { download, exportAccount } from '../data/backup'
import { useLife } from '../data/LifeProvider'
import { Icon } from './kit'

export function BackupRow() {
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
        text: `Cópia baixada: ${copy.linhas.toLocaleString('pt-BR')} registros. O arquivo não tem senha: guarde num lugar seguro.${copy.ausentes.length ? ` Este banco não tem: ${copy.ausentes.join(', ')}.` : ''}`,
      })
    } catch {
      setMessage({ ok: false, text: 'Não foi possível gerar a cópia. Confira a internet e tente de novo. Nada foi baixado.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <li>
      <button type="button" className="setrow" disabled={busy} onClick={() => void run()}><span>{busy ? 'Gerando a cópia…' : 'Baixar uma cópia dos meus dados'}</span><Icon name="baixar" size={17} stroke={2.2} /></button>
      <p className="muted rownote">{client ? 'Tudo o que é seu, inclusive o que ficou do Raiz. Só não leva os documentos enviados.' : 'Baixa os dados desta demonstração.'}</p>
      {pending > 0 && client && <p className="muted rownote">{pending === 1 ? 'Há 1 mudança' : `Há ${pending} mudanças`} que ainda não chegou ao banco e não entra na cópia.</p>}
      {message && <p className={`${message.ok ? 'muted' : 'error'} rownote`} role={message.ok ? 'status' : 'alert'}>{message.text}</p>}
    </li>
  )
}
