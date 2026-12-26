import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { noteTitle, recentNotes } from '../data/areas'
import { noteLines, plain } from '../data/blocks'
import { useLife } from '../data/LifeProvider'
import { newNote } from '../data/make'
import type { Note } from '../data/types'
import { shortDate, toISO } from '../lib/dates'
import { Icon } from '../ui/kit'
import { NoteEditor } from '../ui/NoteEditor'
import { usePageMenu } from '../ui/PageMenu'
import { PHONE, useMedia } from '../ui/useMedia'
import { Header, SchemaNotice, SyncButton } from './Header'

const when = (n: Note) => shortDate(toISO(new Date(n.updatedAt)))
const search = (all: Note[], q: string) => (q.trim() ? all.filter((n) => plain(`${n.title}\n${n.body}`).includes(plain(q.trim()))) : all)

/** No computador, a nota ocupa a tela e as outras ficam no nome dela. No celular, a lista é uma tela e a nota, outra. */
export function Notas() {
  const { state, act } = useLife()
  const { id } = useParams()
  const phone = useMedia(PHONE)
  /** Nota que acabou de ser criada: abre com o cursor no título. */
  const [made, setMade] = useState<string | null>(null)
  const navigate = useNavigate()
  const [dirty, setDirty] = useState(false)
  const save = useRef<(() => void) | null>(null)
  const all = recentNotes(state)
  const note = all.find((n) => n.id === id)
  function create() {
    save.current?.()
    // uma nota ainda em branco é reaproveitada, para não juntar várias vazias
    const blank = all.find((n) => n.id !== id && !n.title && !n.body)
    const item = blank ?? newNote()
    setMade(item.id)
    if (!blank) act(null, { t: 'add', list: 'notes', item })
    void navigate(`/notas/${item.id}`)
  }
  function remove(n: Note) {
    // guarda o que acabou de ser digitado, para o Desfazer trazer a nota inteira
    save.current?.()
    act('Nota excluída', { t: 'del', list: 'notes', id: n.id })
    if (n.id === id) void navigate('/notas', { replace: true })
  }
  usePageMenu({ title: 'Notas', actions: [{ label: 'Nova nota', run: create }] })

  if (id && !note) return <Navigate to="/notas" replace />
  if (!note && !phone && all.length) return <Navigate to={`/notas/${all[0].id}`} replace />
  if (!note) return <><Header title="Notas" /><NoteList all={all} onRemove={remove} onCreate={create} /></>
  return (
    <div className="notepage">
      <h1 className="sr">Notas</h1>
      <div className="notebar">
        {phone ? <Link to="/notas" className="btn quiet"><Icon name="antes" size={18} />&nbsp;Notas</Link> : <Picker key={note.id} all={all} note={note} onRemove={remove} />}
        <SyncButton busy={dirty ? 'Salvando…' : undefined} />
        {!phone && <button type="button" className="icon" style={{ color: 'var(--sol)' }} aria-label="Nova nota" title="Nova nota" onClick={create}><Icon name="mais" size={21} stroke={2} /></button>}
        <Trash label="Excluir nota" onConfirm={() => remove(note)} />
      </div>
      <SchemaNotice />
      <NoteEditor key={note.id} note={note} phone={phone} fresh={made === note.id} saverRef={save} onDirty={setDirty} />
    </div>
  )
}

/** Lixeira em dois toques: o primeiro pergunta, no mesmo lugar. */
function Trash({ label, onConfirm }: { label: string; onConfirm(): void }) {
  const [ask, setAsk] = useState(false)
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 5000); return () => clearTimeout(t) }, [ask])
  return <button type="button" className={ask ? 'btn quiet danger' : 'icon'} aria-label={ask ? `Confirmar: ${label}` : label} title={ask ? undefined : label} onBlur={() => setAsk(false)} onClick={() => { if (!ask) return setAsk(true); setAsk(false); onConfirm() }}>{ask ? 'Excluir?' : <Icon name="lixo" size={18} />}</button>
}

/** O nome da nota abre as outras, com busca. */
function Picker({ all, note, onRemove }: { all: Note[]; note: Note; onRemove(n: Note): void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  const list = search(all, q)
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); button.current?.focus() }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const stops = [...box.current!.querySelectorAll<HTMLElement>('input, a')]
    const row = (e.target as HTMLElement).closest('li')?.querySelector('a') ?? (e.target as HTMLElement)
    stops[Math.min(stops.length - 1, Math.max(0, stops.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }
  return (
    <div className="picker" ref={box} onKeyDown={open ? key : undefined}>
      <button type="button" ref={button} className="pickbtn" aria-expanded={open} aria-label={`Trocar de nota. Aberta: ${noteTitle(note)}`} onClick={() => { setOpen(!open); setQ('') }}><span>{noteTitle(note)}</span><Icon name="baixo" size={15} stroke={2.4} /></button>
      {open && (
        <div className="pickpop" role="dialog" aria-label="Trocar de nota">
          <input type="search" aria-label="Buscar nas notas" placeholder="Buscar" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); box.current?.querySelector<HTMLElement>('li a')?.click() } }} />
          <ul>{list.map((n) => (
            <li key={n.id}><Link to={`/notas/${n.id}`} aria-current={n.id === note.id ? 'page' : undefined} onClick={() => setOpen(false)}><span>{noteTitle(n)}</span><small>{when(n)}</small></Link><Trash label={`Excluir ${noteTitle(n)}`} onConfirm={() => onRemove(n)} /></li>
          ))}</ul>
          {list.length === 0 && <p className="muted" style={{ padding: '6px 12px 10px' }}>Nada encontrado.</p>}
        </div>
      )}
    </div>
  )
}

function NoteList({ all, onRemove, onCreate }: { all: Note[]; onRemove(n: Note): void; onCreate(): void }) {
  const [q, setQ] = useState('')
  const list = search(all, q)
  if (!all.length) return <div><p className="muted">Nenhuma nota ainda.</p><button type="button" className="btn quiet" style={{ marginLeft: -8, color: 'var(--sol)' }} onClick={onCreate}><Icon name="mais" size={18} stroke={2} />&nbsp;Nova nota</button></div>
  return (
    <div>
      <input className="input notesearch" type="search" aria-label="Buscar nas notas" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="notelist">{list.map((n) => {
        const lines = noteLines(n.body)
        return <li key={n.id}><Link to={`/notas/${n.id}`}><b>{noteTitle(n)}</b><small>{[when(n), ...(n.title.trim() ? lines : lines.slice(1)).slice(0, 2)].join(' · ')}</small></Link><Trash label={`Excluir ${noteTitle(n)}`} onConfirm={() => onRemove(n)} /></li>
      })}</ul>
      {list.length === 0 && <p className="muted">Nada encontrado.</p>}
    </div>
  )
}
