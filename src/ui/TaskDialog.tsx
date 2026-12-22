import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import type { Area, Task } from '../data/types'
import { formatMinutes } from '../lib/dates'
import { AreaPills, Dialog, DURATIONS } from './kit'

export function TaskDialog({ task, day, onClose }: { task: Task | null; day: string; onClose(): void }) {
  const { act } = useLife()
  const [title, setTitle] = useState(task?.title ?? '')
  const [dueOn, setDueOn] = useState(task ? (task.dueOn ?? '') : day)
  const [time, setTime] = useState(task?.dueTime ?? '')
  const [duration, setDuration] = useState(task?.duration ? String(task.duration) : '')
  const [area, setArea] = useState<Area>(task?.area ?? 'pessoal')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [error, setError] = useState('')
  const custom = duration && !DURATIONS.includes(Number(duration)) ? [Number(duration)] : []

  function save(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return setError('Dê um nome para a tarefa.')
    if (time && !dueOn) return setError('Para ter horário, a tarefa precisa de um dia.')
    const fields = {
      title: title.trim(), dueOn: dueOn || null, dueTime: time || null, duration: duration ? Number(duration) : null, area, notes: notes.trim() || null,
    }
    if (task) act('Tarefa salva', { t: 'task.set', id: task.id, patch: fields })
    else act('Tarefa criada', { t: 'task.add', task: newTask(fields) })
    onClose()
  }
  return (
    <Dialog label={task ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2>{task ? 'Editar tarefa' : 'Nova tarefa'}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Nome<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} autoFocus={!task} /></label>
        <div className="two">
          <label className="field">Dia<input className="input" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
          <label className="field">Horário<input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        <label className="field">Duração
          <select className="input" value={duration} onChange={(e) => setDuration(e.target.value)}>
            <option value="">Sem duração</option>
            {[...custom, ...DURATIONS].map((d) => <option key={d} value={d}>{formatMinutes(d)}</option>)}
          </select>
        </label>
        <AreaPills value={area} onChange={setArea} />
        <label className="field">Observações<textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="btn pri">Salvar</button>
          {task && <button type="button" className="btn danger" onClick={() => { act('Tarefa excluída', { t: 'task.del', id: task.id }); onClose() }}>Excluir</button>}
        </div>
      </form>
    </Dialog>
  )
}
