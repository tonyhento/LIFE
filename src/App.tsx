import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/context'
import { dayItems } from './data/day'
import { LifeProvider, useLife } from './data/LifeProvider'
import { MoneyProvider } from './data/MoneyProvider'
import { applyUpdate, installLater, keepData, suggestInstall, usePwa } from './lib/pwa'
import { Entrar, NovaSenha, RecuperarSenha } from './pages/Auth'
import { Dinheiro } from './pages/Dinheiro'
import { Habitos } from './pages/Habitos'
import { Hoje } from './pages/Hoje'
import { Inicio } from './pages/Inicio'
import { Leituras } from './pages/Leituras'
import { Metas } from './pages/Metas'
import { Notas } from './pages/Notas'
import { Perfil } from './pages/Perfil'
import { Saude } from './pages/Saude'
import { Capture } from './ui/Capture'
import { HealthProvider } from './ui/Health'
import { NameDialog } from './ui/NameDialog'
import { InstallDialog } from './ui/InstallDialog'
import { Dialog, Icon, Logo } from './ui/kit'
import { PageMenuContext, type PageMenu } from './ui/PageMenu'

const NAV = [
  { to: '/', icon: 'inicio', label: 'Início' }, { to: '/hoje', icon: 'hoje', label: 'Hoje' },
  { to: '/metas', icon: 'metas', label: 'Metas' }, { to: '/financeiro', icon: 'dinheiro', label: 'Financeiro' },
  { to: '/habitos', icon: 'habitos', label: 'Hábitos' }, { to: '/saude', icon: 'saude', label: 'Saúde' },
  { to: '/leituras', icon: 'leituras', label: 'Leituras' }, { to: '/notas', icon: 'notas', label: 'Notas' },
] as const
const PERFIL = { to: '/perfil', icon: 'perfil', label: 'Ajustes' } as const
type Item = (typeof NAV)[number] | typeof PERFIL
/** No celular cabem três áreas embaixo, nesta preferência; as outras ficam em Mais. */
const FIRST: readonly string[] = ['/', '/hoje', '/habitos']
const COLOR: Record<string, string> = { '/metas': 'var(--rosa)', '/financeiro': 'var(--mar)', '/saude': 'var(--agua)', '/leituras': 'var(--lilas)', '/notas': 'var(--sol)' }

/** "Agora não" vale até sair da conta: a marca é apagada junto com a cópia do aparelho. */
const askedKey = (uid: string) => `life:${uid}:nome-depois`
function askedName(uid: string) { try { return !!localStorage.getItem(askedKey(uid)) } catch { return false } }
function nameLater(uid: string) { try { localStorage.setItem(askedKey(uid), '1') } catch { /* navegação privada */ } }

