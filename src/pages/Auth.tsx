import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useAuth, type Result } from '../auth/context'
import { passwordProblem } from '../auth/errors'
import { signupOpen } from '../lib/env'
import { isInstalled } from '../lib/pwa'
import { safeRedirect } from '../lib/redirect'
import { Logo } from '../ui/kit'

const Page = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="auth"><main><Logo /><h1>{title}</h1>{children}</main></div>
)
function useSubmit() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (problem: string | null, action: () => Promise<Result>, done: () => void) => {
    setError(problem ?? '')
    if (problem) return
    setBusy(true)
    const r = await action()
    setBusy(false)
    if (r.ok) done(); else setError(r.error)
  }
  return { busy, run, alert: error ? <p className="error" role="alert">{error}</p> : null }
}

export function Entrar() {
  const auth = useAuth()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { busy, run, alert } = useSubmit()
  if (auth.status === 'dentro') return <Navigate to={safeRedirect(params.get('voltar'))} replace />
  // o Supabase devolve a falha do link no endereço; se deu certo neste navegador, a pessoa já entrou
  const expired = params.has('confirmado') && (params.has('error') || window.location.hash.includes('error='))
  return (
    <Page title="Entrar">
      {params.has('confirmado') && (expired
        ? <p className="error" role="alert">O link de confirmação expirou ou já foi usado. Tente entrar; se não der, crie a conta de novo para receber outro.</p>
        : <p className="muted" role="status">E-mail confirmado. Entre com a sua senha.</p>)}
      {auth.configError && <p className="error" role="alert">{auth.configError}</p>}
      {auth.mode !== 'supabase' && !auth.configError && (
        <div className="notice"><p>Supabase não configurado. Preencha o <code>.env.development.local</code> (veja o README).</p>
          {auth.mode === 'demo' && <button type="button" className="btn pri" onClick={auth.enterDemo}>Abrir demonstração local</button>}</div>
      )}
      <form noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void run(!email.trim() || !password ? 'Informe e-mail e senha.' : null, () => auth.signIn(email, password), () => {}) }}>
        <fieldset disabled={busy || auth.mode !== 'supabase'}>
          <label className="field">E-mail<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field">Senha<input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {alert}
          <button className="btn pri">{busy ? 'Entrando…' : 'Entrar'}</button>
        </fieldset>
      </form>
      <p className="muted"><Link to="/recuperar-senha">Esqueci minha senha</Link></p>
      <div className="showcase"><p>Só quer conhecer? Abra o LIFE com dados inventados, sem criar conta.</p><button type="button" className="btn" disabled={busy} onClick={() => void run(null, auth.openDemo, () => {})}>Ver demonstração</button></div>
      {signupOpen() && <p className="muted">Ainda não tem conta? <Link to="/criar-conta">Criar conta</Link></p>}
    </Page>
  )
}

export function CriarConta() {
  const auth = useAuth()
  const [email, setEmail] = useState('')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [sent, setSent] = useState(false)
  const { busy, run, alert } = useSubmit()
  if (auth.status === 'dentro') return <Navigate to="/" replace />
  if (!signupOpen()) return <Navigate to="/entrar" replace />
  const problem = () => (!/^\S+@\S+\.\S+$/.test(email.trim()) ? 'Informe um e-mail válido.' : passwordProblem(a) ?? (a === b ? null : 'As senhas não conferem.'))
  return (
    <Page title="Criar conta">
      {sent
        ? <p role="status">Enviamos um link de confirmação para <b>{email.trim()}</b>. Abra o e-mail para ativar a conta e confira também o spam. Se você já tinha uma conta com esse e-mail, é só entrar.</p>
        : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void run(problem(), () => auth.signUp(email, a), () => setSent(true)) }}>
            <fieldset disabled={busy || auth.mode !== 'supabase'}>
              <label className="field">E-mail<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="field">Senha<input className="input" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
              <label className="field">Repita a senha<input className="input" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
              <p className="muted">8 caracteres ou mais, com minúscula, maiúscula e número.</p>
              {alert}
              <button className="btn pri">{busy ? 'Criando…' : 'Criar conta'}</button>
            </fieldset>
          </form>
        )}
      <p className="muted">Já tem conta? <Link to="/entrar">Entrar</Link></p>
    </Page>
  )
}

export function RecuperarSenha() {
  const { requestReset } = useAuth()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const { busy, run, alert } = useSubmit()
  return (
    <Page title="Recuperar senha">
      {isInstalled() && <p className="muted">No aplicativo instalado, o link do e-mail abre no navegador. Para funcionar, faça este pedido por lá, no mesmo endereço, e depois volte ao aplicativo.</p>}
      {sent
        ? <p role="status">Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Abra o link neste mesmo navegador.</p>
        : (
          <form noValidate onSubmit={(e) => { e.preventDefault(); void run(/^\S+@\S+\.\S+$/.test(email.trim()) ? null : 'Informe um e-mail válido.', () => requestReset(email), () => setSent(true)) }}>
            <fieldset disabled={busy}><label className="field">E-mail<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>{alert}<button className="btn pri">Enviar link</button></fieldset>
          </form>
        )}
      <p className="muted"><Link to="/entrar">Voltar</Link></p>
    </Page>
  )
}

export function NovaSenha() {
  const { status, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const { busy, run, alert } = useSubmit()
  return (
    <Page title="Criar nova senha">
      {status === 'carregando' && <p className="muted" role="status">Validando o link…</p>}
      {status === 'fora' && <><p className="error" role="alert">Link inválido ou expirado. Peça um novo e abra neste mesmo navegador.</p><p className="muted"><Link to="/recuperar-senha">Pedir novo link</Link></p></>}
      {status === 'dentro' && (
        <form noValidate onSubmit={(e) => { e.preventDefault(); void run(passwordProblem(a) ?? (a === b ? null : 'As senhas não conferem.'), () => updatePassword(a), () => navigate('/', { replace: true })) }}>
          <fieldset disabled={busy}>
            <label className="field">Nova senha<input className="input" type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></label>
            <label className="field">Repita a senha<input className="input" type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></label>
            {alert}<button className="btn pri">Salvar</button>
          </fieldset>
        </form>
      )}
    </Page>
  )
}
