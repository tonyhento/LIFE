import { useState } from 'react'
import { activeWorkouts, dayLog, formatKm, formatPace, formatTime, mealsDone, nights, sortedRuns, trainingWeek, workoutLog, workoutOf } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { logKey, type Change, type Workout } from '../data/types'
import { dayName, formatMinutes, monthName, shortDate } from '../lib/dates'
import { useHealth } from '../ui/Health'
import { Check, Icon, Ring } from '../ui/kit'
import { liters, Water } from '../ui/Water'
import { WorkoutDialog } from '../ui/WorkoutDialog'
import { Header } from './Header'

const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function Saude() {
  const { state, today, act } = useLife()
  const { settings } = state
  const ml = state.water[today] ?? 0
  const log = dayLog(state, today)
  const week = trainingWeek(state, today)
  const meals = mealsDone(state, today)
  const rings = [
    { t: 'Água', s: `${liters(ml)} de ${liters(settings.water)}`, r: ml / settings.water, c: 'var(--agua)' },
    { t: 'Sono', s: log.sleep === null ? 'não anotado' : `${formatMinutes(log.sleep)} de ${formatMinutes(settings.sleepGoal)}`, r: (log.sleep ?? 0) / settings.sleepGoal, c: 'var(--lilas)' },
    { t: 'Treinos', s: week.planned ? `${week.done} de ${week.planned} na semana` : 'monte o primeiro', r: week.planned ? week.done / week.planned : 0, c: 'var(--verde)' },
    { t: 'Refeições', s: settings.meals.length ? `${meals} de ${settings.meals.length} hoje` : 'nenhuma na lista', r: settings.meals.length ? meals / settings.meals.length : 0, c: 'var(--sol)' },
  ]
  return (
    <>
      <Header title="Saúde" sub="Água, sono, treinos, corridas e refeições" />
      <div className="rings">{rings.map((x) => <div key={x.t} className="card ringcard"><Ring ratio={x.r} color={x.c} size={84} font={18} /><span><b>{x.t}</b><span className="muted">{x.s}</span></span></div>)}</div>
      <div className="half"><Water /><Sleep /></div>
      <Training />
      <div className="half">
        <Runs />
        <section className="card">
          <h2>Refeições de hoje</h2>
          {settings.meals.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Escolha suas refeições em Perfil.</p>
            : <ul style={{ marginTop: 6 }}>{settings.meals.map((m) => {
              const on = log.meals.includes(m)
              return <li className="row" data-s={on ? 'feito' : undefined} key={m}><Check on={on} label={m} onToggle={() => act(null, { t: 'day', day: today, patch: { meals: on ? log.meals.filter((x) => x !== m) : [...log.meals, m] } })} /><span className="grow"><span>{m}</span></span></li>
            })}</ul>}
        </section>
      </div>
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
      <div className="cardhead"><h2>Corridas</h2>{month > 0 && <span className="muted">{formatKm(month)} em {monthName(today)}</span>}</div>
      {runs.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Anote a distância e o tempo. As metas de corrida andam sozinhas.</p>
        : <ul style={{ marginTop: 6 }}>{runs.slice(0, 5).map((r) => (
          <li className="row" key={r.id}><button type="button" className="grow" onClick={() => health.run(r)} aria-label={`Editar corrida de ${shortDate(r.day)}`}><span style={{ fontWeight: 600 }}>{formatKm(r.meters)}{r.seconds ? ` em ${formatTime(r.seconds)}` : ''}</span>
            <small>{[r.day === today ? 'hoje' : shortDate(r.day), formatPace(r)].filter(Boolean).join(' · ')}</small></button></li>
        ))}</ul>}
      <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => health.run()}><Icon name="mais" />&nbsp;Anotar corrida</button>
    </section>
  )
}

