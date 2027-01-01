import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { bookPlan } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { useMoney, useMoneyData } from '../data/MoneyProvider'
import { PARTS, type Part } from '../data/types'
import { useGoals } from '../data/useGoals'
import { formatMinutes } from '../lib/dates'
import { isInstalled } from '../lib/pwa'
import { applyTheme, savedTheme } from '../lib/theme'
import { formatCents } from '../raiz/financeiro/domain/money'
import { BackupRow } from '../ui/BackupRow'
import { DeleteAccountDialog } from '../ui/DeleteAccountDialog'
import { InstallDialog } from '../ui/InstallDialog'
import { Icon, Switch } from '../ui/kit'
import { NameDialog } from '../ui/NameDialog'
import { PasswordDialog } from '../ui/PasswordDialog'
import { SettingsDialog } from '../ui/SettingsDialog'
import { Header } from './Header'

const Row = ({ label, children }: { label: string; children: ReactNode }) => <li className="setrow"><span>{label}</span><b>{children}</b></li>
/** Valor que nasce em outra tela: tocar leva até ela. */
const From = ({ label, to, children }: { label: string; to: string; children: ReactNode }) => <li><Link className="setrow" to={to}><span>{label}</span><b>{children}</b></Link></li>

export function Perfil() {
  const { user, mode, signOut } = useAuth()
  const { state, today, act, pending, wipe } = useLife()
  const { settings } = state
  const [theme, setTheme] = useState(savedTheme)
  const [ask, setAsk] = useState(false)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<'dados' | 'nome' | 'senha' | 'instalar' | 'excluir' | null>(null)
  const [changed, setChanged] = useState(false)
  const online = !!useMoney()
  const saving = useMoneyData(`guardar|${today}`, async ({ service }) => (await service.piggies(today)).filter((p) => !p.archived).reduce((n, p) => n + p.monthlyPlanCents, 0))
  const goals = useGoals()
  const years = [...new Set(goals.map((v) => v.goal.dueOn.slice(0, 4)))].sort()
  const plan = bookPlan(state, today)
  const training = new Set(state.workouts.filter((w) => !w.archived).flatMap((w) => w.days)).size
  const accountName = user?.name ?? ''

  function toggle(part: Part, on: boolean) {
    const hidden = on ? settings.hidden.filter((p) => p !== part) : [...settings.hidden, part]
    act(on ? 'De volta ao painel' : 'Escondido. Nada foi apagado', { t: 'settings', settings: { ...settings, hidden } })
  }
  async function leave() {
    if (pending > 0 && !ask) return setAsk(true)
    const r = await signOut()
    if (r.ok) { if (mode === 'supabase') wipe() } else setError(r.error)
  }
  return (
    <>
      <Header title="Ajustes" sub="Deixe o LIFE do seu jeito" />
      <div className="half even settings">
        <section className="card">
          <h2 className="dothead">Partes do painel</h2>
          <ul>{PARTS.map((p) => <li key={p.id}><Switch label={p.label} on={!settings.hidden.includes(p.id)} onChange={(on) => toggle(p.id, on)} /></li>)}</ul>
          <p className="muted rownote">Desligar só esconde. Nada é apagado.</p>
        </section>
        <section className="card">
          <h2 className="dothead">Você e as suas metas diárias</h2>
          <ul>
            <li><button type="button" className="setrow" aria-label={`Trocar o nome: ${settings.name ?? accountName}`} onClick={() => setOpen('nome')}><span>Nome</span><b>{settings.name ?? accountName}</b></button></li>
            <From label="Ano das metas" to="/metas">{years.length ? years.join(' e ') : 'Sem metas'}</From>
            <Row label="Água por dia">{settings.water.toLocaleString('pt-BR')} ml</Row>
            <Row label="Sono por noite">{formatMinutes(settings.sleepGoal)}</Row>
            <From label="Treinos por semana" to="/saude">{training || 'Nenhum'}</From>
            {plan.goal ? <From label={`Livros ${plan.when}`} to="/metas">{plan.target}</From> : <Row label="Livros no ano">{plan.target}</Row>}
            {online && <From label="Guardar por mês" to="/financeiro/reservas">{saving.data === undefined ? (saving.error ? 'Sem conexão' : '…') : formatCents(saving.data)}</From>}
          </ul>
          <button type="button" className="btn pri" onClick={() => setOpen('dados')}>Editar</button>
        </section>
        <section className="card">
          <h2 className="dothead">Aparência</h2>
          <ul>
            <li><Switch label="Modo escuro" on={theme === 'escuro'} onChange={(on) => { const t = on ? 'escuro' : 'claro'; applyTheme(t); setTheme(t) }} /></li>
            {isInstalled() ? <Row label="Aplicativo">Instalado</Row>
              : <li><button type="button" className="setrow" onClick={() => setOpen('instalar')}><span>Instalar o LIFE</span><Icon name="baixar" size={17} stroke={2.2} /></button></li>}
          </ul>
        </section>
        <section className="card">
          <h2 className="dothead">Conta e dados</h2>
          <ul>
            <li className="setrow"><span>{user?.email ?? 'Demonstração: os dados ficam só neste navegador'}</span></li>
            <BackupRow />
            {mode === 'supabase' && user?.email && <li><button type="button" className="setrow" onClick={() => { setChanged(false); setOpen('senha') }}><span>Trocar a senha</span><Icon name="depois" size={15} stroke={2.4} /></button>
              {changed && <p className="muted rownote" role="status">Senha trocada.</p>}</li>}
            <li>
              {ask && <p className="error rownote" role="alert" style={{ paddingTop: 12 }}>{pending === 1 ? 'Há 1 mudança que ainda não chegou' : `Há ${pending} mudanças que ainda não chegaram`} ao banco. Se sair agora, ela se perde. Conecte à internet antes, ou confirme.</p>}
              {error && <p className="error rownote" role="alert" style={{ paddingTop: 12 }}>{error}</p>}
              <button type="button" className="setrow out" onClick={() => void leave()}><span>{ask ? 'Sair e perder' : 'Sair'}</span></button>
              {mode === 'supabase' && <p className="muted rownote">Sair apaga os dados deste aparelho. Eles continuam no banco.</p>}
            </li>
            {mode === 'supabase' && user?.email && <li><button type="button" className="setrow out" onClick={() => setOpen('excluir')}><span>Excluir minha conta</span></button></li>}
          </ul>
        </section>
      </div>
      {open === 'instalar' && <InstallDialog onClose={() => setOpen(null)} />}
      {open === 'nome' && <NameDialog onClose={() => setOpen(null)} />}
      {open === 'dados' && <SettingsDialog accountName={accountName} onClose={() => setOpen(null)} />}
      {open === 'excluir' && user?.email && <DeleteAccountDialog email={user.email} onDone={wipe} onClose={() => setOpen(null)} />}
      {open === 'senha' && user?.email && <PasswordDialog email={user.email} onDone={() => { setOpen(null); setChanged(true) }} onClose={() => setOpen(null)} />}
    </>
  )
}
