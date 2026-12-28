import { useState, type FormEvent } from 'react'
import { isHabitDay, type DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey, type Habit } from '../data/types'
import { longDate } from '../lib/dates'
import { Dialog } from './kit'

// oxlint-disable-next-line react/only-export-components
export const REASONS = ['Sem tempo', 'Doente', 'Viagem', 'Descanso']

/** Um hábito num dia que passou em branco ou foi pulado: dizer que fez, justificar ou limpar. */
export function HabitDayDialog({ item, habit, day, onDone, onClose }: { item: DayItem; habit: Habit; day: string; onDone(): void; onClose(): void }) {
  const { state, act, today } = useLife()
  const key = logKey(habit.id, day)
  const skipped = state.logs[key] === 'pulado'
  const [note, setNote] = useState(state.reasons[key] ?? '')
  const log = (text: string, status: 'pulado' | null) => { act(text, { t: 'log', habitId: habit.id, day, status, note: status && note.trim() ? note.trim() : null }); onClose() }
  function save(e: FormEvent) { e.preventDefault(); log(note.trim() ? 'Pulado, com o motivo' : 'Pulado. Não conta como falha', 'pulado') }
  return (
    <Dialog label={item.title} onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <p className="muted">{day === today ? 'Hoje' : longDate(day)} · {skipped ? 'pulado' : 'em aberto'}</p>
        <button type="button" className="btn pri" onClick={onDone}>Eu fiz</button>
        <label className="field">Motivo de ter pulado (opcional)<input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Cheguei tarde do trabalho" autoComplete="off" /></label>
        <div className="pills" role="group" aria-label="Motivos comuns">{REASONS.map((r) => <button key={r} type="button" className="pill" aria-pressed={note === r} onClick={() => setNote(note === r ? '' : r)}>{r}</button>)}</div>
        <button className="btn">{skipped ? 'Salvar motivo' : 'Marcar como pulado'}</button>
        {skipped && <button type="button" className="btn quiet" onClick={() => log('Não está mais pulado', null)}>{isHabitDay(habit, day) ? 'Deixar em aberto' : 'Tirar deste dia'}</button>}
      </form>
    </Dialog>
  )
}
