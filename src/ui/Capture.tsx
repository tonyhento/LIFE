import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { formatKm, formatTime, reading, turnPages } from '../data/areas'
import { capture } from '../data/capture'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { logRun } from '../data/actions'
import { areaLabel } from '../data/types'
import { formatMinutes, relativeDay } from '../lib/dates'
import { runToast } from './Health'
import { LAUNCH, type LaunchStart } from './LaunchDialog'

/** Campo único: entende uma linha e mostra para onde ela vai ANTES de salvar. */
export function Capture({ onDone, sheet }: { onDone?(): void; sheet?: boolean }) {
  const life = useLife()
  const [text, setText] = useState('')
  const navigate = useNavigate()
  const got = capture(text, life.today)
  const book = reading(life.state)[0]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!got) return
    if (got.kind === 'water') {
      const ml = Math.min(20000, (life.state.water[life.today] ?? 0) + got.ml)
      life.act(`+${got.ml} ml de água`, { t: 'water', day: life.today, ml })
    } else if (got.kind === 'sleep') {
      life.act('Sono anotado', { t: 'day', day: life.today, patch: { sleep: got.minutes } })
    } else if (got.kind === 'pages') {
      if (!book) return
      const patch = turnPages(book, got.n, life.today)
      life.act(patch.status ? 'Livro concluído' : `+${got.n} páginas`, { t: 'set', list: 'books', id: book.id, patch })
    } else if (got.kind === 'run') {
      const run = { day: life.today, meters: got.meters, seconds: got.seconds }
      const changes = logRun(life.state, run)
      life.act(runToast(life.state, life.today, run, changes), ...changes)
    } else if (got.kind === 'money') {
      const launch: LaunchStart = { kind: got.launch, value: got.value, text: got.text, category: got.category }
      void navigate('/dinheiro', { state: { launch } })
    } else {
      life.act(`Anotado para ${relativeDay(got.day, life.today).toLowerCase()}`, {
        t: 'task.add', task: newTask({ title: got.title, dueOn: got.day, dueTime: got.time, duration: got.duration, area: got.area, health: got.health, amount: got.amount }),
      })
    }
    setText('')
    onDone?.()
  }
  const preview = !got
    ? sheet ? 'Escreva do seu jeito. O LIFE descobre a área.' : ''
    : got.kind === 'water'
      ? `Saúde: +${got.ml} ml de água hoje`
      : got.kind === 'sleep' ? `Saúde: ${formatMinutes(got.minutes)} de sono na última noite`
      : got.kind === 'pages' ? (book ? `Leituras: +${got.n} páginas em ${book.title}` : 'Leituras: comece um livro para anotar páginas')
      : got.kind === 'run' ? `Saúde: corrida de ${formatKm(got.meters)}${got.seconds ? ` em ${formatTime(got.seconds)}` : ''}, feita hoje`
      : got.kind === 'money' ? `Dinheiro: ${LAUNCH[got.launch].toLowerCase()} de R$ ${got.value}. Abre para conferir`
      : [got.title, relativeDay(got.day, life.today), got.time && `às ${got.time}`, got.duration && formatMinutes(got.duration), areaLabel(got.area)].filter(Boolean).join(' · ')
  return (
    <form className={sheet ? 'capture' : 'capture desk'} onSubmit={submit}>
      <div>
        <input className="input" aria-label="Anotar" value={text} onChange={(e) => setText(e.target.value)} autoFocus={sheet} enterKeyHint="done"
          placeholder={sheet ? 'dentista amanhã 15h' : 'Anote qualquer coisa: dentista amanhã 15h, mercado 45,90, água, li 12'} maxLength={200} autoComplete="off" />
        <button className="btn pri" disabled={!got}>Anotar</button>
      </div>
      {(sheet || got) && <p className="muted" aria-live="polite" style={{ minHeight: 20 }}>{preview}</p>}
      {sheet && (
        <div className="pills">
          {['água', 'treino 18h30', 'corrida 2km 20min', 'mercado 45,90', 'li 12', 'dormi 7h30'].map((s) => <button key={s} type="button" className="pill" onClick={() => setText(s)}>{s}</button>)}
        </div>
      )}
    </form>
  )
}
