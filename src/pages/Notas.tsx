import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { noteTitle, noteTree, recentNotes, type NoteTree } from '../data/areas'
import { noteLines, plain } from '../data/blocks'
import { useLife } from '../data/LifeProvider'
import { newNote } from '../data/make'
import type { Change, Note } from '../data/types'
import { shortDate, toISO } from '../lib/dates'
import { Icon } from '../ui/kit'
import { DeleteNoteDialog, OrganizeDialog } from '../ui/NoteDialogs'
import { NoteEditor } from '../ui/NoteEditor'
import { usePageMenu } from '../ui/PageMenu'
import { PHONE, useMedia } from '../ui/useMedia'
import { Header, SchemaNotice, SyncButton } from './Header'

const when = (n: Note) => shortDate(toISO(new Date(n.updatedAt)))
const search = (all: Note[], q: string) => all.filter((n) => plain(`${n.title}\n${n.body}`).includes(plain(q.trim())))
const amount = (n: number) => (n === 1 ? '1 nota' : `${n} notas`)
const trail = (tree: NoteTree, n: Note) => tree.path(n).map(noteTitle).join(' / ')

/** No computador, a nota ocupa a tela e as outras ficam no nome dela. No celular, a lista é uma tela e a nota, outra. */
export function Notas() {
  const { state, act } = useLife()
  const { id } = useParams()
  const phone = useMedia(PHONE)
  /** Nota que acabou de ser criada: abre com o cursor no título. */
  const [made, setMade] = useState<string | null>(null)
  const navigate = useNavigate()
  const [dirty, setDirty] = useState(false)
  const [asking, setAsking] = useState<Note | null>(null)
  const [organizing, setOrganizing] = useState(false)
  const save = useRef<(() => void) | null>(null)
  const all = recentNotes(state)
  const tree = noteTree(state)
  const note = all.find((n) => n.id === id)
  function create(parentId: string | null = null) {
    save.current?.()
    setOrganizing(false)
    // uma nota ainda em branco é reaproveitada, para não juntar várias vazias
    const blank = tree.children(parentId).find((n) => n.id !== id && !n.title && !n.body && !tree.children(n.id).length)
    const item = blank ?? newNote(parentId)
    setMade(item.id)
    if (!blank) act(null, { t: 'add', list: 'notes', item })
    void navigate(`/notas/${item.id}`)
  }
  function remove(n: Note, how: 'perguntar' | 'tudo' | 'uma' = 'perguntar') {
    const inside = tree.inside(n.id)
    if (inside.length && how === 'perguntar') return setAsking(n)
    setAsking(null)
    // guarda o que acabou de ser digitado, para o Desfazer trazer a nota inteira
    save.current?.()
    const up = tree.parent(n)?.id ?? null
    const gone = how === 'tudo' ? [n, ...inside] : [n]
    const lift = how === 'uma' ? tree.children(n.id).map((c): Change => ({ t: 'set', list: 'notes', id: c.id, patch: { parentId: up } })) : []
    act(gone.length > 1 ? `${gone.length} notas excluídas` : 'Nota excluída', ...lift, ...[...gone].reverse().map((x): Change => ({ t: 'del', list: 'notes', id: x.id })))
    if (gone.some((x) => x.id === id)) void navigate(up ? `/notas/${up}` : '/notas', { replace: true })
  }
  function move(n: Note, parentId: string | null) {
    setOrganizing(false)
    act(parentId ? `Movida para ${noteTitle(all.find((x) => x.id === parentId)!)}` : 'Movida para o primeiro nível', { t: 'set', list: 'notes', id: n.id, patch: { parentId } })
  }
  usePageMenu({ title: 'Notas', actions: [{ label: 'Nova nota', run: () => create() }] })

  const dialogs = <>
    {asking && <DeleteNoteDialog note={asking} count={tree.inside(asking.id).length} onAll={() => remove(asking, 'tudo')} onOne={() => remove(asking, 'uma')} onClose={() => setAsking(null)} />}
    {organizing && note && <OrganizeDialog note={note} all={all} tree={tree} onInside={() => create(note.id)} onMove={(p) => move(note, p)} onClose={() => setOrganizing(false)} />}
  </>
  if (id && !note) return <Navigate to="/notas" replace />
  if (!note && !phone && all.length) return <Navigate to={`/notas/${all[0].id}`} replace />
  if (!note) return <><Header title="Notas" /><NoteList all={all} tree={tree} onRemove={remove} onCreate={() => create()} />{dialogs}</>
  const up = tree.parent(note)
  const inside = tree.children(note.id)
  return (
    <div className="notepage">
      <h1 className="sr">Notas</h1>
      <div className="notebar">
        {phone ? <Link to={up ? `/notas/${up.id}` : '/notas'} className="btn quiet noteback"><Icon name="antes" size={18} /><span>{up ? noteTitle(up) : 'Notas'}</span></Link> : (
          <>
            {tree.path(note).slice(-2).map((p) => <Link key={p.id} className="crumb" to={`/notas/${p.id}`}><span>{noteTitle(p)}</span><i aria-hidden="true">/</i></Link>)}
            <Picker key={note.id} all={all} tree={tree} note={note} onRemove={remove} />
          </>
        )}
        <SyncButton busy={dirty ? 'Salvando…' : undefined} />
        {!phone && <button type="button" className="icon" style={{ color: 'var(--sol)' }} aria-label="Nova nota" title="Nova nota" onClick={() => create()}><Icon name="mais" size={21} stroke={2} /></button>}
        <button type="button" className="icon" aria-label="Organizar nota" title="Nota aqui dentro ou mover" aria-haspopup="dialog" onClick={() => setOrganizing(true)}><Icon name="pasta" size={19} /></button>
        <Trash label="Excluir nota" direct={inside.length > 0} onConfirm={() => remove(note)} />
      </div>
      <SchemaNotice />
      <NoteEditor key={note.id} note={note} phone={phone} fresh={made === note.id} saverRef={save} onDirty={setDirty} onInside={() => create(note.id)}>
        {inside.length > 0 && (
          <nav className="inner" aria-label="Notas aqui dentro">
            {inside.map((n) => { const c = tree.children(n.id).length; return <Link key={n.id} to={`/notas/${n.id}`}><Icon name={c ? 'pasta' : 'notas'} size={17} /><span>{noteTitle(n)}</span>{c > 0 && <small>{amount(c)}</small>}</Link> })}
            <button type="button" aria-label="Nova nota aqui dentro" onClick={() => create(note.id)}><Icon name="mais" size={17} /><span>Nova</span></button>
          </nav>
        )}
      </NoteEditor>
      {dialogs}
    </div>
  )
}

