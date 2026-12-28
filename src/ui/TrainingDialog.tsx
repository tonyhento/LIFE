import { useState } from 'react'
import { markExercises, workoutFor } from '../data/actions'
import { activeWorkouts, workoutLog, workoutOf } from '../data/areas'
import { taskItem, type DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import type { Workout } from '../data/types'
import { addDays, relativeDay } from '../lib/dates'
import { ExerciseName } from './ExerciseName'
import { REASONS } from './HabitDayDialog'
import { Bar, Check, Dialog, Icon, Tiles } from './kit'
import { WorkoutDialog } from './WorkoutDialog'

/** Exercícios do dia de uma tarefa ou hábito de treino. */
export function TrainingDialog({ item: opened, day, onTime, onClose }: { item: DayItem; day: string; onTime(): void; onClose(): void }) {
  const { state, act, today } = useLife()
  const [skipping, setSkipping] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [form, setForm] = useState<{ w: Workout | null } | null>(null)
  // a tarefa muda enquanto a janela está aberta (concluir, ligar ao treino): usa sempre a atual
  const src = opened.source
  const task = src.kind === 'task' ? state.tasks.find((t) => t.id === src.task.id) : undefined
  const item = task ? taskItem(task) : opened
  const list = activeWorkouts(state)
  const w = list.find((x) => x.id === picked) ?? workoutFor(state, item, day) ?? workoutOf(state, day)
  const done = w ? workoutLog(state, w, day)?.done ?? [] : []
  const count = w ? w.exercises.filter((e) => done.includes(e)).length : 0
  const all = !!w && count === w.exercises.length
  const mark = (x: Workout, next: string[]) => act(x.exercises.every((e) => next.includes(e)) ? 'Treino concluído' : null, ...markExercises(state, x, day, next, item))
  function skip(note: string | null) {
    if (src.kind === 'habit') act(note ? `Treino pulado: ${note.toLowerCase()}. Não conta como falha` : 'Treino pulado. Não conta como falha', { t: 'log', habitId: src.habit.id, day, status: 'pulado', note })
    onClose()
  }
  function back() { if (src.kind === 'habit') act('De volta ao dia', { t: 'log', habitId: src.habit.id, day, status: null }); onClose() }
  function later() {
    const next = addDays(day < today ? today : day, 1)
    if (task) act(`Foi para ${relativeDay(next, today).toLowerCase()}`, { t: 'task.set', id: task.id, patch: { dueOn: next, postponed: task.postponed + 1 } })
    onClose()
  }
  return (
    <Dialog label={item.title} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.title}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        {!w ? (
          <>
            <p className="muted">Você ainda não montou um treino. Escreva os exercícios uma vez e escolha os dias; depois é só marcar o que fez.</p>
            <button type="button" className="btn pri" onClick={() => setForm({ w: null })}><Icon name="mais" />&nbsp;Montar treino</button>
          </>
        ) : (
          <>
            {list.length > 1 && <Tiles label="Treino de hoje" options={list.map((x) => ({ value: x.id, label: x.name }))} value={w.id} onChange={setPicked} />}
            <div>
              <div className="cardhead"><b>{w.name}</b><span className="muted">{count} de {w.exercises.length}</span></div>
              <div style={{ margin: '10px 0 6px' }}><Bar ratio={count / w.exercises.length} color="var(--verde)" /></div>
              <ul>{w.exercises.map((e) => {
                const on = done.includes(e)
                return <li className="row" data-s={on ? 'feito' : undefined} key={e}><Check on={on} label={e} onToggle={() => mark(w, on ? done.filter((x) => x !== e) : [...done, e])} /><ExerciseName text={e} /></li>
              })}</ul>
            </div>
            {all ? <button type="button" className="btn pri" onClick={onClose}>Pronto</button> : <button type="button" className="btn pri" onClick={() => { mark(w, w.exercises); onClose() }}>Marcar todos e concluir</button>}
          </>
        )}
        {skipping ? (
          <div className="skip" role="group" aria-label="Pular treino">
            <div className="cardhead"><b>Por que vai pular?</b><button type="button" className="btn quiet" onClick={() => setSkipping(false)}>Voltar</button></div>
            <div className="skipgrid">{REASONS.map((r) => <button key={r} type="button" className="btn" onClick={() => skip(r)}>{r}</button>)}</div>
            <button type="button" className="btn" onClick={() => skip(null)}>Pular sem motivo</button>
          </div>
        ) : (
          <div className="skipgrid">
            {item.status === 'pulado' ? <button type="button" className="btn" onClick={back}>Voltar para o dia</button>
              : item.status === 'feito' ? null
              : task ? <button type="button" className="btn" onClick={later}>Passar para amanhã</button>
              : <button type="button" className="btn" onClick={() => setSkipping(true)}>Pular treino</button>}
            <button type="button" className="btn" onClick={onTime}>{item.time ? `Mudar horário (${item.time})` : 'Definir horário'}</button>
            {w && <button type="button" className="btn" onClick={() => setForm({ w })}>Editar exercícios</button>}
            {w && <button type="button" className="btn" onClick={() => setForm({ w: null })}>Novo treino</button>}
          </div>
        )}
        {form && <WorkoutDialog workout={form.w} onClose={() => setForm(null)} />}
      </div>
    </Dialog>
  )
}