function Shell() {
  const { state, today, toast, dismiss, loaded, status } = useLife()
  const { hasUpdate } = usePwa()
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(() => params.get('anotar') === '1')
  const pageMenu = useRef<PageMenu | null>(null)
  const [plus, setPlus] = useState<PageMenu | null>(null)
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  const [offer, setOffer] = useState(suggestInstall)
  const [asking, setAsking] = useState<'ainda' | 'sim' | 'fim'>('ainda')
  const [installing, setInstalling] = useState(false)
  useEffect(keepData, [])
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => { if (params.has('anotar')) setParams({}, { replace: true }) }, [params, setParams])
  const open = dayItems(state, today).filter((i) => i.status === 'aberto').length
  const { user, mode } = useAuth()
  const name = state.settings.name ?? user?.name ?? ''
  const nav = NAV.filter((n) => !(state.settings.hidden as string[]).includes(n.to.slice(1)))
  const tabs = [...nav.filter((n) => FIRST.includes(n.to)), ...nav.filter((n) => !FIRST.includes(n.to))].slice(0, 3)
  const rest: readonly Item[] = [...nav.filter((n) => !tabs.includes(n)), PERFIL]
  const tab = (n: Item | undefined) => { if (!n) return <span />; return <NavLink to={n.to} end className="tab"><Icon name={n.icon} size={24} />{n.label}</NavLink> }
  const side = (n: Item) => <NavLink key={n.to} to={n.to} end={n.to === '/'} className="nav"><Icon name={n.icon} /><span>{n.label}</span>{n.to === '/hoje' && open > 0 && <span className="num" style={{ fontSize: 13 }} aria-label={`${open} em aberto`}>{open}</span>}</NavLink>
  // só depois de sincronizar dá para saber se já existe um nome; aberta, a pergunta não some numa nova sincronização
  if (asking === 'ainda' && mode === 'supabase' && status === 'ok') setAsking(state.settings.name === null && !askedName(user!.id) ? 'sim' : 'fim')
  return (
    <div className="shell">
      <aside className="side">
        <Logo />
        <nav aria-label="Principal" className="stack" style={{ gap: 2 }}>
          {nav.map(side)}
        </nav>
        <div className="foot"><NavLink to="/perfil" className="nav me" aria-label="Ajustes e conta"><i aria-hidden="true">{([...name][0] ?? 'L').toUpperCase()}</i><span><b>{name}</b><small>Ajustes e conta</small></span></NavLink></div>
      </aside>
      <main className="main">
        <div className="wrap">
          {hasUpdate && <div className="notice" role="status"><p>Há uma versão nova do LIFE.</p><button type="button" className="btn pri" onClick={applyUpdate}>Atualizar</button></div>}
          {offer && !hasUpdate && <div className="notice"><p>Instale o LIFE na tela inicial: abre em tela cheia e funciona sem internet.</p><div className="actions"><button type="button" className="btn pri" onClick={() => setInstalling(true)}>Instalar</button><button type="button" className="btn quiet" onClick={() => { installLater(); setOffer(false) }}>Agora não</button></div></div>}
          {!loaded && status === 'sincronizando' ? <p className="muted" role="status">Buscando seus dados…</p> : <PageMenuContext value={pageMenu}><Outlet /></PageMenuContext>}
        </div>
      </main>
      <nav className="tabs" aria-label="Principal">
        {tab(tabs[0])}{tab(tabs[1])}
        <button type="button" className="tab add" aria-label="Adicionar nesta página" aria-haspopup="dialog" onClick={() => (pageMenu.current ? setPlus(pageMenu.current) : setAdding(true))}><Icon name="mais" size={26} stroke={2.6} /></button>
        {tab(tabs[2])}
        <button type="button" className="tab" aria-haspopup="dialog" aria-current={rest.some((n) => pathname.startsWith(n.to)) ? 'page' : undefined} onClick={() => setMore(true)}><Icon name="maisareas" size={24} stroke={3.2} />Mais</button>
      </nav>
      {asking === 'sim' && <NameDialog welcome onClose={() => { nameLater(user!.id); setAsking('fim') }} />}
      {installing && <InstallDialog onClose={() => setInstalling(false)} />}
      {more && (
        <Dialog label="Mais áreas" onClose={() => setMore(false)}>
          <div className="sheet"><div className="cardhead"><h2>Mais áreas</h2><button type="button" className="btn quiet" onClick={() => setMore(false)}>Fechar</button></div>
            <nav className="areas" aria-label="Mais áreas">{rest.map((n) => <Link key={n.to} to={n.to} className="btn" onClick={() => setMore(false)}><span style={{ display: 'grid', color: COLOR[n.to] }}><Icon name={n.icon} size={22} stroke={2} /></span>{n.label}</Link>)}</nav></div>
        </Dialog>
      )}
      {plus && (
        <Dialog label={plus.title} onClose={() => setPlus(null)}>
          <div className="sheet">
            <div className="cardhead"><h2>{plus.title}</h2><button type="button" className="btn quiet" onClick={() => setPlus(null)}>Fechar</button></div>
            {/* fecha antes de agir: a ação costuma abrir outra janela */}
            <div className="plus">{plus.actions.map((a, i) => <button key={a.label} type="button" className={i === 0 ? 'btn pri' : 'btn'} onClick={() => { setPlus(null); a.run() }}>{a.label}</button>)}</div>
            {plus.sections && <div><p className="muted" style={{ marginBottom: 8 }}>Ver</p>
              <nav className="plus" aria-label={`Seções: ${plus.title}`}>{plus.sections.map((s) => <Link key={s.to} to={s.to} className="btn" aria-current={s.current ? 'page' : undefined} onClick={() => setPlus(null)}>{s.label}</Link>)}</nav></div>}
            <button type="button" className="btn quiet" onClick={() => { setPlus(null); setAdding(true) }}>Anotação rápida</button>
          </div>
        </Dialog>
      )}
      {adding && (
        <Dialog label="Anotar" onClose={() => setAdding(false)}>
          <div className="sheet"><div className="cardhead"><h2>O que aconteceu?</h2><button type="button" className="btn quiet" onClick={() => setAdding(false)}>Fechar</button></div><Capture onDone={() => setAdding(false)} /></div>
        </Dialog>
      )}
      <div aria-live="polite">{toast && <div className="toast" key={toast.id}><span>{toast.text}</span>{toast.undo ? <button type="button" onClick={toast.undo}>Desfazer</button> : <button type="button" onClick={dismiss}>Ok</button>}</div>}</div>
    </div>
  )
}

function Private() {
  const { status, user } = useAuth()
  const { pathname } = useLocation()
  if (status === 'carregando') return <div className="auth"><p className="muted" role="status">Abrindo…</p></div>
  if (!user) return <Navigate to={pathname === '/' ? '/entrar' : `/entrar?voltar=${encodeURIComponent(pathname)}`} replace />
  // a chave refaz tudo quando muda a conta: nada de uma aparece na outra
  return <LifeProvider key={user.id}><MoneyProvider><HealthProvider><Shell /></HealthProvider></MoneyProvider></LifeProvider>
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/entrar" element={<Entrar />} />
      <Route path="/recuperar-senha" element={<RecuperarSenha />} />
      <Route path="/nova-senha" element={<NovaSenha />} />
      <Route element={<Private />}>
        <Route index element={<Inicio />} />
        <Route path="hoje" element={<Hoje />} />
        <Route path="metas" element={<Metas />} />
        <Route path="financeiro/:aba?" element={<Dinheiro />} />
        {/* endereço antigo da página */}
        <Route path="dinheiro/*" element={<Navigate to="/financeiro" replace />} />
        <Route path="habitos" element={<Habitos />} />
        <Route path="saude" element={<Saude />} />
        <Route path="leituras" element={<Leituras />} />
        <Route path="notas/:id?" element={<Notas />} />
        <Route path="perfil" element={<Perfil />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
export const App = () => <AuthProvider><AppRoutes /></AuthProvider>