/** Lixeira em dois toques: o primeiro pergunta, no mesmo lugar. `direct`: a pergunta é uma janela, porque há notas dentro. */
function Trash({ label, direct, onConfirm }: { label: string; direct: boolean; onConfirm(): void }) {
  const [ask, setAsk] = useState(false)
  useEffect(() => { if (!ask) return; const t = setTimeout(() => setAsk(false), 5000); return () => clearTimeout(t) }, [ask])
  return <button type="button" className={ask ? 'btn quiet danger' : 'icon'} aria-label={ask ? `Confirmar: ${label}` : label} title={ask ? undefined : label} onBlur={() => setAsk(false)} onClick={() => { if (!ask && !direct) return setAsk(true); setAsk(false); onConfirm() }}>{ask ? 'Excluir?' : <Icon name="lixo" size={18} />}</button>
}

/** O nome da nota abre as outras, com busca. As que têm notas dentro abrem e fecham. */
function Picker({ all, tree, note, onRemove }: { all: Note[]; tree: NoteTree; note: Note; onRemove(n: Note): void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [shown, setShown] = useState<Set<string>>(new Set())
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  const toggle = (id: string, on = !shown.has(id)) => setShown((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n })
  const found = q.trim() ? search(all, q) : null
  function key(e: KeyboardEvent) {
    const link = (e.target as HTMLElement).closest('.pickrow')?.querySelector<HTMLElement>('a')
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); button.current?.focus() }
    if (link?.dataset.pasta && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); toggle(link.dataset.pasta, e.key === 'ArrowRight') }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const stops = [...box.current!.querySelectorAll<HTMLElement>('input, .pickrow a')]
    stops[Math.min(stops.length - 1, Math.max(0, stops.indexOf(link ?? (e.target as HTMLElement)) + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }
  const row = (n: Note, depth: number) => {
    const kids = found ? [] : tree.children(n.id)
    const on = shown.has(n.id)
    return (
      <li key={n.id}>
        <div className="pickrow" style={{ paddingLeft: Math.min(depth, 6) * 18 }}>
          {kids.length > 0 ? <button type="button" className="twist" aria-expanded={on} aria-label={`Notas dentro de ${noteTitle(n)}`} onClick={() => toggle(n.id)}><Icon name={on ? 'baixo' : 'depois'} size={13} stroke={2.4} /></button> : <span className="twist" />}
          <Link to={`/notas/${n.id}`} data-pasta={kids.length ? n.id : undefined} aria-current={n.id === note.id ? 'page' : undefined} onClick={() => setOpen(false)}><span>{noteTitle(n)}</span><small>{(found && trail(tree, n)) || when(n)}</small></Link>
          <Trash label={`Excluir ${noteTitle(n)}`} direct={tree.children(n.id).length > 0} onConfirm={() => onRemove(n)} />
        </div>
        {on && kids.length > 0 && <ul>{kids.map((k) => row(k, depth + 1))}</ul>}
      </li>
    )
  }
  return (
    <div className="picker" ref={box} onKeyDown={open ? key : undefined}>
      <button type="button" ref={button} className="pickbtn" aria-expanded={open} aria-label={`Trocar de nota. Aberta: ${noteTitle(note)}`} onClick={() => { setOpen(!open); setQ(''); setShown(new Set(tree.path(note).map((p) => p.id))) }}><span>{noteTitle(note)}</span><Icon name="baixo" size={15} stroke={2.4} /></button>
      {open && (
        <div className="pickpop" role="dialog" aria-label="Trocar de nota">
          <input type="search" aria-label="Buscar nas notas" placeholder="Buscar" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); box.current?.querySelector<HTMLElement>('.pickrow a')?.click() } }} />
          <div className="picklist"><ul>{(found ?? tree.children(null)).map((n) => row(n, 0))}</ul></div>
          {found?.length === 0 && <p className="muted" style={{ padding: '6px 12px 10px' }}>Nada encontrado.</p>}
        </div>
      )}
    </div>
  )
}

