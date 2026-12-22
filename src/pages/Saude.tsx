import { useState } from 'react'
import { activeWorkouts, dayLog, formatKm, formatPace, formatTime, mealsDone, nights, sortedRuns, trainingWeek, workoutLog, workoutOf } from '../data/areas'
import { markExercises } from '../data/actions'
import { useLife } from '../data/LifeProvider'
import type { Workout } from '../data/types'
import { formatMinutes, monthName, shortDate } from '../lib/dates'
import { ExerciseName } from '../ui/ExerciseName'
import { useHealth } from '../ui/Health'
import { Nights } from '../ui/Nights'
import { Check, Icon, Ring } from '../ui/kit'
import { Water } from '../ui/Water'
import { WorkoutDialog } from '../ui/WorkoutDialog'
import { usePageMenu } from '../ui/PageMenu'
import { Header } from './Header'

const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function Saude() {
  const { state, today, act } = useLife()
  const { settings } = state
  const ml = state.water[today] ?? 0
  const health = useHealth()
  const [workout, setWorkout] = useState<{ w: Workout | null } | null>(null)
  usePageMenu({ title: 'Saúde', actions: [
    { label: '+250 ml de água', run: () => act('+250 ml de água', { t: 'water', day: today, ml: Math.min(20000, ml + 250) }) },
    { label: 'Anotar corrida', run: () => health.run() }, { label: 'Novo treino', run: () => setWorkout({ w: null }) },
  ] })
  const log = dayLog(state, today)
  return (
    <>
      <Header title="Saúde" sub="Água, sono, treinos, corridas e refeições" />
      {/* duas colunas iguais; os dois quadros da mesma linha têm a mesma altura */}
      <div className="pairs">
        <Water />
        <Sleep />
        <Training open={setWorkout} />
        <section className="card">
          <div className="cardhead"><h2 className="dothead">Refeições de hoje</h2>{settings.meals.length > 0 && <span className="muted">{mealsDone(state, today)} de {settings.meals.length}</span>}</div>
          {settings.meals.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Escolha suas refeições em Perfil.</p>
            : <ul style={{ marginTop: 6 }}>{settings.meals.map((m) => {
              const on = log.meals.includes(m)
              return <li className="row" data-s={on ? 'feito' : undefined} key={m}><Check on={on} label={m} onToggle={() => act(null, { t: 'day', day: today, patch: { meals: on ? log.meals.filter((x) => x !== m) : [...log.meals, m] } })} /><span className="grow"><span>{m}</span></span></li>
            })}</ul>}
        </section>
        <Runs />
      </div>
      {workout && <WorkoutDialog workout={workout.w} onClose={() => setWorkout(null)} />}
    </>
  )
}

function Runs() {
  const { state, today } = useLife()
  const health = useHealth()
  const runs = sortedRuns(state)
  const month = runs.filter((r) => r.day.slice(0, 7) === today.slice(0, 7)).reduce((a, r) => a + r.meters, 0)
  return (
    <section className="card">
      <div className="cardhead"><h2 className="dothead">Corridas</h2>{month > 0 && <span className="muted">{formatKm(month)} em {monthName(today)}</span>}</div>
      {runs.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Anote a distância e o tempo. As metas de corrida andam sozinhas.</p>
        : <ul style={{ marginTop: 6 }}>{runs.slice(0, 4).map((r) => (
          <li className="row" key={r.id}><button type="button" className="grow" onClick={() => health.run(r)} aria-label={`Editar corrida de ${shortDate(r.day)}`}><span style={{ fontWeight: 600 }}>{formatKm(r.meters)}{r.seconds ? ` em ${formatTime(r.seconds)}` : ''}</span>
            <small>{[r.day === today ? 'hoje' : shortDate(r.day), formatPace(r)].filter(Boolean).join(' · ')}</small></button></li>
        ))}</ul>}
      <button type="button" className="btn end" onClick={() => health.run()}><Icon name="mais" />&nbsp;Anotar corrida</button>
    </section>
  )
}

