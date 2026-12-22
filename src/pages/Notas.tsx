import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { noteTitle, recentNotes } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { newNote } from '../data/make'
import type { Note } from '../data/types'
import { shortDate, toISO } from '../lib/dates'
import { Icon } from '../ui/kit'
import { usePageMenu } from '../ui/PageMenu'
import { Header } from './Header'

const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Notas() {
  const { state, act } = useLife()
  const { id } = useParams()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const all = recentNotes(state)
  const list = search.trim() ? all.filter((n) => plain(`${n.title}\n${n.body}`).includes(plain(search.trim()))) : all
  const note = all.find((n) => n.id === id)
  function create() {
    const item = newNote()
    act(null, { t: 'add', list: 'notes', item })
    void navigate(`/notas/${item.id}`)
  }
  usePageMenu({ title: 'Notas', actions: [{ label: 'Nova nota', run: create }] })
  return (
    <>
      <Header title="Notas" sub="Ideias, listas e resumos" />
      <div className="notes" data-aberta={note ? '' : undefined}>
        <section className="card" style={{ padding: 14 }} aria-label="Lista de notas">
          <button type="button" className="btn pri" style={{ width: '100%' }} onClick={create}><Icon name="mais" />&nbsp;Nova nota</button>
          {all.length > 5 && <input className="input" type="search" aria-label="Buscar nas notas" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginTop: 10 }} />}
          <nav aria-label="Notas" style={{ marginTop: 10 }}>{list.map((n) => (
            <Link key={n.id} to={`/notas/${n.id}`} className="noteitem" aria-current={n.id === id ? 'page' : undefined}><b>{noteTitle(n)}</b><span className="muted">{shortDate(toISO(new Date(n.updatedAt)))}</span></Link>
          ))}</nav>
          {list.length === 0 && <p className="muted" style={{ padding: '4px 14px' }}>{all.length ? 'Nada encontrado.' : 'Nenhuma nota ainda.'}</p>}
        </section>
        {note ? <Editor key={note.id} note={note} /> : <section className="card"><p className="muted">Escolha uma nota ou crie outra.</p></section>}
      </div>
    </>
  )
}

/** Salva sozinho: pouco depois de parar de digitar, ao sair da nota e ao fechar o app. */
function Editor({ note }: { note: Note }) {
  const { act } = useLife()
  const navigate = useNavigate()
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const now = draft ?? note
  const pending = useRef<{ title: string; body: string } | null>(null)
  const flush = useCallback(() => {
    if (!pending.current) return
    const patch = { ...pending.current, updatedAt: new Date().toISOString() }
    pending.current = null
    setDraft(null)
    act(null, { t: 'set', list: 'notes', id: note.id, patch })
  }, [act, note.id])
  const last = useRef(flush)
  useEffect(() => { last.current = flush }, [flush])
  useEffect(() => {
    if (!draft) return
    const t = setTimeout(() => last.current(), 800)
    return () => clearTimeout(t)
  }, [draft])
  useEffect(() => {
    const out = () => last.current()
    window.addEventListener('pagehide', out)
    document.addEventListener('visibilitychange', out)
    return () => { window.removeEventListener('pagehide', out); document.removeEventListener('visibilitychange', out); last.current() }
  }, [])
  const edit = (p: Partial<{ title: string; body: string }>) => { const next = { title: now.title, body: now.body, ...p }; pending.current = next; setDraft(next) }
  return (
    <section className="card editor" aria-label="Nota aberta">
      <div className="cardhead">
        <button type="button" className="btn quiet" onClick={() => void navigate('/notas')}><Icon name="antes" />&nbsp;Voltar</button>
        <span className="muted" role="status">{draft ? 'Salvando…' : 'Salvo'}</span>
        <button type="button" className="btn quiet danger" onClick={() => { if (!confirm) return setConfirm(true); pending.current = null; act('Nota excluída', { t: 'del', list: 'notes', id: note.id }); void navigate('/notas') }}>{confirm ? 'Confirmar' : 'Excluir'}</button>
      </div>
      <input aria-label="Título da nota" placeholder="Título" value={now.title} maxLength={160} onChange={(e) => edit({ title: e.target.value })} />
      <textarea aria-label="Texto da nota" placeholder="Escreva aqui" value={now.body} maxLength={100000} onChange={(e) => edit({ body: e.target.value })} />
    </section>
  )
}
