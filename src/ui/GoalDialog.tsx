import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { newGoal } from '../data/make'
import { AREA_LABEL, AREAS, type Goal, type GoalArea, type GoalSource } from '../data/types'
import { Dialog, Tiles } from './kit'

const SOURCES: { value: GoalSource; label: string }[] = [
  { value: 'manual', label: 'Eu atualizo' }, { value: 'habito', label: 'Um hábito' }, { value: 'livros', label: 'Livros lidos' }, { value: 'guardado', label: 'Dinheiro guardado' },
]
const HINT: Record<GoalSource, string> = {
  manual: 'Você muda o número quando avançar.', habito: 'Conta cada dia em que o hábito foi marcado.',
  livros: 'Conta os livros concluídos em Leituras.', guardado: 'Usa o saldo dos seus cofrinhos.',
}
export const readNumber = (t: string) => { const n = Number(t.trim().replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return t.trim() && Number.isFinite(n) ? n : null }
const show = (n: number) => String(n).replace('.', ',')

export function GoalDialog({ goal, onClose }: { goal: Goal | null; onClose(): void }) {
  const { act, today, state } = useLife()
  // em dezembro, uma meta nova já nasce para o ano seguinte
  const year = Number(today.slice(0, 4)) + (today.slice(5, 7) === '12' ? 1 : 0)
  const [title, setTitle] = useState(goal?.title ?? '')
  const [area, setArea] = useState<GoalArea>(goal?.area ?? 'pessoal')
  const [source, setSource] = useState<GoalSource>(goal?.source ?? 'manual')
  const habits = state.habits.filter((h) => h.kind === 'habito' && (!h.archived || h.id === goal?.habitId))
  const [habitId, setHabit] = useState(goal?.habitId ?? '')
  const [unit, setUnit] = useState(goal?.unit ?? '')
  const [target, setTarget] = useState(goal ? show(goal.target) : '')
  const [progress, setProgress] = useState(goal ? show(goal.progress) : '0')
  const [startsOn, setStart] = useState(goal?.startsOn ?? `${year}-01-01`)
  const [dueOn, setDue] = useState(goal?.dueOn ?? `${year}-12-31`)
  const [next, setNext] = useState(goal?.nextStep ?? '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  function save(e: FormEvent) {
    e.preventDefault()
    const n = readNumber(target)
    const p = source === 'manual' ? readNumber(progress) : (goal?.progress ?? 0)
    if (!title.trim()) return setError('Dê um nome para a meta.')
    if (!n || n <= 0) return setError('Quanto você quer alcançar? Digite um número.')
    if (p === null || p < 0) return setError('O andamento precisa ser um número.')
    if (source === 'habito' && !habitId) return setError('Escolha o hábito que conta para a meta.')
    if (!startsOn || !dueOn || dueOn <= startsOn) return setError('O prazo precisa terminar depois do começo.')
    const fields = {
      title: title.trim(), area, source, habitId: source === 'habito' ? habitId : null, unit: source === 'manual' ? unit.trim() : '',
      target: Math.round(n * 100) / 100, progress: Math.round(p * 100) / 100, startsOn, dueOn, nextStep: next.trim() || null,
    }
    if (goal) act('Meta salva', { t: 'set', list: 'goals', id: goal.id, patch: fields })
    else act('Meta criada', { t: 'add', list: 'goals', item: newGoal({ ...fields, position: state.goals.length }) })
    onClose()
  }
  const label = goal ? 'Editar meta' : 'Nova meta'
  return (
    <Dialog label={label} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2>{label}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Meta<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Guardar R$ 5.000 até dezembro" autoFocus={!goal} /></label>
        <div><Tiles label="Como contar" options={SOURCES} value={source} onChange={(v) => {
          setSource(v)
          if (v === 'guardado') setArea('dinheiro')
          if (v === 'livros') { setArea('leitura'); if (!target) setTarget(String(state.settings.books)) }
        }} /><p className="muted" style={{ marginTop: 8 }}>{HINT[source]}</p></div>
        {source === 'habito' && (habits.length
          ? <Tiles label="Hábito" options={habits.map((h) => ({ value: h.id, label: h.name }))} value={habitId} onChange={(id) => { setHabit(id); const h = habits.find((x) => x.id === id); if (h) setArea(h.area) }} />
          : <p className="error">Você ainda não tem hábitos. Crie um em Hábitos primeiro.</p>)}
        <div className="two">
          <label className="field">Quero chegar em{source === 'guardado' && ' (R$)'}<input className="input num" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={source === 'guardado' ? '5.000' : '160'} /></label>
          {source === 'manual' && <label className="field">Já fiz<input className="input num" inputMode="decimal" value={progress} onChange={(e) => setProgress(e.target.value)} /></label>}
          {source === 'manual' && <label className="field" style={{ gridColumn: '1 / -1' }}>Unidade (opcional)<input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} placeholder="horas, candidaturas, km, R$" /></label>}
          <label className="field">Começa<input className="input" type="date" value={startsOn} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">Termina<input className="input" type="date" value={dueOn} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        <Tiles<GoalArea> label="Área" options={[...AREAS.map((a) => ({ value: a as GoalArea, label: AREA_LABEL[a] })), { value: 'dinheiro' as GoalArea, label: 'Dinheiro' }]} value={area} onChange={setArea} />
        <label className="field">Próximo passo (opcional)<input className="input" value={next} onChange={(e) => setNext(e.target.value)} maxLength={160} placeholder="Enviar 2 candidaturas" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
        {goal && (
          <div className="actions" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn quiet" onClick={() => { act('Meta arquivada', { t: 'set', list: 'goals', id: goal.id, patch: { archived: true } }); onClose() }}>Arquivar</button>
            <button type="button" className="btn quiet danger" onClick={() => { if (!confirm) return setConfirm(true); act('Meta excluída', { t: 'del', list: 'goals', id: goal.id }); onClose() }}>{confirm ? 'Confirmar exclusão' : 'Excluir'}</button>
          </div>
        )}
      </form>
    </Dialog>
  )
}
