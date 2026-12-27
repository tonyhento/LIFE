import { habitItem, isHabitDay } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey, type Habit } from '../data/types'
import { addDays, dayName } from '../lib/dates'
import { useHealth } from './Health'

/** Últimos 7 dias, um quadrado por dia, terminando em Hoje. `mini`: versão do Início. */
export function HabitWeek({ habits, onEdit, mini }: { habits: Habit[]; onEdit(h: Habit): void; mini?: boolean }) {
  const { state, today } = useLife()
  const health = useHealth()
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <div className={mini ? 'habits mini' : 'habits'}>
      <div className="habitrow" aria-hidden="true"><span /><div className="week">{days.map((d) => <span key={d} className="letter">{d === today ? 'Hoje' : 'DSTQQSS'[new Date(`${d}T12:00`).getDay()]}</span>)}</div></div>
      {habits.map((h) => (
        <div className="habitrow" key={h.id} role="group" aria-label={h.name}>
          <button type="button" className="name" onClick={() => onEdit(h)} aria-label={`Editar ${h.name}`}>{h.name}</button>
          <div className="week">{days.map((d) => {
            const s = state.logs[logKey(h.id, d)]
            const off = !s && !isHabitDay(h, d)
            return <button key={d} type="button" className="sq" role="checkbox" aria-checked={s === 'feito'} data-hoje={d === today || undefined} data-pulado={s === 'pulado' || undefined} data-fora={off || undefined}
              aria-label={`${h.name}, ${d === today ? 'hoje' : dayName(d)}${s === 'pulado' ? ', pulado' : off ? ', fora dos dias marcados' : ''}`}
              onClick={() => health.toggle(habitItem(state, h, d), d, s !== 'feito', null)} />
          })}</div>
        </div>
      ))}
    </div>
  )
}
