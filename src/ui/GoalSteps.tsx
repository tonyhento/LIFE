import { useState, type FormEvent } from 'react'
import { finalStep, goalSteps, isStepped, isTestOpen, withSteps } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import type { Goal, GoalStep } from '../data/types'
import { shortDate } from '../lib/dates'
import { Check, Icon } from './kit'

/** O que fazer para chegar na meta. Na meta sem número, os passos somam 90% e o teste final fecha os 100%. */
export function GoalSteps({ g }: { g: Goal }) {
  const { act, today } = useLife()
  const [text, setText] = useState('')
  const steps = goalSteps(g)
  const final = finalStep(g)
  const stepped = isStepped(g)
  const reached = g.progress >= 100
  const ready = isTestOpen(g)
  // com passo em aberto, um "Passei" de antes deixa de valer: o teste é sempre depois do último passo
  const save = (say: string, next: GoalStep[]) => act(say, { t: 'set', list: 'goals', id: g.id, patch: { ...withSteps(g, next), ...(stepped && reached && !(ready && next.every((s) => s.done)) ? { progress: 0 } : {}) } })
  function add(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    save('Passo adicionado', [...steps, { id: crypto.randomUUID(), text: text.trim(), done: null }])
    setText('')
  }
  return (
    <section aria-label="Passos">
      <div className="cardhead"><b style={{ fontWeight: 650 }}>Passos</b>{steps.length > 0 && <span className="muted">{steps.filter((s) => s.done).length} de {steps.length}</span>}</div>
      {steps.length > 0 && <ul>{steps.map((s) => (
        <li className="row" key={s.id} data-s={s.done ? 'feito' : undefined}>
          <Check on={!!s.done} label={`${s.done ? 'Reabrir' : 'Concluir'}: ${s.text}`} onToggle={() => save(s.done ? 'Passo reaberto' : 'Passo concluído', steps.map((x) => (x.id === s.id ? { ...x, done: x.done ? null : today } : x)))} />
          <span className="grow" style={{ overflowWrap: 'anywhere' }}><span>{s.text}</span>{s.done && <small>concluído em {shortDate(s.done)}</small>}</span>
          <button type="button" className="iconbtn" aria-label={`Excluir passo: ${s.text}`} onClick={() => save('Passo excluído', steps.filter((x) => x.id !== s.id))}><Icon name="fechar" size={16} /></button>
        </li>
      ))}</ul>}
      {stepped && !ready && <p className="muted" style={{ marginTop: 10 }}>Conclua todos os passos para liberar o teste final.</p>}
      {stepped && ready && (
        <div className="row finalstep">
          <span className="grow"><span style={{ fontWeight: 600 }}>Teste final</span><small>{final?.text ? `${final.text}. ` : ''}{reached ? 'Meta alcançada.' : 'Vale os últimos 10%.'}</small></span>
          <button type="button" className={reached ? 'btn' : 'btn pri'} onClick={() => act(reached ? 'Meta reaberta' : 'Meta alcançada!', { t: 'set', list: 'goals', id: g.id, patch: { progress: reached ? 0 : 100 } })}>{reached ? 'Reabrir' : 'Passei'}</button>
        </div>
      )}
      {steps.length < 50 && <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <input className="input" style={{ minWidth: 0 }} aria-label="Novo passo" value={text} onChange={(e) => setText(e.target.value)} maxLength={160} placeholder={steps.length ? 'Mais um passo' : 'Ex.: terminar o curso'} autoComplete="off" />
        <button className="btn" disabled={!text.trim()}>Adicionar</button>
      </form>}
    </section>
  )
}
