import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { waterTo } from '../data/actions'
import { bookPlan } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { findArea, type Settings } from '../data/types'
import { formatMinutes } from '../lib/dates'
import { install, isInstalled, usePwa } from '../lib/pwa'
import { applyTheme, savedTheme } from '../lib/theme'
import { BackupCard } from '../ui/BackupCard'
import { Pills } from '../ui/kit'
import { Header } from './Header'

export function Perfil() {
  const { user, mode, signOut } = useAuth()
  const { state, today, act, pending, wipe } = useLife()
  const { canInstall } = usePwa()
  const [theme, setTheme] = useState(savedTheme)
  const [ask, setAsk] = useState(false)
  const [error, setError] = useState('')
  const set = (p: Partial<Settings>) => act('Salvo', { t: 'settings', settings: { ...state.settings, ...p } })

  async function leave() {
    if (pending > 0 && !ask) return setAsk(true)
    const r = await signOut()
    if (r.ok) { if (mode === 'supabase') wipe() } else setError(r.error)
  }
  const [meals, setMeals] = useState(state.settings.meals.join('\n'))
  const plan = bookPlan(state, today)
  const [books, setBooks] = useState(String(state.settings.books))
  function saveMeals() {
    const list = [...new Set(meals.split('\n').map((m) => m.trim().slice(0, 40)).filter(Boolean))].slice(0, 10)
    setMeals(list.join('\n'))
    if (list.join() !== state.settings.meals.join()) set({ meals: list })
  }
  const [areas, setAreas] = useState(state.settings.areas.join('\n'))
  function saveAreas() {
    const list: string[] = []
    for (const line of areas.split('\n')) { const n = line.trim().replace(/\s+/g, ' ').slice(0, 24); if (n && !findArea(n, list)) list.push(n) }
    const next = list.slice(0, 30)
    setAreas(next.join('\n'))
    if (next.join('\n') !== state.settings.areas.join('\n')) set({ areas: next })
  }
  function saveBooks() {
    const n = Math.round(Number(books))
    if (n >= 1 && n <= 365) { if (n !== state.settings.books) set({ books: n }) } else setBooks(String(state.settings.books))
  }
  return (
    <>
      <Header title="Perfil" sub={user?.email ?? 'Demonstração local'} />
      <div className="cols">
        <section className="card stack">
          <h2>Seu dia</h2>
          <div className="two">
            <label className="field">Acordar<input className="input" type="time" value={state.settings.wake} onChange={(e) => { if (e.target.value) set({ wake: e.target.value }) }} /></label>
            <label className="field">Dormir<input className="input" type="time" value={state.settings.sleep} onChange={(e) => { if (e.target.value) set({ sleep: e.target.value }) }} /></label>
          </div>
          <Pills label="Meta de água por dia" options={[1500, 2000, 2500, 3000].map((n) => ({ value: n, label: `${(n / 1000).toLocaleString('pt-BR')} L` }))} value={state.settings.water} onChange={(water) => act('Salvo', { t: 'settings', settings: { ...state.settings, water } }, ...waterTo(state, today, state.water[today] ?? 0, water))} />
          <Pills label="Meta de sono por noite" options={[360, 420, 450, 480, 540].map((n) => ({ value: n, label: formatMinutes(n) }))} value={state.settings.sleepGoal} onChange={(sleepGoal) => set({ sleepGoal })} />
          {plan.goal ? <p className="muted">Livros: {plan.target} {plan.when}, pela meta <Link to="/metas">{plan.goal.title}</Link>.</p> : <label className="field">Livros por ano<input className="input" type="number" inputMode="numeric" min={1} max={365} value={books} onChange={(e) => setBooks(e.target.value)} onBlur={saveBooks} /></label>}
          <label className="field">Refeições do dia, uma por linha<textarea className="input" rows={4} value={meals} onChange={(e) => setMeals(e.target.value)} onBlur={saveMeals} /></label>
          <label className="field">Suas áreas, uma por linha<textarea className="input" rows={3} value={areas} onChange={(e) => setAreas(e.target.value)} onBlur={saveAreas} placeholder={'Igreja\nFamília'} /></label>
          <p className="muted" style={{ marginTop: -12 }}>Aparecem junto de Trabalho, Estudo, Saúde e das outras. Tirar da lista não muda o que já usa a área.</p>
        </section>
        <div className="stack">
          <section className="card stack">
            <Pills label="Tema" options={[{ value: 'escuro', label: 'Escuro' }, { value: 'claro', label: 'Claro' }] as const} value={theme} onChange={(t) => { applyTheme(t); setTheme(t) }} />
          </section>
          <section className="card">
            <h2>Aplicativo</h2>
            {isInstalled() ? <p className="muted" style={{ marginTop: 6 }}>Instalado neste aparelho.</p>
              : canInstall ? <button type="button" className="btn pri" style={{ marginTop: 12 }} onClick={() => void install()}>Instalar o LIFE</button>
                : <p className="muted" style={{ marginTop: 6 }}>Para instalar no celular, abra pelo endereço https no Chrome e escolha “Adicionar à tela inicial” no menu.</p>}
          </section>
          <BackupCard />
          <section className="card">
            <h2>Conta</h2>
            <p className="muted" style={{ margin: '6px 0 12px' }}>{mode === 'demo' ? 'Os dados da demonstração ficam só neste navegador.' : 'A mesma conta do Raiz. Sair apaga os dados deste aparelho; eles continuam no banco.'}</p>
            {ask && <p className="error" role="alert" style={{ marginBottom: 12 }}>{pending === 1 ? 'Há 1 mudança que ainda não chegou' : `Há ${pending} mudanças que ainda não chegaram`} ao banco. Se sair agora, ela se perde. Conecte à internet antes, ou confirme.</p>}
            {error && <p className="error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}
            <button type="button" className="btn danger" onClick={() => void leave()}>{ask ? 'Sair e perder' : 'Sair'}</button>
          </section>
        </div>
      </div>
    </>
  )
}
