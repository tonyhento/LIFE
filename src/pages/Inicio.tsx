import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { dayItems, overdue, progress, todayHabits, weekCount, weekRatio } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey } from '../data/types'
import { dayOfYear, longDate } from '../lib/dates'
import { DayClock } from '../ui/DayClock'
import { ItemRow } from '../ui/ItemRow'
import { AREA_COLOR, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { liters, Water } from '../ui/Water'
import { Header } from './Header'

export function Inicio() {
  const { state, today, now, act } = useLife()
  const { user } = useAuth()
  const dialogs = useDialogs()
  const items = dayItems(state, today)
  const p = progress(items)
  const habits = todayHabits(state, today)
  const habitsDone = habits.filter((h) => state.logs[logKey(h.id, today)] === 'feito').length
  const open = items.filter((i) => i.status === 'aberto')
  const late = overdue(state, today).length
  const ml = state.water[today] ?? 0
  const y = dayOfYear(today)
  const hello = now < 5 * 60 || now >= 18 * 60 ? 'Boa noite' : now < 12 * 60 ? 'Bom dia' : 'Boa tarde'
  const first = (user?.name ?? '').split(' ')[0]
  const rings = [
    { to: '/hoje', t: 'Hoje', s: p.total ? `${p.done} de ${p.total} tarefas` : 'nada marcado', r: p.ratio, c: 'var(--sol)' },
    { to: '/habitos', t: 'Hábitos', s: habits.length ? `${habitsDone} de ${habits.length} hoje` : 'crie o primeiro', r: habits.length ? habitsDone / habits.length : 0, c: 'var(--verde)' },
    { to: '/habitos', t: 'Semana', s: 'metas dos hábitos', r: weekRatio(state, today), c: 'var(--rosa)' },
    { to: '#agua', t: 'Água', s: `${liters(ml)} de ${liters(state.settings.water)}`, r: ml / state.settings.water, c: 'var(--agua)' },
  ]
  return (
    <>
      <Header title={first ? `${hello}, ${first}` : hello} sub={<><span className="wide">{longDate(today)}. </span>Dia {y.day} de {y.total}</>} />
      <div className="stack home">
        <section className="card hero" aria-label="Seu dia">
          <DayClock items={items} settings={state.settings} now={now} done={p.done} total={p.total} onPick={dialogs.edit} />
          <div>
            <div className="cardhead"><h2>Seu dia</h2><Link className="btn quiet" to="/hoje">Ver tudo</Link></div>
            {late > 0 && <Link to="/hoje" className="muted" style={{ display: 'block', padding: '8px 0' }}>{late === 1 ? '1 tarefa atrasada' : `${late} tarefas atrasadas`} de outros dias</Link>}
            {items.length === 0
              ? <div style={{ marginTop: 8 }}><p className="muted">Nada marcado para hoje. Cada tarefa com horário vira uma fatia do círculo.</p>
                <button type="button" className="btn pri" style={{ marginTop: 14 }} onClick={() => dialogs.task(null, today)}>Criar tarefa</button></div>
              : open.length === 0
                ? <p style={{ marginTop: 8 }}>Tudo feito por hoje. O resto do dia é seu.</p>
                : <ul>{open.slice(0, 5).map((i) => <ItemRow key={i.key} item={i} day={today} onFocus={dialogs.focus} onEdit={dialogs.edit} compact />)}</ul>}
            {open.length > 5 && <p className="muted" style={{ marginTop: 8 }}>e mais {open.length - 5}</p>}
          </div>
        </section>
        <nav className="rings" aria-label="Progresso">
          {rings.map((x) => {
            const body = <><Ring ratio={x.r} color={x.c} size={84} font={18} /><span><b>{x.t}</b><span className="muted">{x.s}</span></span></>
            return x.to[0] === '#' ? <a key={x.t} className="card ringcard" href={x.to}>{body}</a> : <Link key={x.t} className="card ringcard" to={x.to}>{body}</Link>
          })}
        </nav>
        <div className="cols">
          <section className="card">
            <div className="cardhead"><h2>Hábitos de hoje</h2><Link className="btn quiet" to="/habitos">Abrir</Link></div>
            {habits.length === 0
              ? <div style={{ marginTop: 6 }}><p className="muted">Comece com um ou dois. Dá para aumentar depois.</p>
                <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => dialogs.habit(null)}><Icon name="mais" />&nbsp;Novo hábito</button></div>
              : <div className="stack" style={{ gap: 8, marginTop: 10 }}>
                {habits.map((h) => {
                  const on = state.logs[logKey(h.id, today)] === 'feito'
                  return (
                    <button key={h.id} type="button" role="checkbox" aria-checked={on} className="today-habit"
                      onClick={() => act(on ? 'Hábito desmarcado' : 'Hábito marcado', { t: 'log', habitId: h.id, day: today, status: on ? null : 'feito' })}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}><span className="dot" style={{ background: on ? 'var(--ink)' : AREA_COLOR[h.area] }} />{h.name}</span>
                      <span>{weekCount(state, h, today)} de {h.goal}</span>
                    </button>
                  )
                })}
              </div>}
          </section>
          <div id="agua" style={{ scrollMarginTop: 20 }}><Water /></div>
        </div>
      </div>
      {dialogs.node}
    </>
  )
}
