import { useState } from 'react'
import { reading, readIn, turnPages } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import type { Book } from '../data/types'
import { shortDate } from '../lib/dates'
import { BookDialog } from '../ui/BookDialog'
import { Bar, Icon, Ring } from '../ui/kit'
import { usePageMenu } from '../ui/PageMenu'
import { Header } from './Header'

const COVERS = ['var(--lilas)', 'var(--agua)', 'var(--rosa)', 'var(--mar)', 'var(--sol)', 'var(--verde)']
export const pageText = (b: Book) => (b.pages ? `página ${b.page} de ${b.pages}` : `página ${b.page}`)

export function Leituras() {
  const { state, today, act } = useLife()
  const [open, setOpen] = useState<{ book: Book | null } | null>(null)
  const now = reading(state)
  const book = now[0]
  usePageMenu({ title: 'Leituras', actions: [
    { label: 'Novo livro', run: () => setOpen({ book: null }) },
    ...(book ? [{ label: 'Mais 10 páginas', run: () => plus10(book) }, { label: 'Atualizar página', run: () => setOpen({ book }) }] : []),
  ] })
  const year = today.slice(0, 4)
  const read = readIn(state, year)
  const older = state.books.filter((b) => b.status === 'lido' && !b.finishedOn?.startsWith(year)).sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!))
  const want = state.books.filter((b) => b.status === 'quero')
  const goal = state.settings.books
  function plus10(b: Book) { const patch = turnPages(b, 10, today); act(patch.status ? 'Livro concluído' : `+10 páginas em ${b.title}`, { t: 'set', list: 'books', id: b.id, patch }) }
  const line = (b: Book) => <li className="row" key={b.id}><button type="button" className="grow" aria-label={`Editar ${b.title}`} onClick={() => setOpen({ book: b })}><span>{b.title}</span><small>{[b.author, b.finishedOn && `terminei em ${shortDate(b.finishedOn)}/${b.finishedOn.slice(0, 4)}`].filter(Boolean).join(' · ')}</small></button>
    {b.status === 'quero' && <button type="button" className="btn quiet" onClick={() => act('Boa leitura', { t: 'set', list: 'books', id: b.id, patch: { status: 'lendo' } })}>Começar</button>}</li>
  return (
    <>
      <Header title="Leituras" sub={`Meta de ${goal} ${goal === 1 ? 'livro' : 'livros'} em ${year}`} />
      <div className="cols">
        <section className="card">
          <div className="cardhead"><h2>Lendo agora</h2><button type="button" className="btn pri" onClick={() => setOpen({ book: null })}><Icon name="mais" />&nbsp;Livro</button></div>
          {now.length === 0 && <p className="muted" style={{ marginTop: 6 }}>Nenhum livro aberto. Adicione o que você está lendo.</p>}
          <div style={{ marginTop: 10 }}>{now.map((b, i) => (
            <div className="book" key={b.id}>
              <span className="cover" aria-hidden="true" style={{ background: COVERS[i % COVERS.length] }} />
              <button type="button" className="grow" aria-label={`Editar ${b.title}`} onClick={() => setOpen({ book: b })}>
                <span><b style={{ fontWeight: 650 }}>{b.title}</b>{b.author && <span className="muted" style={{ display: 'block' }}>{b.author}</span>}</span>
                {b.pages && <Bar ratio={b.page / b.pages} color="var(--lilas)" />}<span className="muted">{pageText(b)}</span>
              </button>
              <button type="button" className="btn" aria-label={`Mais 10 páginas em ${b.title}`} onClick={() => plus10(b)}>+10</button>
            </div>
          ))}</div>
        </section>
        <div className="stack">
          <section className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}><Ring ratio={read.length / goal} color="var(--lilas)" size={104} font={22} /><div><h2>Já li</h2><p className="muted">{read.length} de {goal} no ano</p></div></div>
            {read.length > 0 && <ul style={{ marginTop: 12 }}>{read.map(line)}</ul>}
          </section>
          {want.length > 0 && <section className="card"><h2>Quero ler</h2><ul style={{ marginTop: 6 }}>{want.map(line)}</ul></section>}
          {older.length > 0 && <section className="card"><h2>Anos anteriores</h2><ul style={{ marginTop: 6 }}>{older.map(line)}</ul></section>}
        </div>
      </div>
      {open && <BookDialog book={open.book} onClose={() => setOpen(null)} />}
    </>
  )
}
