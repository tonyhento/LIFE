import { activeHabits, monthRatio, todayHabits, weekCount, weekRatio } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey } from '../data/types'
import { dayName, formatMinutes, shortDate, weekDays } from '../lib/dates'
import { AREA_COLOR, Icon, Ring } from '../ui/kit'
import { useDialogs } from '../ui/useDialogs'
import { Header } from './Header'

const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function Habitos() {
  const { state, today, act } = useLife()
  const dialogs = useDialogs()
  const habits = activeHabits(state)
  const now = todayHabits(state, today)
  const done = now.filter((h) => state.logs[logKey(h.id, today)] === 'feito').length
  const routines = state.habits.filter((h) => h.kind === 'rotina' && !h.archived)
  const archived = state.habits.filter((h) => h.archived)
  const week = weekDays(today)
  return (
    <>
      <Header title="Hábitos" sub={`Semana de ${shortDate(week[0])} a ${shortDate(week[6])}`} />
      <section className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
        <Ring ratio={now.length ? done / now.length : 0} color="var(--verde)" size={116} font={25} />
        <div style={{ flex: '1 1 160px' }}>
          <h2 style={{ fontSize: 20 }}>{now.length ? `${done} de ${now.length} hoje` : 'Nenhum hábito para hoje'}</h2>
          <p className="muted" style={{ marginTop: 6, maxWidth: '46ch' }}>Na semana: {Math.round(weekRatio(state, today) * 100)}% das suas metas. O círculo de cada hábito fecha quando você bate a meta da semana.</p>
        </div>
        <button type="button" className="btn pri" onClick={() => dialogs.habit(null)}><Icon name="mais" />&nbsp;Novo</button>
      </section>
      {habits.length === 0
        ? <section className="card"><p>Você ainda não tem hábitos.</p><p className="muted" style={{ marginTop: 6 }}>Comece com um ou dois. A meta é por semana: falhar um dia não zera nada.</p></section>
        : (
          <section className="card">
            {habits.map((h) => {
              const month = monthRatio(state, h, today)
              const n = weekCount(state, h, today)
              return (
                <div className="habit" key={h.id}>
                  <button type="button" onClick={() => dialogs.habit(h)} aria-label={`Editar ${h.name}`}>
                    <Ring ratio={n / h.goal} color="var(--verde)" size={58} font={13} />
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b style={{ fontWeight: 650 }}>{h.name}</b><span className="muted" style={{ display: 'block' }}>{n} de {h.goal} na semana{month !== null && `. ${Math.round(month * 100)}% no mês`}</span></span>
                  </button>
                  <div className="week">
                    {week.map((d) => {
                      const s = state.logs[logKey(h.id, d)]
                      const name = dayName(d)
                      return (
                        <div key={d}>
                          <button type="button" className="sq" role="checkbox" aria-checked={s === 'feito'} disabled={d > today} data-hoje={d === today || undefined} data-pulado={s === 'pulado' || undefined}
                            aria-label={`${h.name}, ${name}${s === 'pulado' ? ', pulado' : ''}`}
                            onClick={() => act(null, { t: 'log', habitId: h.id, day: d, status: s === 'feito' ? null : 'feito' })} />
                          {SHORT[new Date(`${d}T12:00`).getDay()]}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </section>
        )}
      {routines.length > 0 && (
        <section className="card"><h2>Rotinas</h2><p className="muted">Ocupam o dia, mas não contam nos círculos de hábitos.</p>
          <ul style={{ marginTop: 6 }}>{routines.map((h) => (
            <li className="row" key={h.id}><span className="dot" style={{ background: AREA_COLOR[h.area] }} />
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
