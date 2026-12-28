import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { passwordProblem } from '../auth/errors'
import { Dialog } from './kit'

/** Troca a senha da conta. Confere a atual antes: quem pegar o aparelho aberto não consegue trocar. */
export function PasswordDialog({ email, onDone, onClose }: { email: string; onDone(): void; onClose(): void }) {
  const { signIn, updatePassword } = useAuth()
  const [now, setNow] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!now) return setError('Digite a senha atual.')
    const problem = passwordProblem(next)
    if (problem) return setError(problem)
    if (next !== again) return setError('As duas senhas novas estão diferentes.')
    setBusy(true); setError('')
    const ok = await signIn(email, now)
    const r = ok.ok ? await updatePassword(next) : ok
    setBusy(false)
    if (r.ok) onDone()
    else setError(!ok.ok && r.error.startsWith('E-mail ou senha') ? 'A senha atual não confere.' : r.error)
  }
  return (
    <Dialog label="Trocar a senha" onClose={onClose}>
      <form className="sheet" onSubmit={(e) => void save(e)}>
        <div className="cardhead"><h2>Trocar a senha</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <p className="muted">A conta é a mesma do Raiz, então a senha nova vale nos dois.</p>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <label className="field">Senha atual<input className="input" type="password" autoComplete="current-password" value={now} onChange={(e) => setNow(e.target.value)} /></label>
        <label className="field">Senha nova<input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
        <label className="field">Repita a senha nova<input className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
        <p className="muted">8 caracteres ou mais, com minúscula, maiúscula e número. Esqueceu a atual? Saia e use “Esqueci minha senha”.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Trocando…' : 'Trocar a senha'}</button>
      </form>
    </Dialog>
  )
}
