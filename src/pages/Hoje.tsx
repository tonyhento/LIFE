import { useState, type FormEvent } from 'react'
import { capture, guessArea, guessHealth } from '../data/capture'
import { carried, dayItems, overdue, progress, taskItem, undated } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import type { Task } from '../data/types'
import { addDays, longDate, minutesOf, relativeDay, shortDate, timeOf } from '../lib/dates'
import { useHealth } from '../ui/Health'
import { ItemRow } from '../ui/ItemRow'
import { areaColor, Check, Icon, Ring } from '../ui/kit'
import { usePageMenu } from '../ui/PageMenu'
import { useDialogs } from '../ui/useDialogs'
import { Header } from './Header'

export function Hoje() {
  const { state, today, now, act } = useLife()
  // guarda a distância até hoje: se virar meia-noite com o app aberto, "Hoje" continua sendo hoje
  const [offset, setOffset] = useState(0)
  const day = addDays(today, offset)
  const dialogs = useDialogs()
  const health = useHealth()
  usePageMenu({ title: 'Hoje', actions: [{ label: 'Nova tarefa', run: () => dialogs.task(null, day) }, { label: 'Novo hábito', run: () => dialogs.habit(null) }] })
  const items = dayItems(state, day)
  const p = progress(items)
  const left = p.total - p.done
  const timed = items.filter((i) => i.time)
  const late = offset === 0 ? overdue(state, today, now) : []
  // o que veio da véspera e passou da meia-noite; se já ficou para trás, aparece só lá embaixo
  const before = addDays(day, -1)
  const night = carried(state, day).filter((i) => !late.some((t) => t.id === i.key))
  const loose = undated(state)
  const date = longDate(day)

  const extra = (t: Task, sub: string, action: string, run: () => void) => (
    <li className="row" key={t.id}>
      <Check on={false} label={`Concluir: ${t.title}`} onToggle={() => health.toggle(taskItem(t), today, true)} />
      <button type="button" className="grow" onClick={() => dialogs.task(t, t.dueOn ?? '')} aria-label={`Editar: ${t.title}`}><span>{t.title}</span>{sub && <small>{sub}</small>}</button>
      <button type="button" className="btn quiet" onClick={run}>{action}</button>
    </li>
  )
  const toToday = (t: Task) => act('Veio para hoje', { t: 'task.set', id: t.id, patch: { dueOn: today } })

  return (
    <>
      <Header title={relativeDay(day, today)} sub={[p.total > 0 && `${p.done} de ${p.total} feitas`, Math.abs(offset) <= 1 && (p.total ? date[0].toLowerCase() + date.slice(1) : date)].filter(Boolean).join(' · ')} />
      <div className="cardhead">
        <div className="actions" style={{ gap: 4 }}>
          <button type="button" className="icon" onClick={() => setOffset(offset - 1)} aria-label="Dia anterior"><Icon name="antes" /></button>
          <button type="button" className="icon" onClick={() => setOffset(offset + 1)} aria-label="Próximo dia"><Icon name="depois" /></button>
          {offset !== 0 && <button type="button" className="btn quiet" onClick={() => setOffset(0)}>Voltar para hoje</button>}
        </div>
        {p.total > 0 && <span className="chip">{left === 0 ? 'Tudo feito' : `${left} faltando`}</span>}
      </div>
      <div className="cols">
        <div className="stack">
          <section className="card">
            <h2 className="dothead">Tarefas</h2>
            {night.length > 0 && <ul style={{ marginTop: 6 }}>{night.map((i) => <ItemRow key={i.key} item={i} day={before} onFocus={dialogs.focus} onTrain={dialogs.train} onTime={dialogs.time} onEdit={dialogs.edit} carried />)}</ul>}
            {items.length === 0
              ? night.length === 0 && <p className="muted" style={{ marginTop: 8 }}>Nada marcado para {relativeDay(day, today).toLowerCase()}.</p>
              : <ul style={{ marginTop: 6 }}>{items.map((i) => <ItemRow key={i.key} item={i} day={day} onFocus={dialogs.focus} onTrain={dialogs.train} onTime={dialogs.time} onEdit={dialogs.edit} />)}</ul>}
            <QuickTask day={day} onForm={() => dialogs.task(null, day)} />
          </section>
          {late.length > 0 && (
            <section className="card"><h2 className="dothead">Ficaram para trás</h2><ul style={{ marginTop: 6 }}>{late.map((t) => extra(t, `era ${shortDate(t.dueOn!)}`, 'Fazer hoje', () => toToday(t)))}</ul></section>
          )}
          {loose.length > 0 && (
            <section className="card"><h2 className="dothead">Sem data</h2><ul style={{ marginTop: 6 }}>{loose.map((t) => extra(t, '', 'Fazer hoje', () => toToday(t)))}</ul></section>
          )}
        </div>
        <section className="card" aria-label="Progresso do dia">
          <h2 className="dothead">Progresso do dia</h2>
          <div className="overall">
            <Ring ratio={p.ratio} color="var(--verde)" size={116} font={23} />
            <div><p className="num bignum">{p.done}</p><p className="muted">{p.done === 1 ? 'tarefa concluída' : 'tarefas concluídas'}</p></div>
          </div>
          {timed.length + night.length > 0
            ? <ul>{night.map((i) => (
              <li className="row" data-s={i.status} key={`${i.key}-antes`}>
                <button type="button" className="slot" onClick={() => dialogs.time(i, before)} aria-label={`Mudar horário: ${i.title}, continua até ${timeOf(minutesOf(i.time!) + (i.duration ?? 30))}`}><i style={{ background: areaColor(i.area) }} /><b>00:00</b><span>{i.title}, até {timeOf(minutesOf(i.time!) + (i.duration ?? 30))}</span></button>
              </li>
            ))}{timed.map((i) => (
              <li className="row" data-s={i.status} key={i.key}>
                <button type="button" className="slot" onClick={() => dialogs.time(i, day)} aria-label={`Mudar horário: ${i.time}, ${i.title}`}><i style={{ background: areaColor(i.area) }} /><b>{i.time}</b><span>{i.title}</span></button>
              </li>
            ))}</ul>
            : <p className="muted">As tarefas com horário aparecem aqui em ordem.</p>}
        </section>
      </div>
      {dialogs.node}
    </>
  )
}

