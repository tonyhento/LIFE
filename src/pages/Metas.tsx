import { useState } from 'react'
import { useLocation } from 'react-router'
import { formatKm, formatPace, formatTime, goalsAverage, isOpenGoal, isStepped, runsOf, type GoalView } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { guessHealth } from '../data/capture'
import { useGoals } from '../data/useGoals'
import { HEALTH_AREA, type Goal, type GoalSource } from '../data/types'
import { shortDate } from '../lib/dates'
import { readNumber } from '../lib/number'
import { GoalDialog } from '../ui/GoalDialog'
import { GoalSteps } from '../ui/GoalSteps'
import { GoalList } from '../ui/GoalList'
import { usePageMenu } from '../ui/PageMenu'
import { useHealth } from '../ui/Health'
import { areaColor, Dialog, Icon, Pills, Ring } from '../ui/kit'
import { Header } from './Header'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Uma visão só: o círculo geral e uma barra por meta. O resto fica dentro da meta. */
export function Metas() {
  const { state, act } = useLife()
  const views = useGoals()
  const [form, setForm] = useState<{ goal: Goal | null } | null>(null)
  const [openId, setOpenId] = useState<string | null>((useLocation().state as { goal?: string } | null)?.goal ?? null)
  const avg = goalsAverage(views)
  const health = useHealth()
  usePageMenu({ title: 'Metas', actions: [{ label: 'Nova meta', run: () => setForm({ goal: null }) }, { label: 'Anotar corrida', run: () => health.run() }] })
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
            <GoalList views={views} onOpen={setOpenId} />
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

/** Meta sem número: ninguém digita porcentagem, só diz em que pé está. */
const STEPS = [{ value: 0, label: 'No começo' }, { value: 25, label: '25%' }, { value: 50, label: 'Metade' }, { value: 75, label: '75%' }, { value: 100, label: 'Alcançada' }]

function GoalDetail({ v, onEdit, onClose }: { v: GoalView; onEdit(): void; onClose(): void }) {
  const { act, today, state } = useLife()
  const [text, setText] = useState('')
  const g = v.goal
  const n = readNumber(text)
  const mark = (progress: number, done: string) => act(done, { t: 'set', list: 'goals', id: g.id, patch: { progress } })
  const habit = state.habits.find((h) => h.id === g.habitId)
  const health = useHealth()
  const runs = g.source === 'corrida' || g.source === 'km' ? runsOf(state, g) : null
  const from: Record<GoalSource, string> = {
    corrida: 'Vale a maior distância que você já correu de uma vez.', km: 'Soma todas as suas corridas.', treinos: 'Conta cada dia com treino concluído, em Saúde ou numa tarefa.',
    agua: 'Conta os dias em que você bateu a meta de água.', sono: 'Conta as noites em que você bateu a meta de sono.', manual: '', habito: `Atualiza sozinha quando você marca ${habit ? `“${habit.name}”` : 'o hábito'} em Hábitos.`, livros: 'Atualiza sozinha quando você termina um livro em Leituras.', guardado: 'Atualiza sozinha com o saldo dos seus cofrinhos.',
  }
  return (
    <Dialog label={g.title} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{g.title}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <Ring ratio={v.ratio} color={areaColor(g.area)} size={104} font={22} />
          <div style={{ minWidth: 0 }}><p style={{ fontWeight: 600 }}>{v.text}</p><p className="muted">{v.pace}</p><p className="muted">{today < g.startsOn ? `Conta a partir de ${shortDate(g.startsOn)}` : `Até ${shortDate(g.dueOn)}`}</p></div>
        </div>
        {isStepped(g) ? null : g.source === 'manual' && isOpenGoal(g) ? <Pills label="Como está" options={STEPS} value={g.progress} onChange={(p) => mark(p, p >= 100 ? 'Meta alcançada!' : 'Meta atualizada')} />
        : g.source === 'manual' ? (
          <form className="field" onSubmit={(e) => { e.preventDefault(); if (n === null || n < 0) return; act('Meta atualizada', { t: 'set', list: 'goals', id: g.id, patch: { progress: Math.round(n * 100) / 100 } }); setText('') }}>
            <label htmlFor="ja-fiz">{`Quanto já fiz${g.unit ? ` (${g.unit})` : ''}`}</label>
            <span style={{ display: 'flex', gap: 8 }}><input id="ja-fiz" className="input num" inputMode="decimal" autoComplete="off" placeholder={String(g.progress).replace('.', ',')} value={text} onChange={(e) => setText(e.target.value)} />
              <button className="btn pri" disabled={n === null || n < 0}>Atualizar</button></span>
          </form>
        ) : <p className="muted">{from[g.source]}</p>}
        {g.source === 'habito' && isOpenGoal(g) && (g.progress >= 100
          ? <button type="button" className="btn" onClick={() => mark(0, 'Meta reaberta')}>Ainda não alcancei</button>
          : <button type="button" className="btn pri" onClick={() => mark(100, 'Meta alcançada!')}>Alcancei a meta</button>)}
        {runs && (
          <div>
            {runs.length > 0 && <ul>{runs.slice(0, 4).map((r) => <li className="row" key={r.id}><button type="button" className="grow" onClick={() => health.run(r)} aria-label={`Editar corrida de ${shortDate(r.day)}`}><span style={{ fontWeight: 600 }}>{formatKm(r.meters)}{r.seconds ? ` em ${formatTime(r.seconds)}` : ''}</span><small>{[shortDate(r.day), formatPace(r)].filter(Boolean).join(' · ')}</small></button></li>)}</ul>}
            <button type="button" className="btn pri" style={{ width: '100%', marginTop: runs.length ? 12 : 0 }} onClick={() => health.run()}>Anotar corrida</button>
          </div>
        )}
        <GoalSteps key={g.id} g={g} />
        <div className="pairbtn">
          {g.nextStep && <button type="button" className="btn" onClick={() => { act('Levado para hoje', { t: 'task.add', task: newTask({ title: g.nextStep!, dueOn: today, area: g.area === 'dinheiro' ? 'pessoal' : g.area, ...(g.area === HEALTH_AREA ? guessHealth(g.nextStep!) : {}) }) }); onClose() }}>Levar passo para hoje</button>}
          <button type="button" className="btn" onClick={onEdit}>Editar meta</button>
        </div>
      </div>
    </Dialog>
  )
}
