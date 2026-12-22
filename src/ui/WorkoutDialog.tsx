import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { newWorkout } from '../data/make'
import type { Workout } from '../data/types'
import { DAYS } from './HabitDialog'
import { Dialog, Tiles } from './kit'

export function WorkoutDialog({ workout, onClose }: { workout: Workout | null; onClose(): void }) {
  const { act, state } = useLife()
  const [name, setName] = useState(workout?.name ?? '')
  const [text, setText] = useState(workout?.exercises.join('\n') ?? '')
  const [days, setDays] = useState<number[]>(workout?.days ?? [])
  const [habitId, setHabit] = useState(workout?.habitId ?? '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const gym = state.habits.filter((h) => h.health === 'treino' && !h.archived)
  const habits = state.habits.filter((h) => h.kind === 'habito' && !h.archived && (h.health !== 'treino' || h.id === workout?.habitId))
  function save(e: FormEvent) {
    e.preventDefault()
    const exercises = [...new Set(text.split('\n').map((x) => x.trim().slice(0, 80)).filter(Boolean))]
    if (!name.trim()) return setError('Dê um nome para o treino.')
    if (!exercises.length) return setError('Escreva pelo menos um exercício.')
    if (exercises.length > 40) return setError('Use até 40 exercícios por treino.')
    const fields = { name: name.trim(), exercises, days, habitId: habitId || null }
    if (workout) act('Treino salvo', { t: 'set', list: 'workouts', id: workout.id, patch: fields })
    else act('Treino criado', { t: 'add', list: 'workouts', item: newWorkout({ ...fields, position: state.workouts.length }) })
    onClose()
  }
  const label = workout ? 'Editar treino' : 'Novo treino'
  return (
    <Dialog label={label} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2>{label}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Nome<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Costas e bíceps" autoFocus={!workout} /></label>
        <label className="field">Exercícios, um por linha<textarea className="input" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Puxada alta\nRemada curvada\nRosca direta'} /></label>
        <div className="field"><span aria-hidden="true">Dias (opcional)</span>
          <div className="pills" role="group" aria-label="Dias">{DAYS.map(([d, l]) => <button key={d} type="button" className="pill" aria-pressed={days.includes(d)} onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())}>{l}</button>)}</div></div>
        {gym.length > 0 && <p className="muted">Concluir este treino já marca: {gym.map((h) => h.name).join(', ')}.</p>}
        {habits.length > 0 && <div><Tiles label={gym.length ? 'Marcar também outro hábito' : 'Ao concluir, marcar o hábito'} options={[{ value: '', label: 'Nenhum' }, ...habits.map((h) => ({ value: h.id, label: h.name }))]} value={habitId} onChange={setHabit} /></div>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
        {workout && (
          <div className="actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn quiet" onClick={() => { act('Treino arquivado', { t: 'set', list: 'workouts', id: workout.id, patch: { archived: true } }); onClose() }}>Arquivar</button>
            <button type="button" className="btn quiet danger" onClick={() => { if (!confirm) return setConfirm(true); act('Treino excluído', { t: 'del', list: 'workouts', id: workout.id }); onClose() }}>{confirm ? 'Confirmar exclusão' : 'Excluir'}</button>
          </div>
        )}
      </form>
    </Dialog>
  )
}
