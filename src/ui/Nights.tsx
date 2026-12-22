import { nights } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { dayName, formatMinutes } from '../lib/dates'

const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
/** Barras das últimas 7 noites. */
export function Nights() {
  const { state, today } = useLife()
  const list = nights(state, today)
  return (
    <div className="nights" role="img" aria-label={`Últimas 7 noites: ${list.map((n) => `${dayName(n.day)} ${n.minutes === null ? 'sem anotação' : formatMinutes(n.minutes)}`).join(', ')}`}>
      {list.map((n) => <div key={n.day}><i style={{ height: n.minutes === null ? 4 : Math.min(66, Math.max(6, (n.minutes / state.settings.sleepGoal) * 56)), background: n.day === today && n.minutes !== null ? 'var(--lilas)' : 'var(--line)' }} />{n.day === today ? 'hoje' : SHORT[new Date(`${n.day}T12:00`).getDay()]}</div>)}
    </div>
  )
}