function Sleep() {
  const { state, today, act } = useLife()
  const minutes = dayLog(state, today).sleep
  const set = (n: number | null) => act(null, { t: 'day', day: today, patch: { sleep: n === null ? null : Math.min(1440, Math.max(0, n)) } })
  return (
    <section className="card">
      <div className="cardhead"><h2>Sono da última noite</h2>{minutes !== null && <button type="button" className="btn quiet" onClick={() => set(null)}>Limpar</button>}</div>
      <div className="stepper" style={{ margin: '10px 0 18px' }}>
        {minutes === null ? <button type="button" className="btn" onClick={() => set(state.settings.sleepGoal)}>Anotar sono</button> : <>
          <button type="button" className="btn" aria-label="15 minutos a menos" onClick={() => set(minutes - 15)}><Icon name="menos" /></button>
          <span className="num" aria-live="polite">{formatMinutes(minutes)}</span>
          <button type="button" className="btn" aria-label="15 minutos a mais" onClick={() => set(minutes + 15)}><Icon name="mais" /></button></>}
      </div>
      <div className="nights" role="img" aria-label={`Últimas 7 noites: ${nights(state, today).map((n) => `${dayName(n.day)} ${n.minutes === null ? 'sem anotação' : formatMinutes(n.minutes)}`).join(', ')}`}>
        {nights(state, today).map((n) => <div key={n.day}><i style={{ height: n.minutes === null ? 4 : Math.min(66, Math.max(6, (n.minutes / state.settings.sleepGoal) * 56)), background: n.day === today && n.minutes !== null ? 'var(--lilas)' : 'var(--line)' }} />{n.day === today ? 'hoje' : SHORT[new Date(`${n.day}T12:00`).getDay()]}</div>)}
      </div>
    </section>
  )
}

function Training() {
  const { state, today, act } = useLife()
  const [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState<{ w: Workout | null } | null>(null)
  const list = activeWorkouts(state)
  const w = list.find((x) => x.id === picked) ?? workoutOf(state, today)
  const archived = state.workouts.filter((x) => x.archived)
  function toggle(x: Workout, exercise: string) {
    const log = workoutLog(state, x, today)
    const done = log?.done.includes(exercise) ? log.done.filter((e) => e !== exercise) : [...(log?.done ?? []), exercise]
    const completed = x.exercises.every((e) => done.includes(e))
    const changes: Change[] = [{ t: 'wlog', workoutId: x.id, day: today, log: done.length ? { done, completed } : null }]
    // o hábito ligado acompanha: marca ao concluir e desmarca se o treino deixar de estar completo
    const habitDone = x.habitId ? state.logs[logKey(x.habitId, today)] === 'feito' : false
    if (x.habitId && completed && !habitDone) changes.push({ t: 'log', habitId: x.habitId, day: today, status: 'feito' })
    if (x.habitId && !completed && log?.completed && habitDone) changes.push({ t: 'log', habitId: x.habitId, day: today, status: null })
    act(completed ? (x.habitId ? 'Treino concluído. Hábito marcado' : 'Treino concluído') : null, ...changes)
  }
  return (
    <div className="cols" style={{ gridTemplateColumns: w ? undefined : 'minmax(0, 1fr)' }}>
      {w && (
        <section className="card">
          <div className="cardhead"><h2>{w.name}</h2><button type="button" className="btn quiet" aria-label={`Editar ${w.name}`} onClick={() => setOpen({ w })}>Editar</button></div>
          <ul style={{ marginTop: 6 }}>{w.exercises.map((e) => {
            const on = workoutLog(state, w, today)?.done.includes(e) ?? false
            return <li className="row" data-s={on ? 'feito' : undefined} key={e}><Check on={on} label={e} onToggle={() => toggle(w, e)} /><span className="grow"><span>{e}</span></span></li>
          })}</ul>
        </section>
      )}
      <section className="card">
        <h2>Treinos montados</h2>
        {list.length === 0 && <p className="muted" style={{ marginTop: 6 }}>Monte um treino com os exercícios. No dia, é só marcar o que fez.</p>}
        <div style={{ margin: '10px -8px 14px' }}>{list.map((x) => (
          <button key={x.id} type="button" className="nav" aria-current={x.id === w?.id ? 'page' : undefined} onClick={() => setPicked(x.id)}><span>{x.name}</span>
            <span style={{ fontSize: 13 }}>{workoutLog(state, x, today)?.completed ? 'feito hoje' : [1, 2, 3, 4, 5, 6, 0].filter((d) => x.days.includes(d)).map((d) => SHORT[d]).join(', ')}</span></button>
        ))}</div>
        <button type="button" className="btn" onClick={() => setOpen({ w: null })}><Icon name="mais" />&nbsp;Novo treino</button>
        {archived.length > 0 && <ul style={{ marginTop: 14 }}>{archived.map((x) => <li className="row" key={x.id}><span className="grow">{x.name}<small>arquivado</small></span><button type="button" className="btn quiet" onClick={() => act('De volta à lista', { t: 'set', list: 'workouts', id: x.id, patch: { archived: false } })}>Reativar</button></li>)}</ul>}
      </section>
      {open && <WorkoutDialog workout={open.w} onClose={() => setOpen(null)} />}
    </div>
  )
}
