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
    <>
      <div className={mini ? 'habits mini' : 'habits'}>
        <div className="habitrow" aria-hidden="true"><span /><div className="week">{days.map((d) => <span key={d} className="letter">{d === today ? 'Hoje' : 'DSTQQSS'[new Date(`${d}T12:00`).getDay()]}</span>)}</div></div>
        {habits.map((h) => (
          <div className="habitrow" key={h.id} role="group" aria-label={h.name}>
            <button type="button" className="name" onClick={() => onEdit(h)} aria-label={`Editar ${h.name}`}>{h.name}</button>
            <div className="week">{days.map((d) => {
              const s = state.logs[logKey(h.id, d)]
              const off = !s && (d < h.startsOn || !isHabitDay(h, d))
              const why = state.reasons[logKey(h.id, d)]
              const item = habitItem(state, h, d)
              const label = `${h.name}, ${d === today ? 'hoje' : dayName(d)}`
              const look = { type: 'button' as const, className: 'sq', 'data-hoje': d === today || undefined }
              // pulado, ou dia que passou em branco: pergunta se fez ou por que não fez
              if (s === 'pulado' || (!s && !off && d < today)) {
                const text = s ? `pulado${why ? `: ${why}` : ''}` : 'em aberto'
                return <button key={d} {...look} data-pulado={s ? true : undefined} aria-haspopup="dialog" title={why} aria-label={`${label}, ${text}`} onClick={() => health.habitDay(item, d)} />
              }
              // o resto marca e desmarca num toque, inclusive num dia que não é do hábito
              return <button key={d} {...look} role="checkbox" aria-checked={s === 'feito'} data-fora={off || undefined} aria-label={label + (off ? ', sem este hábito no dia' : '')}
                onClick={() => health.toggle(item, d, s !== 'feito', null)} />
            })}</div>
          </div>
        ))}
      </div>
      <ul className="legend" aria-label="O que cada quadrado quer dizer">
        <li><i className="sq" aria-hidden="true" data-feito />Feito</li>
        <li><i className="sq" aria-hidden="true" />Falta</li>
        <li><i className="sq" aria-hidden="true" data-pulado />Pulado</li>
        <li><i className="sq" aria-hidden="true" data-fora />Não é dia</li>
      </ul>
    </>
  )
}
