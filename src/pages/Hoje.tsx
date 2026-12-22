import { useState } from 'react'
import { dayItems, overdue, progress, taskItem, undated } from '../data/day'
import { useLife } from '../data/LifeProvider'
import type { Task } from '../data/types'
import { addDays, longDate, relativeDay, shortDate } from '../lib/dates'
import { DayClock } from '../ui/DayClock'
import { useHealth } from '../ui/Health'
import { ItemRow } from '../ui/ItemRow'
import { Check, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { Header } from './Header'

export function Hoje() {
  const { state, today, now, act } = useLife()
  // guarda a distância até hoje: se virar meia-noite com o app aberto, "Hoje" continua sendo hoje
  const [offset, setOffset] = useState(0)
  const day = addDays(today, offset)
  const dialogs = useDialogs()
  const health = useHealth()
  const items = dayItems(state, day)
  const p = progress(items)
  const late = offset === 0 ? overdue(state, today) : []
  const loose = undated(state)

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
      <Header title={relativeDay(day, today)} sub={Math.abs(offset) <= 1 ? longDate(day) : undefined} />
      <div className="cardhead">
        <div className="actions" style={{ gap: 4 }}>
          <button type="button" className="icon" onClick={() => setOffset(offset - 1)} aria-label="Dia anterior"><Icon name="antes" /></button>
          <button type="button" className="icon" onClick={() => setOffset(offset + 1)} aria-label="Próximo dia"><Icon name="depois" /></button>
          {offset !== 0 && <button type="button" className="btn quiet" onClick={() => setOffset(0)}>Voltar para hoje</button>}
        </div>
        <button type="button" className="btn pri" onClick={() => dialogs.task(null, day)}>Nova tarefa</button>
      </div>
      <div className="cols">
        <div className="stack">
          {late.length > 0 && (
            <section className="card"><h2>Ficaram para trás</h2><ul style={{ marginTop: 6 }}>{late.map((t) => extra(t, `era ${shortDate(t.dueOn!)}`, 'Fazer hoje', () => toToday(t)))}</ul></section>
          )}
          <section className="card">
            <h2>Tarefas</h2>
            {items.length === 0
              ? <p className="muted" style={{ marginTop: 8 }}>Nada marcado para {relativeDay(day, today).toLowerCase()}.</p>
              : <ul style={{ marginTop: 6 }}>{items.map((i) => <ItemRow key={i.key} item={i} day={day} onFocus={dialogs.focus} onEdit={dialogs.edit} />)}</ul>}
          </section>
          {loose.length > 0 && (
            <section className="card"><h2>Sem data</h2><ul style={{ marginTop: 6 }}>{loose.map((t) => extra(t, '', 'Fazer hoje', () => toToday(t)))}</ul></section>
          )}
        </div>
        <section className="card" aria-label="Progresso do dia">
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 22 }}>
            <Ring ratio={p.ratio} color="var(--sol)" size={104} font={22} />
            <div><div className="num bignum">{p.done}</div><p className="muted">{p.total === 1 ? 'de 1 tarefa' : `de ${p.total} tarefas`}</p></div>
          </div>
          <DayClock items={items} settings={state.settings} now={offset === 0 ? now : null} done={p.done} total={p.total} onPick={dialogs.edit} />
        </section>
      </div>
      {dialogs.node}
    </>
  )
}