function NoteList({ all, tree, onRemove, onCreate }: { all: Note[]; tree: NoteTree; onRemove(n: Note): void; onCreate(): void }) {
  const [q, setQ] = useState('')
  const found = q.trim() ? search(all, q) : null
  const list = found ?? tree.children(null)
  if (!all.length) return <div><p className="muted">Nenhuma nota ainda.</p><button type="button" className="btn quiet" style={{ marginLeft: -8, color: 'var(--sol)' }} onClick={onCreate}><Icon name="mais" size={18} stroke={2} />&nbsp;Nova nota</button></div>
  return (
    <div>
      <input className="input notesearch" type="search" aria-label="Buscar nas notas" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="notelist">{list.map((n) => {
        const lines = noteLines(n.body)
        const c = tree.children(n.id).length
        const info = [found ? trail(tree, n) : '', when(n), c ? amount(c) : '', ...(n.title.trim() ? lines : lines.slice(1)).slice(0, 2)]
        return <li key={n.id}><Link to={`/notas/${n.id}`}><b>{noteTitle(n)}</b><small>{info.filter(Boolean).join(' · ')}</small></Link><Trash label={`Excluir ${noteTitle(n)}`} direct={c > 0} onConfirm={() => onRemove(n)} /></li>
      })}</ul>
      {list.length === 0 && <p className="muted">Nada encontrado.</p>}
    </div>
  )
}
