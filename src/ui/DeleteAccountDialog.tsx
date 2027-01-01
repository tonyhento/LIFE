import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { Dialog } from './kit'

/** Exclusão definitiva: pede a senha e a palavra EXCLUIR, para não acontecer por toque errado. */
export function DeleteAccountDialog({ email, onDone, onClose }: { email: string; onDone(): void; onClose(): void }) {
  const { deleteAccount } = useAuth()
  const [password, setPassword] = useState('')
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function go(e: FormEvent) {
    e.preventDefault()
    if (word.trim().toUpperCase() !== 'EXCLUIR') return setError('Digite EXCLUIR para confirmar.')
    if (!password) return setError('Digite a sua senha.')
    setBusy(true); setError('')
    const r = await deleteAccount(password)
    if (r.ok) return onDone()
    setBusy(false); setError(r.error)
  }
  return (
    <Dialog label="Excluir minha conta" onClose={onClose}>
      <form className="sheet" noValidate onSubmit={(e) => void go(e)}>
        <div className="cardhead"><h2>Excluir minha conta</h2><button type="button" className="btn quiet" disabled={busy} onClick={onClose}>Cancelar</button></div>
        <p>Apaga a conta <b>{email}</b> e tudo o que é dela: tarefas, hábitos, metas, finanças, saúde, leituras, notas e o que ficou do Raiz. Não dá para desfazer.</p>
        <p className="muted">Quer guardar algo? Cancele e use “Baixar uma cópia dos meus dados” antes.</p>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <label className="field">Digite EXCLUIR<input className="input" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} /></label>
        <label className="field">Sua senha<input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Excluindo…' : 'Excluir para sempre'}</button>
      </form>
    </Dialog>
  )
}
