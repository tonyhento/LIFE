import { useLife } from '../data/LifeProvider'
import { formatKm } from '../data/areas'
import { moment, type DayItem } from '../data/day'
import { areaLabel } from '../data/types'
import { addDays, formatMinutes, minutesOf, relativeDay, timeOf } from '../lib/dates'
import { useHealth } from './Health'
import { areaColor, Check, Icon } from './kit'

/** Linha do dia: o quadrado conclui, o nome abre o foco (hoje) ou a edição. */
export function ItemRow({ item, day, onFocus, onEdit, compact }: {
  item: DayItem; day: string; onFocus(i: DayItem): void; onEdit(i: DayItem): void; compact?: boolean
}) {
  const { act, today, now } = useLife()
  const health = useHealth()
  const { source, status } = item
  const done = status === 'feito'
  const when = day === today ? moment(item, now) : null
  const future = day > today
  const range = item.time ? (item.duration ? `${item.time} às ${timeOf(minutesOf(item.time) + item.duration)}` : item.time) : null
  const canFocus = day === today && status === 'aberto'
  const focus = source.kind === 'task' && source.task.focus > 0 ? `${formatMinutes(source.task.focus)} de foco` : null
  const amount = source.kind === 'task' ? source.task.amount : null
  const plan = !amount ? null : item.health === 'corrida' ? formatKm(amount) : `${amount.toLocaleString('pt-BR')} ml`

  function later() {
    if (source.kind === 'habit') {
      act(status === 'pulado' ? 'De volta ao dia' : 'Pulado hoje. Não conta como falha', { t: 'log', habitId: source.habit.id, day, status: status === 'pulado' ? null : 'pulado' })
      return
    }
    const next = addDays(day < today ? today : day, 1)
    act(source.task.postponed + 1 >= 3 ? `Foi para ${relativeDay(next, today).toLowerCase()}. É a ${source.task.postponed + 1}ª vez: ainda faz sentido?` : `Foi para ${relativeDay(next, today).toLowerCase()}`,
      { t: 'task.set', id: source.task.id, patch: { dueOn: next, postponed: source.task.postponed + 1 } })
  }
  return (
    <li className="row" data-s={status}>
      {/* hábito não pode ser marcado antes do dia dele */}
      {future && source.kind === 'habit'
        ? <span style={{ width: 34, display: 'grid', placeItems: 'center' }}><span className="dot" style={{ background: areaColor(item.area) }} /></span>
        : <Check on={done} label={`${done ? 'Reabrir' : 'Concluir'}: ${item.title}`} onToggle={() => health.toggle(item, day, !done)} />}
      <button type="button" className="grow" onClick={() => (canFocus ? onFocus(item) : onEdit(item))} aria-label={canFocus ? `Começar com foco: ${item.title}` : `Editar: ${item.title}`}>
        <span>{item.title}</span>
        <small>{when && <b>{when}{' · '}</b>}{[range, plan, focus, status === 'pulado' && 'pulado'].filter(Boolean).join(' · ')}<span className={range || plan || focus || when || status === 'pulado' ? 'area' : undefined}>{(range || plan || focus || status === 'pulado') && ' · '}{areaLabel(item.area)}</span></small>
      </button>
      {!compact && !done && !future && <button type="button" className="btn quiet" onClick={later}>{source.kind === 'task' ? 'Amanhã' : status === 'pulado' ? 'Voltar' : 'Pular'}</button>}
      {!compact && <button type="button" className="icon" onClick={() => onEdit(item)} aria-label={`Editar ${item.title}`}><Icon name="editar" /></button>}
    </li>
  )
}