/** Uma linha e Enter. Entende horário, dia e área ("dentista amanhã 15h"); sem dia, vai para o que está na tela. */
function QuickTask({ day, onForm }: { day: string; onForm(): void }) {
  const { act, today } = useLife()
  const [text, setText] = useState('')
  function add(e: FormEvent) {
    e.preventDefault()
    const title = text.trim()
    if (!title) return
    const got = capture(title, today)
    const task = got?.kind === 'task'
      ? newTask({ title: got.title, dueOn: got.day === today && !/\bhoje\b/i.test(title) ? day : got.day, dueTime: got.time, duration: got.duration, area: got.area, health: got.health, amount: got.amount })
      : newTask({ title, dueOn: day, area: guessArea(title), ...guessHealth(title) })
    act(task.dueOn === day ? 'Tarefa criada' : `Criada para ${relativeDay(task.dueOn!, today).toLowerCase()}`, { t: 'task.add', task })
    setText('')
  }
  return (
    <>
      <form className="quick" onSubmit={add}>
        <input className="input" aria-label="Nova tarefa" placeholder="Nova tarefa e aperte Enter" maxLength={160} autoComplete="off" enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn pri" disabled={!text.trim()}>Adicionar</button>
      </form>
      <button type="button" className="btn quiet" style={{ marginTop: 4 }} onClick={onForm}>Criar com mais detalhes</button>
    </>
  )
}
