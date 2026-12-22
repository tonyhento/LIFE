import { useState } from 'react'
import { goalsAverage, type GoalView } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { useGoals } from '../data/useGoals'
import { AREA_LABEL, type Goal } from '../data/types'
import { dayOfYear, shortDate } from '../lib/dates'
import { GoalDialog, readNumber } from '../ui/GoalDialog'
import { goalColor, Icon, Ring } from '../ui/kit'
import { Header } from './Header'

export function Metas() {
  const { state, today, act } = useLife()
  const views = useGoals()
  const [open, setOpen] = useState<{ goal: Goal | null } | null>(null)
  const avg = goalsAverage(views)
  const y = dayOfYear(today)
  const archived = state.goals.filter((g) => g.archived)
  return (
    <>
      <Header title="Metas" sub={`O ano está em ${Math.round((y.day / y.total) * 100)}%`} />
      <section className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <Ring ratio={avg.ratio} color="var(--rosa)" size={116} font={25} mark={avg.count ? avg.expected : undefined} />
        <div style={{ flex: '1 1 150px' }}><h2 style={{ fontSize: 20 }}>No geral</h2>
          <p className="muted" style={{ marginTop: 6, maxWidth: '46ch' }}>{avg.count ? `Média ${avg.count === 1 ? 'da sua meta' : `das suas ${avg.count} metas`}. O traço marca ${Math.round(avg.expected * 100)}%, o ritmo esperado para hoje.` : 'Escolha poucas metas, com número e prazo. O círculo mostra se você está no ritmo.'}</p></div>
        <button type="button" className="btn pri" onClick={() => setOpen({ goal: null })}><Icon name="mais" />&nbsp;Nova meta</button>
      </section>
      {views.map((v) => <GoalCard key={v.goal.id} v={v} onEdit={() => setOpen({ goal: v.goal })} />)}
      {archived.length > 0 && (
        <section className="card"><h2>Arquivadas</h2>
          <ul style={{ marginTop: 6 }}>{archived.map((g) => <li className="row" key={g.id}><span className="grow">{g.title}</span><button type="button" className="btn quiet" onClick={() => act('De volta à lista', { t: 'set', list: 'goals', id: g.id, patch: { archived: false } })}>Reativar</button></li>)}</ul>
        </section>
      )}
      {open && <GoalDialog goal={open.goal} onClose={() => setOpen(null)} />}
    </>
  )
}

function GoalCard({ v, onEdit }: { v: GoalView; onEdit(): void }) {
  const { act, today } = useLife()
  const [text, setText] = useState('')
  const g = v.goal
  const n = readNumber(text)
  return (
    <section className="card goal" aria-label={g.title}>
      <div>
        <Ring ratio={v.ratio} color={goalColor(g.area)} size={104} font={22} mark={v.expected} />
        <div style={{ minWidth: 0 }}><p className="muted">{g.area === 'dinheiro' ? 'Dinheiro' : AREA_LABEL[g.area]} · até {shortDate(g.dueOn)}/{g.dueOn.slice(0, 4)}</p><h2>{g.title}</h2><p>{v.text}</p><p className="muted">{v.pace}</p></div>
      </div>
      <div>
        {g.source === 'manual' && v.ratio < 1 && (
          <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (!n) return; act('Andamento atualizado', { t: 'set', list: 'goals', id: g.id, patch: { progress: Math.max(0, Math.round((g.progress + n) * 100) / 100) } }); setText('') }}>
            <input className="input" inputMode="decimal" aria-label={`Somar em ${g.title}`} placeholder={`Somar${g.unit ? ` ${g.unit}` : ''}`} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn" disabled={!n}>Somar</button>
          </form>
        )}
        {g.nextStep && <div><p className="muted">Próximo passo</p><p>{g.nextStep}</p></div>}
        <div className="pairbtn">
          {g.nextStep && <button type="button" className="btn" onClick={() => act('Levado para hoje', { t: 'task.add', task: newTask({ title: g.nextStep!, dueOn: today, area: g.area === 'dinheiro' ? 'pessoal' : g.area }) })}>Levar para hoje</button>}
          <button type="button" className="btn" aria-label={`Editar ${g.title}`} onClick={onEdit}>Editar</button>
        </div>
      </div>
    </section>
  )
}
