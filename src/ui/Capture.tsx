import { useState, type FormEvent } from 'react'
import { capture } from '../data/capture'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { AREA_LABEL } from '../data/types'
import { formatMinutes, relativeDay } from '../lib/dates'

/** Campo único: entende uma linha e mostra para onde ela vai ANTES de salvar. */
export function Capture({ onDone, sheet }: { onDone?(): void; sheet?: boolean }) {
  const life = useLife()
  const [text, setText] = useState('')
  const got = capture(text, life.today)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!got) return
    if (got.kind === 'water') {
      const ml = Math.min(20000, (life.state.water[life.today] ?? 0) + got.ml)
      life.act(`+${got.ml} ml de água`, { t: 'water', day: life.today, ml })
    } else {
      life.act(`Anotado para ${relativeDay(got.day, life.today).toLowerCase()}`, {
        t: 'task.add', task: newTask({ title: got.title, dueOn: got.day, dueTime: got.time, duration: got.duration, area: got.area }),
      })
    }
    setText('')
    onDone?.()
  }
  const preview = !got
    ? sheet ? 'Escreva do seu jeito. O LIFE entende dia, horário e duração.' : ''
    : got.kind === 'water'
      ? `Água: +${got.ml} ml hoje`
      : [got.title, relativeDay(got.day, life.today), got.time && `às ${got.time}`, got.duration && formatMinutes(got.duration), AREA_LABEL[got.area]].filter(Boolean).join(' · ')
  return (
    <form className={sheet ? 'capture' : 'capture desk'} onSubmit={submit}>
      <div>
        <input className="input" aria-label="Anotar" value={text} onChange={(e) => setText(e.target.value)} autoFocus={sheet} enterKeyHint="done"
          placeholder={sheet ? 'dentista amanhã 15h' : 'Anote qualquer coisa: dentista amanhã 15h, serviço 8h às 12h, água'} maxLength={200} autoComplete="off" />
        <button className="btn pri" disabled={!got}>Anotar</button>
      </div>
      {(sheet || got) && <p className="muted" aria-live="polite" style={{ minHeight: 20 }}>{preview}</p>}
      {sheet && (
        <div className="pills">
          {['água', 'treino 18h30', 'serviço 8h às 12h', 'mercado sábado'].map((s) => <button key={s} type="button" className="pill" onClick={() => setText(s)}>{s}</button>)}
        </div>
      )}
    </form>
  )
}
