import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { newBook } from '../data/make'
import type { Book } from '../data/types'
import { Dialog, Tiles } from './kit'

export function BookDialog({ book, onClose }: { book: Book | null; onClose(): void }) {
  const { act, today } = useLife()
  const [title, setTitle] = useState(book?.title ?? '')
  const [author, setAuthor] = useState(book?.author ?? '')
  const [pages, setPages] = useState(book?.pages ? String(book.pages) : '')
  const [page, setPage] = useState(String(book?.page ?? 0))
  const [status, setStatus] = useState<Book['status']>(book?.status ?? 'lendo')
  const [finished, setFinished] = useState(book?.finishedOn ?? today)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  function save(e: FormEvent) {
    e.preventDefault()
    const total = pages.trim() ? Number(pages) : null
    const at = Number(page || 0)
    if (!title.trim()) return setError('Qual é o livro?')
    if (total !== null && (!Number.isInteger(total) || total < 1 || total > 20000)) return setError('O total de páginas precisa ser um número inteiro.')
    if (!Number.isInteger(at) || at < 0 || at > (total ?? 20000)) return setError('A página atual não pode passar do total.')
    if (status === 'lido' && !finished) return setError('Quando você terminou?')
    const fields = { title: title.trim(), author: author.trim() || null, pages: total, page: status === 'lido' && total ? total : at, status, finishedOn: status === 'lido' ? finished : null }
    if (book) act('Livro salvo', { t: 'set', list: 'books', id: book.id, patch: fields })
    else act('Livro adicionado', { t: 'add', list: 'books', item: newBook(fields) })
    onClose()
  }
  const label = book ? 'Editar livro' : 'Novo livro'
  return (
    <Dialog label={label} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2>{label}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Título<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} autoFocus={!book} /></label>
        <label className="field">Autor (opcional)<input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={120} /></label>
        <Tiles<Book['status']> label="Situação" options={[{ value: 'lendo', label: 'Lendo' }, { value: 'quero', label: 'Quero ler' }, { value: 'lido', label: 'Já li' }]} value={status} onChange={setStatus} />
        <div className="two">
          <label className="field">Total de páginas<input className="input" type="number" inputMode="numeric" min={1} value={pages} onChange={(e) => setPages(e.target.value)} /></label>
          {status === 'lendo' && <label className="field">Estou na página<input className="input" type="number" inputMode="numeric" min={0} value={page} onChange={(e) => setPage(e.target.value)} /></label>}
          {status === 'lido' && <label className="field">Terminei em<input className="input" type="date" value={finished} max={today} onChange={(e) => setFinished(e.target.value)} /></label>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
        {book && <button type="button" className="btn quiet danger" onClick={() => { if (!confirm) return setConfirm(true); act('Livro excluído', { t: 'del', list: 'books', id: book.id }); onClose() }}>{confirm ? 'Confirmar exclusão' : 'Excluir'}</button>}
      </form>
    </Dialog>
  )
}
