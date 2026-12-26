import { useState } from 'react'
import { noteTitle, type NoteTree } from '../data/areas'
import { plain } from '../data/blocks'
import type { Note } from '../data/types'
import { Dialog, Icon } from './kit'

/** Criar dentro desta nota ou levá-la para dentro de outra. */
export function OrganizeDialog({ note, all, tree, onInside, onMove, onClose }: { note: Note; all: Note[]; tree: NoteTree; onInside(): void; onMove(parentId: string | null): void; onClose(): void }) {
  const [q, setQ] = useState('')
  const now = tree.parent(note)?.id ?? null
  // não dá para guardar uma nota dentro dela mesma nem de uma que está dentro dela
  const out = new Set([note.id, ...tree.inside(note.id).map((n) => n.id)])
  const walk = (id: string | null, depth: number): { n: Note; depth: number }[] => tree.children(id).filter((n) => !out.has(n.id)).flatMap((n) => [{ n, depth }, ...walk(n.id, depth + 1)])
  const found = plain(q.trim())
  const rows = found ? all.filter((n) => !out.has(n.id) && plain(noteTitle(n)).includes(found)).map((n) => ({ n, depth: 0 })) : walk(null, 0)
  const row = (id: string | null, name: string, depth: number, hint?: string) => (
    <li key={id ?? 'fora'}><button type="button" aria-pressed={id === now} style={{ paddingLeft: 12 + Math.min(depth, 6) * 18 }} onClick={() => (id === now ? onClose() : onMove(id))}><span>{name}</span>{id === now ? <Icon name="ok" size={16} stroke={2.4} /> : hint && <small>{hint}</small>}</button></li>
  )
  return (
    <Dialog label="Organizar nota" onClose={onClose}>
      <div className="sheet" style={{ gap: 14 }}>
        <div className="cardhead"><h2>{noteTitle(note)}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        <button type="button" className="btn" onClick={onInside}><Icon name="mais" size={18} stroke={2} />&nbsp;Nova nota aqui dentro</button>
        <div className="moveto">
          <p className="muted">Mover para dentro de</p>
          {all.length - out.size > 7 && <input className="input" type="search" aria-label="Buscar nota de destino" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />}
          <ul>{!found && row(null, 'Nenhuma (primeiro nível)', 0)}{rows.map(({ n, depth }) => row(n.id, noteTitle(n), depth, found ? tree.path(n).map(noteTitle).join(' / ') : undefined))}</ul>
          {found && !rows.length && <p className="muted">Nada encontrado.</p>}
        </div>
      </div>
    </Dialog>
  )
}

export function DeleteNoteDialog({ note, count, onAll, onOne, onClose }: { note: Note; count: number; onAll(): void; onOne(): void; onClose(): void }) {
  return (
    <Dialog label="Excluir nota" onClose={onClose}>
      <div className="sheet" style={{ gap: 14 }}>
        <h2 style={{ overflowWrap: 'anywhere' }}>Excluir “{noteTitle(note)}”?</h2>
        <p className="muted">{count === 1 ? 'Há 1 nota dentro dela.' : `Há ${count} notas dentro dela.`} Se excluir só esta, {count === 1 ? 'a de dentro sobe' : 'as de dentro sobem'} um nível.</p>
        <div className="actions"><button type="button" className="btn" onClick={onOne}>Excluir só esta</button><button type="button" className="btn danger" onClick={onAll}>Excluir as {count + 1}</button><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
      </div>
    </Dialog>
  )
}
