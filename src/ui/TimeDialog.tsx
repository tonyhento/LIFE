import { useState, type FormEvent } from 'react'
import type { DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey } from '../data/types'
import { relativeDay } from '../lib/dates'
import { Dialog } from './kit'

/** Horário só deste dia. O padrão do hábito não muda. */
export function TimeDialog({ item, day, onEdit, onClose }: { item: DayItem; day: string; onEdit(): void; onClose(): void }) {
  const { state, act, today } = useLife()
  const [time, setTime] = useState(item.time ?? '')
  const [error, setError] = useState('')
  const { source } = item
  const usual = source.kind === 'habit' ? source.habit.time : null
  const changed = source.kind === 'habit' && !!state.times[logKey(source.habit.id, day)]
  const when = relativeDay(day, today).toLowerCase()
  function save(e: FormEvent) {
    e.preventDefault()
    if (source.kind === 'task') act(time ? `Horário: ${time}` : 'Sem horário', { t: 'task.set', id: source.task.id, patch: { dueTime: time || null } })
    else if (!time) return setError('Escolha um horário.')
    else if (time !== item.time) act(`Horário de ${when}: ${time}`, { t: 'time', habitId: source.habit.id, day, time: time === usual ? null : time })
    onClose()
  }
  return (
    <Dialog label={`Horário de ${item.title}`} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Horário de {when}<input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} autoFocus /></label>
        {source.kind === 'habit' && <p className="muted">Vale só para {when}. {usual ? `Nos outros dias continua às ${usual}.` : 'Nos outros dias continua sem horário.'}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
        {changed && source.kind === 'habit' && <button type="button" className="btn" onClick={() => { act('De volta ao horário padrão', { t: 'time', habitId: source.habit.id, day, time: null }); onClose() }}>{usual ? `Voltar para ${usual}` : 'Tirar o horário'}</button>}
        <button type="button" className="btn quiet" onClick={onEdit}>{source.kind === 'habit' ? 'Mudar em todos os dias' : 'Editar tarefa'}</button>
      </form>
    </Dialog>
  )
}
