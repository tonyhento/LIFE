import { useState, type FormEvent } from 'react'
import { activeWorkouts } from '../data/areas'
import { guessArea, guessHealth } from '../data/capture'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { HEALTH_AREA, HEALTH_LABEL, type Area, type Health, type Task } from '../data/types'
import { formatMinutes } from '../lib/dates'
import { readNumber } from '../lib/number'
import { AreaPicker } from './AreaPicker'
import { Dialog, DURATIONS, Pills, Tiles } from './kit'

const HINT: Record<Health, string> = {
  agua: 'Ao concluir, soma na água do dia.', treino: 'Ao concluir, conta como treino feito.',
  corrida: 'Ao concluir, você anota a distância e o tempo, e as metas de corrida andam sozinhas.', sono: 'Ao concluir, você anota quanto dormiu.',
}
const KINDS: Health[] = ['agua', 'treino', 'corrida', 'sono']
/** Nome usado quando você escolhe o tipo e não escreve nada. */
const TITLE: Record<Health, string> = { agua: 'Beber água', treino: 'Treinar', corrida: 'Correr', sono: 'Anotar o sono' }

export function TaskDialog({ task, day, onClose }: { task: Task | null; day: string; onClose(): void }) {
  const { act, state } = useLife()
  const [title, setTitle] = useState(task?.title ?? '')
  const [dueOn, setDueOn] = useState(task ? (task.dueOn ?? '') : day)
  const [time, setTime] = useState(task?.dueTime ?? '')
  const [duration, setDuration] = useState(task?.duration ? String(task.duration) : '')
  // enquanto você não escolher, a área e o tipo seguem o nome ("Correr 5 km" já cai em Saúde, Corrida)
  const [pickedArea, setArea] = useState<Area | null>(task ? (task.area ?? 'pessoal') : null)
  const [picked, setKind] = useState<Health | 'outro' | null>(task ? (task.health ?? 'outro') : null)
  const guess = guessHealth(title)
  const kind = picked ?? guess.health ?? 'outro'
  const area = pickedArea ?? (guess.health ? HEALTH_AREA : guessArea(title))
  const health = area === HEALTH_AREA && kind !== 'outro' ? kind : null
  const [ml, setMl] = useState<number | null>(task?.health === 'agua' ? task.amount : null)
  const [km, setKm] = useState<string | null>(task?.health === 'corrida' && task.amount ? String(task.amount / 1000).replace('.', ',') : task ? '' : null)
  const [workoutId, setWorkout] = useState(task?.workoutId ?? '')
  const workouts = activeWorkouts(state)
  const guessed = guess.health === health ? guess.amount : null
  const water = ml ?? guessed ?? 250
  const kmText = km ?? (guessed ? String(guessed / 1000).replace('.', ',') : '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [error, setError] = useState('')
  const custom = duration && !DURATIONS.includes(Number(duration)) ? [Number(duration)] : []

  function save(e: FormEvent) {
    e.preventDefault()
    const name = title.trim() || (health ? TITLE[health] : '')
    if (!name) return setError('Dê um nome para a tarefa.')
    if (time && !dueOn) return setError('Para ter horário, a tarefa precisa de um dia.')
    const meters = Math.round((readNumber(kmText) ?? 0) * 1000)
    if (health === 'corrida' && kmText.trim() && !(meters >= 1 && meters <= 1_000_000)) return setError('Confira os quilômetros.')
    const fields = {
      health, amount: health === 'agua' ? water : health === 'corrida' ? meters || null : null, workoutId: health === 'treino' && workoutId ? workoutId : null,
      title: name, dueOn: dueOn || null, dueTime: time || null, duration: duration ? Number(duration) : null, area, notes: notes.trim() || null,
    }
    if (task) act('Tarefa salva', { t: 'task.set', id: task.id, patch: fields })
    else act('Tarefa criada', { t: 'task.add', task: newTask(fields) })
    onClose()
  }
  return (
    <Dialog label={task ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2>{task ? 'Editar tarefa' : 'Nova tarefa'}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Nome<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={health ? TITLE[health] : undefined} autoFocus={!task} /></label>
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
        {task?.doneAt && task.health ? <p className="muted">{HEALTH_LABEL[task.health]} já registrada em Saúde. Para mudar o tipo ou a quantidade, reabra a tarefa.</p> : <>
          <AreaPicker value={area} onChange={setArea} />
          {area === HEALTH_AREA && <Tiles<Health | 'outro'> label="O que é" options={[...KINDS.map((k) => ({ value: k, label: HEALTH_LABEL[k] })), { value: 'outro', label: 'Outra coisa' }]} value={kind} onChange={(k) => { setArea(HEALTH_AREA); setKind(k) }} />}
          {health === 'agua' && <Pills<number> label="Quanto" options={[...new Set([250, 500, 750, 1000, water])].sort((a, b) => a - b).map((n) => ({ value: n, label: n < 1000 ? `${n} ml` : `${(n / 1000).toLocaleString('pt-BR')} L` }))} value={water} onChange={setMl} />}
          {health === 'corrida' && <label className="field">Quantos km você quer correr (opcional)<input className="input num" inputMode="decimal" autoComplete="off" value={kmText} onChange={(e) => setKm(e.target.value)} placeholder="2" /></label>}
          {health === 'treino' && workouts.length > 0 && <Tiles label="Qual treino" options={[{ value: '', label: 'Nenhum' }, ...workouts.map((w) => ({ value: w.id, label: w.name }))]} value={workoutId} onChange={setWorkout} />}
          {health && <p className="muted">{HINT[health]}</p>}
        </>}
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
