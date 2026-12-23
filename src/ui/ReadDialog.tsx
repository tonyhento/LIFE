import { useState, type FormEvent } from 'react'
import { completion } from '../data/actions'
import { booksOf, pagesIn, readDay, readText } from '../data/areas'
import type { DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { Dialog } from './kit'

const LAST = 'life:ultimo-livro'
const last = () => { try { return localStorage.getItem(LAST) } catch { return null } }

/** Com mais de um livro aberto, marcar a leitura pergunta qual foi. Vem escolhido o último usado neste aparelho. */
export function ReadDialog({ item, day, done, onClose }: { item: DayItem; day: string; done: boolean; onClose(): void }) {
  const { state, act } = useLife()
  const books = booksOf(state, day, done)
  const [bookId, setBook] = useState(() => (books.find((b) => b.id === last()) ?? books[0]).id)
  const [text, setText] = useState(String(pagesIn(item.title, item.area)))
  const [error, setError] = useState('')
  function save(e: FormEvent) {
    e.preventDefault()
    const pages = Number(text)
    if (!Number.isInteger(pages) || pages < 1 || pages > 2000) return setError('Quantas páginas? Digite um número.')
    const read = { bookId, pages }
    try { localStorage.setItem(LAST, bookId) } catch { /* só não lembra a escolha */ }
    act(readText(readDay(state, read, day, done), done), ...completion(state, item, day, done, read))
    onClose()
  }
  const title = done ? 'Qual livro você leu?' : 'De qual livro tirar as páginas?'
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <div className="bookpick" role="radiogroup" aria-label="Livro">
          {books.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={b.id === bookId} aria-label={b.title} className="pill" onClick={() => setBook(b.id)}>
              <span>{b.title}</span><small>página {b.page}{b.pages && ` de ${b.pages}`}</small>
            </button>
          ))}
        </div>
        <label className="field">{done ? 'Páginas lidas' : 'Páginas a tirar'}<input className="input num" inputMode="numeric" maxLength={4} value={text} onChange={(e) => setText(e.target.value.trim())} autoComplete="off" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">{done ? 'Marcar leitura' : 'Desmarcar leitura'}</button>
      </form>
    </Dialog>
  )
}
