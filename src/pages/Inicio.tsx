import type { CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../auth/context'
import { goalsAverage, nights, noteTitle, reading, recentNotes } from '../data/areas'
import { activeHabits, dayCircle, dayItems, overdue, progress, running, todayHabits } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { useMoney, useMoneyData } from '../data/MoneyProvider'
import { loadTotals } from '../data/money'
import { logKey, PARTS, type Part } from '../data/types'
import { useGoals } from '../data/useGoals'
import { addDays, dayOfYear, formatMinutes, longDate, monthName } from '../lib/dates'
import { DayClock } from '../ui/DayClock'
import { GoalList } from '../ui/GoalList'
import { HabitWeek } from '../ui/HabitWeek'
import { ItemRow } from '../ui/ItemRow'
import { Nights } from '../ui/Nights'
import { Bar, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { Cups, liters } from '../ui/Water'
import { Alerts, SpendList, Totals } from './Dinheiro'
import { Header } from './Header'
import { pageText } from './Leituras'

export function Inicio() {
  const { state, today, now } = useLife()
  const navigate = useNavigate()
  const { user } = useAuth()
  const dialogs = useDialogs()
  const items = dayItems(state, today)
  const p = progress(items)
  const habits = todayHabits(state, today)
  const habitsDone = habits.filter((h) => state.logs[logKey(h.id, today)] === 'feito').length
  const open = items.filter((i) => i.status === 'aberto')
  const night = running(state, today, now)
  const late = overdue(state, today, now).length
  const ml = state.water[today] ?? 0
  const y = dayOfYear(today)
  const goals = useGoals()
  const avg = goalsAverage(goals)
  const years = [...new Set(goals.map((v) => v.goal.dueOn.slice(0, 4)))]
  const all = activeHabits(state)
  const slept = nights(state, today).flatMap((n) => (n.minutes === null ? [] : [n.minutes]))
  const book = reading(state)[0]
  const notes = recentNotes(state).slice(0, 3)
  const hello = now < 5 * 60 || now >= 18 * 60 ? 'Boa noite' : now < 12 * 60 ? 'Bom dia' : 'Boa tarde'
  const first = (state.settings.name ?? user?.name ?? '').split(' ')[0]
  const has = (p: Part) => !state.settings.hidden.includes(p)
  const rings = ([
    { part: 'hoje', to: '/hoje', t: 'Hoje', s: p.total ? `${p.done} de ${p.total} tarefas` : 'nada marcado', r: p.ratio, c: 'var(--sol)' },
    { part: 'habitos', to: '/habitos', t: 'Hábitos', s: habits.length ? `${habitsDone} de ${habits.length} hoje` : 'crie o primeiro', r: habits.length ? habitsDone / habits.length : 0, c: 'var(--verde)' },
    { part: 'metas', to: '/metas', t: 'Metas', s: goals.length ? `${goals.length} ${goals.length === 1 ? 'ativa' : 'ativas'}` : 'crie a primeira', r: avg.ratio, c: 'var(--rosa)' },
    { part: 'saude', to: '#agua', t: 'Água', s: `${liters(ml)} de ${liters(state.settings.water)}`, r: ml / state.settings.water, c: 'var(--agua)' },
  ] as const).filter((x) => has(x.part))
  return (
    <>
      <Header title={first ? `${hello}, ${first}` : hello} sub={<><span className="wide">{longDate(today)}. </span>Dia {y.day} de {y.total}</>} />
      <div className="stack home">
        {has('hoje') && <section className="card hero" aria-label="Seu dia">
          <DayClock circle={dayCircle(state, today)} now={now} done={p.done} total={p.total} onPick={dialogs.edit} />
          <div>
            <div className="cardhead"><h2 className="dothead">Seu dia</h2><Link className="btn quiet" to="/hoje">Ver tudo</Link></div>
            {late > 0 && <Link to="/hoje" className="muted" style={{ display: 'block', padding: '8px 0' }}>{late === 1 ? '1 tarefa atrasada' : `${late} tarefas atrasadas`} de outros dias</Link>}
            {night.length > 0 && <ul>{night.map((i) => <ItemRow key={i.key} item={i} day={addDays(today, -1)} onFocus={dialogs.focus} onTrain={dialogs.train} onTime={dialogs.time} onEdit={dialogs.edit} compact carried />)}</ul>}
            {items.length === 0
              ? <div style={{ marginTop: 8 }}><p className="muted">Nada marcado para hoje. Cada tarefa com horário vira uma fatia do círculo.</p>
                <button type="button" className="btn pri" style={{ marginTop: 14 }} onClick={() => dialogs.task(null, today)}>Criar tarefa</button></div>
              : open.length === 0
                ? <p style={{ marginTop: 8 }}>Tudo feito por hoje. O resto do dia é seu.</p>
                : <ul>{open.slice(0, 5).map((i) => <ItemRow key={i.key} item={i} day={today} onFocus={dialogs.focus} onTrain={dialogs.train} onTime={dialogs.time} onEdit={dialogs.edit} compact />)}</ul>}
            {open.length > 5 && <p className="muted" style={{ marginTop: 8 }}>e mais {open.length - 5}</p>}
          </div>
        </section>}
        {PARTS.every((p) => !has(p.id)) && <section className="card"><p className="muted">Todas as partes estão desligadas. Ligue as que quiser em <Link to="/perfil">Ajustes</Link>.</p></section>}
        {rings.length > 0 && <nav className="rings" aria-label="Progresso" style={{ '--n': rings.length } as CSSProperties}>
          {rings.map((x) => {
            const body = <><Ring ratio={x.r} color={x.c} size={84} font={18} /><span><b>{x.t}</b><span className="muted">{x.s}</span></span></>
            return x.to[0] === '#' ? <a key={x.t} className="card ringcard" href={x.to}>{body}</a> : <Link key={x.t} className="card ringcard" to={x.to}>{body}</Link>
          })}
        </nav>}
        <div className="half even">
          {has('habitos') && <section className="card">
            <div className="cardhead"><h2 className="dothead">Hábitos da semana</h2><Link className="btn quiet" to="/habitos">Ver tudo</Link></div>
            {all.length === 0
              ? <div style={{ marginTop: 6 }}><p className="muted">Comece com um ou dois. Dá para aumentar depois.</p>
                <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => dialogs.habit(null)}><Icon name="mais" />&nbsp;Novo hábito</button></div>
              : <HabitWeek mini habits={all.slice(0, 6)} onEdit={dialogs.habit} />}
          </section>}
          {has('metas') && <section className="card">
            <div className="cardhead"><h2 className="dothead">{years.length === 1 ? `Metas ${years[0]}` : 'Metas'}</h2><Link className="btn quiet" to="/metas">Ver tudo</Link></div>
            {goals.length === 0 ? <p className="muted">O que você quer alcançar aparece aqui.</p>
              : <GoalList views={goals.slice(0, 4)} onOpen={(goal) => void navigate('/metas', { state: { goal } })} />}
          </section>}
          {has('financeiro') && <MoneyCard />}
          {has('saude') && <section className="card" id="agua" style={{ scrollMarginTop: 20 }}>
            <div className="cardhead"><h2 className="dothead">Saúde</h2><Link className="btn quiet" to="/saude">Ver tudo</Link></div>
            <p className="muted"><span className="num" style={{ fontSize: 30, color: 'var(--text)' }}>{ml.toLocaleString('pt-BR')}</span> ml de {state.settings.water.toLocaleString('pt-BR')}</p>
            <Cups />
            <p className="muted" style={{ margin: '10px 0 18px' }}>Toque no copo para marcar</p>
            <p className="muted" style={{ marginBottom: 14, fontSize: 15 }}>Sono da semana{slept.length > 0 && ` · média ${formatMinutes(Math.round(slept.reduce((a, b) => a + b, 0) / slept.length))}`}</p>
            <Nights />
          </section>}
          {has('leituras') && <section className="card">
            <div className="cardhead"><h2 className="dothead">Lendo agora</h2><Link className="btn quiet" to="/leituras">Ver tudo</Link></div>
            {book ? <><p style={{ fontWeight: 600 }}>{book.title}</p>{book.pages && <div style={{ margin: '12px 0 8px' }}><Bar ratio={book.page / book.pages} color="var(--lilas)" /></div>}<p className="muted">{pageText(book)}</p></> : <p className="muted">Nenhum livro aberto.</p>}
          </section>}
          {has('notas') && <section className="card">
            <div className="cardhead"><h2 className="dothead">Notas recentes</h2><Link className="btn quiet" to="/notas">Ver tudo</Link></div>
            {notes.length ? <div>{notes.map((n) => <Link key={n.id} className="noteitem" style={{ margin: '0 -14px' }} to={`/notas/${n.id}`}><b>{noteTitle(n)}</b></Link>)}</div> : <p className="muted">Nenhuma nota ainda.</p>}
          </section>}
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
      <div className="cardhead"><h2 className="dothead">Financeiro de {monthName(today)}</h2><Link className="btn quiet" to="/financeiro">Ver tudo</Link></div>
      {data ? <><Alerts alerts={data.alerts} /><Totals t={data} cash={data.cash} /><SpendList items={data.categories.slice(0, 5)} /></> : <p className="muted" role="status">{error ? 'Sem conexão com o banco agora.' : 'Buscando…'}</p>}
    </section>
  )
}
