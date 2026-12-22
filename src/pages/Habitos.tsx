import { activeHabits, habitItem, todayHabits } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey } from '../data/types'
import { addDays, dayName, formatMinutes } from '../lib/dates'
import { useHealth } from '../ui/Health'
import { areaColor, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { Header } from './Header'

const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function Habitos() {
  const { state, today, act } = useLife()
  const dialogs = useDialogs()
  const health = useHealth()
  const habits = activeHabits(state)
  const now = todayHabits(state, today)
  const done = now.filter((h) => state.logs[logKey(h.id, today)] === 'feito').length
  const routines = state.habits.filter((h) => h.kind === 'rotina' && !h.archived)
  const archived = state.habits.filter((h) => h.archived)
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <>
      <Header title="Hábitos" sub="O que você repete no dia a dia" />
      <div className="aside-right">
        <section className="card">
          <h2>Últimos 7 dias</h2>
          {habits.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Nenhum hábito ainda. Comece com um ou dois. Ex.: treinar, ler 10 páginas, dormir cedo.</p> : <>
            <div className="habits">
              <div className="habitrow" aria-hidden="true"><span /><div className="week">{days.map((d) => <span key={d} className="letter">{d === today ? 'Hoje' : 'DSTQQSS'[new Date(`${d}T12:00`).getDay()]}</span>)}</div></div>
              {habits.map((h) => (
                <div className="habitrow" key={h.id} role="group" aria-label={h.name}>
                  <button type="button" className="name" onClick={() => dialogs.habit(h)} aria-label={`Editar ${h.name}`}>{h.name}</button>
                  <div className="week">{days.map((d) => {
                    const s = state.logs[logKey(h.id, d)]
                    return <button key={d} type="button" className="sq" role="checkbox" aria-checked={s === 'feito'} data-hoje={d === today || undefined} data-pulado={s === 'pulado' || undefined}
                      aria-label={`${h.name}, ${d === today ? 'hoje' : dayName(d)}${s === 'pulado' ? ', pulado' : ''}`}
                      onClick={() => health.toggle(habitItem(state, h, d), d, s !== 'feito', null)} />
                  })}</div>
                </div>
              ))}
            </div>
            <p className="muted" style={{ marginTop: 16 }}>Toque no quadrado para marcar. Toque no nome para editar.</p>
          </>}
        </section>
        <section className="card">
          <h2>Hoje</h2>
          <div className="overall">
            <Ring ratio={now.length ? done / now.length : 0} color="var(--verde)" size={116} font={23} />
            <div><p className="num" style={{ fontSize: 28 }}>{done}/{now.length}</p><p className="muted">hábitos feitos</p></div>
          </div>
          <button type="button" className="btn pri" style={{ width: '100%' }} onClick={() => dialogs.habit(null)}><Icon name="mais" />&nbsp;Novo hábito</button>
        </section>
      </div>
      {routines.length > 0 && (
        <section className="card"><h2>Rotinas</h2><p className="muted">Ocupam o dia, mas não contam nos círculos de hábitos.</p>
          <ul style={{ marginTop: 6 }}>{routines.map((h) => (
            <li className="row" key={h.id}><span className="dot" style={{ background: areaColor(h.area) }} />
              <button type="button" className="grow" onClick={() => dialogs.habit(h)} aria-label={`Editar ${h.name}`}><span>{h.name}</span><small>{[[1, 2, 3, 4, 5, 6, 0].filter((d) => h.days.includes(d)).map((d) => SHORT[d]).join(', '), h.time, h.duration && formatMinutes(h.duration)].filter(Boolean).join(' · ')}</small></button></li>
          ))}</ul>
        </section>
      )}
      {archived.length > 0 && (
        <section className="card"><h2>Arquivados</h2>
          <ul style={{ marginTop: 6 }}>{archived.map((h) => (
            <li className="row" key={h.id}><span className="grow">{h.name}</span><button type="button" className="btn quiet" onClick={() => act('De volta à lista', { t: 'habit.set', id: h.id, patch: { archived: false } })}>Reativar</button></li>
          ))}</ul>
        </section>
      )}
      {dialogs.node}
    </>
  )
}
