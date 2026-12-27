import { useState } from 'react'
import { useLife } from '../data/LifeProvider'
import { formatKm } from '../data/areas'
import { itemOpens, moment, type DayItem } from '../data/day'
import { areaLabel, logKey } from '../data/types'
import { addDays, formatMinutes, minutesOf, relativeDay, timeOf } from '../lib/dates'
import { useHealth } from './Health'
import { areaColor, Check, Dialog, Icon } from './kit'

/** Linha do dia: o quadrado conclui, o nome abre o cronômetro (estudo), os exercícios (treino) ou a edição, e os três pontos mostram o resto. */
export function ItemRow({ item, day, onFocus, onTrain, onTime, onEdit, compact, carried }: {
  item: DayItem; day: string; onFocus(i: DayItem): void; onTrain(i: DayItem, day: string): void; onTime(i: DayItem, day: string): void; onEdit(i: DayItem): void; compact?: boolean
  /** Começou em `day` e continua no dia seguinte, que é o que está na tela. */
  carried?: boolean
}) {
  const { state, act, today, now } = useLife()
  const health = useHealth()
  const { source, status } = item
  const [menu, setMenu] = useState(false)
  const done = status === 'feito'
  // o que começou ontem e passou da meia-noite segue como "agora" até acabar
  const when = carried ? (day === addDays(today, -1) && moment(item, now + 1440) === 'agora' ? 'agora' : null) : day === today ? moment(item, now) : null
  const until = carried && item.time ? `até ${timeOf(minutesOf(item.time) + (item.duration ?? 30))}` : null
  const future = day > today
  const range = item.time ? (item.duration ? `${item.time} às ${timeOf(minutesOf(item.time) + item.duration)}` : item.time) : null
  const opens = itemOpens(item, day, today)
  const open = () => (opens === 'foco' ? onFocus(item) : opens === 'treino' ? onTrain(item, day) : onEdit(item))
  const focus = source.kind === 'task' && source.task.focus > 0 ? `${formatMinutes(source.task.focus)} de foco` : null
  const amount = source.kind === 'task' ? source.task.amount : null
  const plan = !amount ? null : item.health === 'corrida' ? formatKm(amount) : `${amount.toLocaleString('pt-BR')} ml`

  const why = source.kind === 'habit' ? state.reasons[logKey(source.habit.id, day)] : null
  const note = [carried && `desde ${relativeDay(day, today).toLowerCase()}, ${item.time}`, plan, focus, status === 'pulado' && `pulado${why ? `: ${why}` : ''}`].filter(Boolean).join(' · ')
  const pick = (run: () => void) => () => { setMenu(false); run() }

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
      <button type="button" className="grow" onClick={open} aria-label={`${opens === 'foco' ? 'Começar com foco' : opens === 'treino' ? 'Ver exercícios' : 'Editar'}: ${item.title}`}>
        <span>{item.title}</span>
        {(when || note) && <small>{when && <b>{when}</b>}{when && note && ' · '}{note}</small>}
      </button>
      {item.time && <button type="button" className="when" onClick={() => onTime(item, day)} aria-label={`Mudar horário: ${item.title}, ${until ?? item.time}`}>{until ?? item.time}</button>}
      <span className="tag">{areaLabel(item.area)}</span>
      {!compact && <button type="button" className="icon" aria-haspopup="dialog" onClick={() => setMenu(true)} aria-label={`Opções de ${item.title}`}><Icon name="maisareas" stroke={3} /></button>}
      {menu && (
        <Dialog label={item.title} onClose={() => setMenu(false)}>
          <div className="sheet">
            <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{item.title}</h2><button type="button" className="btn quiet" onClick={() => setMenu(false)}>Fechar</button></div>
            <p className="muted">{[range, areaLabel(item.area), note].filter(Boolean).join(' · ')}</p>
            <div className="stack" style={{ gap: 8 }}>
              {opens !== 'editar' && <button type="button" className="btn pri" onClick={pick(open)}>{opens === 'foco' ? 'Fazer com foco' : 'Ver exercícios'}</button>}
              {!done && !future && <button type="button" className="btn" onClick={pick(later)}>{source.kind === 'task' ? 'Passar para amanhã' : status === 'pulado' ? 'Voltar para o dia' : 'Pular'}</button>}
              {status === 'pulado' && <button type="button" className="btn" onClick={pick(() => health.habitDay(item, day))}>{why ? 'Mudar motivo' : 'Dizer o motivo'}</button>}
              <button type="button" className="btn" onClick={pick(() => onTime(item, day))}>{item.time ? 'Mudar horário' : 'Definir horário'}</button>
              <button type="button" className="btn" onClick={pick(() => onEdit(item))}>Editar</button>
            </div>
          </div>
        </Dialog>
      )}
    </li>
  )
}