function Sleep() {
  const { state, today, act } = useLife()
  const minutes = dayLog(state, today).sleep
  const slept = nights(state, today).flatMap((n) => (n.minutes === null ? [] : [n.minutes]))
  const set = (n: number | null) => act(null, { t: 'day', day: today, patch: { sleep: n === null ? null : Math.min(1440, Math.max(0, n)) } })
  return (
    <section className="card">
      <div className="cardhead"><h2 className="dothead">Sono</h2>{slept.length > 0 && <span className="muted">média {formatMinutes(Math.round(slept.reduce((a, b) => a + b, 0) / slept.length))}</span>}</div>
      <div className="stepper" style={{ margin: '10px 0 18px' }}>
        {minutes === null ? <button type="button" className="btn" onClick={() => set(state.settings.sleepGoal)}>Anotar sono</button> : <>
          <button type="button" className="btn" aria-label="15 minutos a menos" onClick={() => set(minutes - 15)}><Icon name="menos" /></button>
          <span className="num" aria-live="polite">{formatMinutes(minutes)}</span>
          <button type="button" className="btn" aria-label="15 minutos a mais" onClick={() => set(minutes + 15)}><Icon name="mais" /></button>
          <button type="button" className="btn quiet" style={{ marginLeft: 'auto' }} onClick={() => set(null)}>Limpar</button></>}
      </div>
      <div className="end"><Nights /></div>
    </section>
  )
}

function Training({ open }: { open(o: { w: Workout | null }): void }) {
  const { state, today, act } = useLife()
  const [picked, setPicked] = useState<string | null>(null)
  const list = activeWorkouts(state)
  const w = list.find((x) => x.id === picked) ?? workoutOf(state, today)
  const week = trainingWeek(state, today)
  const archived = state.workouts.filter((x) => x.archived)
  function toggle(x: Workout, exercise: string) {
    const before = workoutLog(state, x, today)?.done ?? []
    const done = before.includes(exercise) ? before.filter((e) => e !== exercise) : [...before, exercise]
    act(x.exercises.every((e) => done.includes(e)) ? (x.habitId ? 'Treino concluído. Hábito marcado' : 'Treino concluído') : null, ...markExercises(state, x, today, done))
  }
  return (
    <>
      <section className="card">
        {!w ? <><h2 className="dothead">Treino de hoje</h2><p className="muted" style={{ marginTop: 6 }}>Monte um treino com os exercícios. No dia, é só marcar o que fez.</p></> : <>
          <div className="cardhead"><h2 className="dothead">{w.name}</h2><button type="button" className="btn quiet" aria-label={`Editar ${w.name}`} onClick={() => open({ w })}>Editar</button></div>
          <ul style={{ marginTop: 6 }}>{w.exercises.map((e) => {
            const on = workoutLog(state, w, today)?.done.includes(e) ?? false
            return <li className="row" data-s={on ? 'feito' : undefined} key={e}><Check on={on} label={e} onToggle={() => toggle(w, e)} /><ExerciseName text={e} /></li>
          })}</ul>
        </>}
      </section>
      <section className="card">
        <h2 className="dothead">Treinos</h2>
        <div className="overall">
          <Ring ratio={week.planned ? week.done / week.planned : 0} color="var(--verde)" size={104} font={22} />
          <div><p className="num" style={{ fontSize: 28 }}>{week.done}/{week.planned}</p><p className="muted">treinos na semana</p></div>
        </div>
        <div style={{ marginInline: -8 }}>{list.map((x) => (
          <button key={x.id} type="button" className="nav" aria-current={x.id === w?.id ? 'page' : undefined} onClick={() => setPicked(x.id)}><span>{x.name}</span>
            <span style={{ fontSize: 13 }}>{workoutLog(state, x, today)?.completed ? 'feito hoje' : [1, 2, 3, 4, 5, 6, 0].filter((d) => x.days.includes(d)).map((d) => SHORT[d]).join(', ')}</span></button>
        ))}</div>
        {archived.length > 0 && <ul style={{ marginTop: 14 }}>{archived.map((x) => <li className="row" key={x.id}><span className="grow">{x.name}<small>arquivado</small></span><button type="button" className="btn quiet" onClick={() => act('De volta à lista', { t: 'set', list: 'workouts', id: x.id, patch: { archived: false } })}>Reativar</button></li>)}</ul>}
        <button type="button" className="btn end" onClick={() => open({ w: null })}><Icon name="mais" />&nbsp;Novo treino</button>
      </section>
    </>
  )
}
