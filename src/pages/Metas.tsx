import { useState } from 'react'
import { goalsAverage, type GoalView } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { useGoals } from '../data/useGoals'
import { AREA_LABEL, type Goal, type GoalArea } from '../data/types'
import { shortDate } from '../lib/dates'
import { GoalDialog, readNumber } from '../ui/GoalDialog'
import { Bar, Dialog, goalColor, Icon, Ring } from '../ui/kit'
import { Header } from './Header'

const areaName = (a: GoalArea) => (a === 'dinheiro' ? 'Dinheiro' : AREA_LABEL[a])
const percent = (v: GoalView) => (v.value === null ? '' : `${Math.round(Math.min(1, v.ratio) * 100)}%`)
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Uma visão só: o círculo geral e uma barra por meta. O resto fica dentro da meta. */
export function Metas() {
  const { state, act } = useLife()
  const views = useGoals()
  const [form, setForm] = useState<{ goal: Goal | null } | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const avg = goalsAverage(views)
  const years = [...new Set(views.map((v) => v.goal.dueOn.slice(0, 4)))]
  const areas = new Set(views.map((v) => v.goal.area)).size
  const archived = state.goals.filter((g) => g.archived)
  const open = views.find((v) => v.goal.id === openId)
  return (
    <>
      <Header title={years.length === 1 ? `Metas ${years[0]}` : 'Metas'} sub="O que você quer alcançar" />
      <div className="aside-left">
        <section className="card">
          <h2>No geral</h2>
          <div className="overall">
            <Ring ratio={avg.ratio} color="var(--rosa)" size={116} font={23} />
            <div><p className="num" style={{ fontSize: 28 }}>{views.length}</p><p className="muted">{views.length === 1 ? 'meta ativa' : 'metas ativas'}{views.length > 0 && ` em ${count(areas, 'área', 'áreas')}`}</p></div>
          </div>
          <button type="button" className="btn pri" style={{ width: '100%' }} onClick={() => setForm({ goal: null })}><Icon name="mais" />&nbsp;Nova meta</button>
        </section>
        <section className="card">
          <h2>Por área</h2>
          {views.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Nenhuma meta ainda. Ex.: guardar R$ 5.000, conseguir uma vaga, ler 12 livros.</p> : (
            <ul className="goals">{views.map((v) => (
              <li key={v.goal.id}>
                <button type="button" onClick={() => setOpenId(v.goal.id)} aria-label={`${v.goal.title}, ${areaName(v.goal.area)}, ${percent(v) || 'sem número agora'}`}>
                  <small>{areaName(v.goal.area)}</small>
                  <span><b>{v.goal.title}</b><span className="muted">{percent(v)}</span></span>
                  <Bar ratio={v.ratio} color={goalColor(v.goal.area)} />
                </button>
              </li>
            ))}</ul>
          )}
          {views.length > 0 && <p className="muted" style={{ marginTop: 14 }}>Toque numa meta para atualizar.</p>}
        </section>
      </div>
      {archived.length > 0 && (
        <section className="card"><h2>Arquivadas</h2>
          <ul style={{ marginTop: 6 }}>{archived.map((g) => <li className="row" key={g.id}><span className="grow">{g.title}</span><button type="button" className="btn quiet" onClick={() => act('De volta à lista', { t: 'set', list: 'goals', id: g.id, patch: { archived: false } })}>Reativar</button></li>)}</ul>
        </section>
      )}
      {open && !form && <GoalDetail v={open} onClose={() => setOpenId(null)} onEdit={() => { setForm({ goal: open.goal }); setOpenId(null) }} />}
      {form && <GoalDialog goal={form.goal} onClose={() => setForm(null)} />}
    </>
  )
}

function GoalDetail({ v, onEdit, onClose }: { v: GoalView; onEdit(): void; onClose(): void }) {
  const { act, today, state } = useLife()
  const [text, setText] = useState('')
  const g = v.goal
  const n = readNumber(text)
  const habit = state.habits.find((h) => h.id === g.habitId)
  const from = { manual: '', habito: `Atualiza sozinha quando você marca ${habit ? `“${habit.name}”` : 'o hábito'} em Hábitos.`, livros: 'Atualiza sozinha quando você termina um livro em Leituras.', guardado: 'Atualiza sozinha com o saldo dos seus cofrinhos.' }[g.source]
  return (
    <Dialog label={g.title} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{g.title}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <Ring ratio={v.ratio} color={goalColor(g.area)} size={104} font={22} />
          <div style={{ minWidth: 0 }}><p style={{ fontWeight: 600 }}>{v.text}</p><p className="muted">{v.pace}</p><p className="muted">Até {shortDate(g.dueOn)}/{g.dueOn.slice(0, 4)}</p></div>
        </div>
        {g.source === 'manual' ? (
          <form className="field" onSubmit={(e) => { e.preventDefault(); if (n === null || n < 0) return; act('Meta atualizada', { t: 'set', list: 'goals', id: g.id, patch: { progress: Math.round(n * 100) / 100 } }); setText('') }}>
            <label htmlFor="ja-fiz">{g.unit === '%' ? 'Quanto já avancei, de 0 a 100' : `Quanto já fiz${g.unit ? ` (${g.unit})` : ''}`}</label>
            <span style={{ display: 'flex', gap: 8 }}><input id="ja-fiz" className="input num" inputMode="decimal" autoComplete="off" placeholder={String(g.progress).replace('.', ',')} value={text} onChange={(e) => setText(e.target.value)} />
              <button className="btn pri" disabled={n === null || n < 0}>Atualizar</button></span>
          </form>
        ) : <p className="muted">{from}</p>}
        {g.nextStep && <div><p className="muted">Próximo passo</p><p>{g.nextStep}</p></div>}
        <div className="pairbtn">
          {g.nextStep && <button type="button" className="btn" onClick={() => { act('Levado para hoje', { t: 'task.add', task: newTask({ title: g.nextStep!, dueOn: today, area: g.area === 'dinheiro' ? 'pessoal' : g.area }) }); onClose() }}>Levar para hoje</button>}
          <button type="button" className="btn" onClick={onEdit}>Editar meta</button>
        </div>
      </div>
    </Dialog>
  )
}
