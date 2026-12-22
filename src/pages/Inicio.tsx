import { Link } from 'react-router'
import { useAuth } from '../auth/context'
import { goalsAverage, noteTitle, reading, recentNotes } from '../data/areas'
import { dayItems, overdue, progress, todayHabits, weekCount } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { useMoney, useMoneyData } from '../data/MoneyProvider'
import { loadTotals } from '../data/money'
import { logKey } from '../data/types'
import { useGoals } from '../data/useGoals'
import { dayOfYear, longDate, monthName } from '../lib/dates'
import { DayClock } from '../ui/DayClock'
import { ItemRow } from '../ui/ItemRow'
import { AREA_COLOR, Bar, goalColor, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { liters, Water } from '../ui/Water'
import { Totals } from './Dinheiro'
import { Header } from './Header'
import { pageText } from './Leituras'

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
  const goals = useGoals()
  const avg = goalsAverage(goals)
  const book = reading(state)[0]
  const notes = recentNotes(state).slice(0, 3)
  const hello = now < 5 * 60 || now >= 18 * 60 ? 'Boa noite' : now < 12 * 60 ? 'Bom dia' : 'Boa tarde'
  const first = (user?.name ?? '').split(' ')[0]
  const rings = [
    { to: '/hoje', t: 'Hoje', s: p.total ? `${p.done} de ${p.total} tarefas` : 'nada marcado', r: p.ratio, c: 'var(--sol)' },
    { to: '/habitos', t: 'Hábitos', s: habits.length ? `${habitsDone} de ${habits.length} hoje` : 'crie o primeiro', r: habits.length ? habitsDone / habits.length : 0, c: 'var(--verde)' },
    { to: '/metas', t: 'Metas', s: goals.length ? `ritmo esperado: ${Math.round(avg.expected * 100)}%` : 'crie a primeira', r: avg.ratio, c: 'var(--rosa)' },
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
        <div className="half">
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
        <div className="half">
          <section className="card">
            <div className="cardhead"><h2>Metas no ritmo do ano</h2><Link className="btn quiet" to="/metas">Abrir</Link></div>
            {goals.length === 0 ? <p className="muted">Uma meta com número e prazo mostra aqui se você está no ritmo.</p>
              : <div className="stack" style={{ gap: 18, marginTop: 8 }}>{goals.slice(0, 5).map((v) => (
                <div key={v.goal.id}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 9 }}><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{v.goal.title}</span><span className="muted" style={{ textAlign: 'right' }}>{v.pace || v.text}</span></div><Bar ratio={v.ratio} color={goalColor(v.goal.area)} mark={v.expected} /></div>
              ))}<p className="muted">O traço mostra onde você deveria estar hoje.</p></div>}
          </section>
          <div className="stack">
            <MoneyCard />
            <section className="card">
              <div className="cardhead"><h2>Lendo agora</h2><Link className="btn quiet" to="/leituras">Abrir</Link></div>
              {book ? <><p style={{ fontWeight: 600 }}>{book.title}</p>{book.pages && <div style={{ margin: '12px 0 8px' }}><Bar ratio={book.page / book.pages} color="var(--lilas)" /></div>}<p className="muted">{pageText(book)}</p></> : <p className="muted">Nenhum livro aberto.</p>}
            </section>
            <section className="card">
              <div className="cardhead"><h2>Notas recentes</h2><Link className="btn quiet" to="/notas">Abrir</Link></div>
              {notes.length ? <div>{notes.map((n) => <Link key={n.id} className="noteitem" style={{ margin: '0 -14px' }} to={`/notas/${n.id}`}><b>{noteTitle(n)}</b></Link>)}</div> : <p className="muted">Nenhuma nota ainda.</p>}
            </section>
          </div>
        </div>
      </div>
      {dialogs.node}
    </>
  )
}

function MoneyCard() {
  const { today } = useLife()
  const on = !!useMoney()
  const { data, error } = useMoneyData(`totais|${today}`, ({ service, db }) => loadTotals(service, db, today))
  if (!on) return null
  return (
    <section className="card">
      <div className="cardhead"><h2>Dinheiro de {monthName(today)}</h2><Link className="btn quiet" to="/dinheiro">Abrir</Link></div>
      {data ? <Totals t={data} /> : <p className="muted" role="status">{error ? 'Sem conexão com o banco agora.' : 'Buscando…'}</p>}
    </section>
  )
}
