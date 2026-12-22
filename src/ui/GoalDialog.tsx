import { useState, type FormEvent } from 'react'
import { goalUnit } from '../data/areas'
import { guessGoal } from '../data/capture'
import { useLife } from '../data/LifeProvider'
import { newGoal } from '../data/make'
import { HEALTH_AREA, type Goal, type GoalArea, type GoalSource } from '../data/types'
import { readNumber } from '../lib/number'
import { AreaPicker } from './AreaPicker'
import { Dialog, Tiles } from './kit'

const SOURCES: { value: GoalSource; label: string }[] = [
  { value: 'manual', label: 'Eu mesmo' }, { value: 'habito', label: 'Um hábito' }, { value: 'livros', label: 'Livros lidos' }, { value: 'guardado', label: 'Dinheiro guardado' },
]
/** Área Saúde: o que os registros contam, sem precisar abrir Mais opções. */
const HEALTH: { value: GoalSource; label: string }[] = [
  { value: 'corrida', label: 'Distância numa corrida' }, { value: 'km', label: 'Km somados' }, { value: 'treinos', label: 'Treinos' },
  { value: 'agua', label: 'Água' }, { value: 'sono', label: 'Sono' }, { value: 'manual', label: 'Outra coisa' },
]
const isHealth = (s: GoalSource) => s !== 'manual' && HEALTH.some((h) => h.value === s)
const HINT: Record<GoalSource, string> = {
  manual: 'Você muda o número quando avançar.', habito: 'Conta cada dia em que o hábito foi marcado.',
  livros: 'Conta os livros concluídos em Leituras.', guardado: 'Usa o saldo dos seus cofrinhos.',
  corrida: 'Vale a sua maior corrida. Ex.: correr 5 km de uma vez. Ao anotar uma de 2 km, a meta vai para 40%.', km: 'Soma os quilômetros de todas as corridas.',
  treinos: 'Conta cada dia com treino concluído.', agua: 'Conta os dias em que você bateu a meta de água.', sono: 'Conta as noites em que você bateu a meta de sono.',
}
const show = (n: number) => String(n).replace('.', ',')

export function GoalDialog({ goal, onClose }: { goal: Goal | null; onClose(): void }) {
  const { act, today, state } = useLife()
  // em dezembro, uma meta nova vai até o fim do ano seguinte e já começa a contar hoje
  const december = today.slice(5, 7) === '12'
  const year = Number(today.slice(0, 4)) + (december ? 1 : 0)
  const [title, setTitle] = useState(goal?.title ?? '')
  // enquanto você não mexer, a meta se preenche pelo nome: "Correr 5 km" vira Saúde, corrida, 5
  const [touched, setTouched] = useState(!!goal)
  const guess = touched ? null : guessGoal(title)
  const [ownArea, setArea] = useState<GoalArea>(goal?.area ?? 'pessoal')
  const [ownSource, setSource] = useState<GoalSource>(goal?.source ?? 'manual')
  const area = guess?.area ?? ownArea
  const source = guess?.source ?? ownSource
  const habits = state.habits.filter((h) => h.kind === 'habito' && (!h.archived || h.id === goal?.habitId))
  const [habitId, setHabit] = useState(goal?.habitId ?? '')
  const [unit, setUnit] = useState(goal && goal.unit !== '%' ? goal.unit : '')
  const [ownTarget, setTarget] = useState(goal && goal.unit !== '%' ? show(goal.target) : '')
  const target = guess?.target ?? ownTarget
  /** Ao mexer num campo, o que foi preenchido pelo nome fica e passa a ser seu. */
  function own() { if (guess) { setArea(guess.area); setSource(guess.source); setTarget(guess.target) } setTouched(true) }
  const [startsOn, setStart] = useState(goal?.startsOn ?? (december ? today : `${year}-01-01`))
  const [dueOn, setDue] = useState(goal?.dueOn ?? `${year}-12-31`)
  const [next, setNext] = useState(goal?.nextStep ?? '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [more, setMore] = useState(!!goal && goal.source !== 'manual' && !isHealth(goal.source))
  const auto = goalUnit({ source, unit: '' })

  function save(e: FormEvent) {
    e.preventDefault()
    // sem número: a meta anda em porcentagem
    const free = source === 'manual' && !target.trim()
    const n = free ? 100 : readNumber(target)
    if (!title.trim()) return setError('Dê um nome para a meta.')
    if (!n || n <= 0) return setError('Quanto você quer alcançar? Digite um número.')
    if (source === 'habito' && !habitId) { setMore(true); return setError('Escolha o hábito que conta para a meta.') }
    if (!startsOn || !dueOn || dueOn <= startsOn) { setMore(true); return setError('O prazo precisa terminar depois do começo.') }
    const fields = {
      title: title.trim(), area, source, habitId: source === 'habito' ? habitId : null, unit: free ? '%' : source === 'manual' ? unit.trim() : '',
      target: Math.round(n * 100) / 100, progress: goal?.progress ?? 0, startsOn, dueOn, nextStep: next.trim() || null,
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
        <AreaPicker money value={area} onChange={(a) => {
          own(); setArea(a)
          if (a !== HEALTH_AREA && isHealth(source)) setSource('manual')
        }} />
        {area === HEALTH_AREA && source !== 'habito' && <div><Tiles label="O que conta" options={HEALTH} value={source} onChange={(v) => {
          own(); setSource(v)
          if (v === 'manual') return
          if (!target) setTarget(guessGoal(title)?.target ?? '')
          if (startsOn > today) setStart(today) // o que você fizer hoje já conta
        }} />{source !== 'manual' && <p className="muted" style={{ marginTop: 8 }}>{HINT[source]}</p>}</div>}
        <div className="two">
          <label className="field">Quero chegar em{source === 'guardado' ? ' (R$)' : source !== 'manual' && auto ? ` (${auto})` : ''}<input className="input num" inputMode="decimal" value={target} onChange={(e) => { own(); setTarget(e.target.value) }} placeholder={source === 'guardado' ? '5.000' : source === 'corrida' ? '5' : '60'} /></label>
          {source === 'manual' && <label className="field">De quê<input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} placeholder="candidaturas" /></label>}
        </div>
        {source === 'manual' && <p className="muted">Não tem número? Deixe em branco e acompanhe em porcentagem.</p>}
        <details className="more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
          <summary>Mais opções</summary>
          <div className="stack" style={{ gap: 18, paddingTop: 14 }}>
            <div><Tiles label="Quem atualiza a meta" options={SOURCES} value={source} onChange={(v) => {
              own()
              setSource(v)
              if (v === 'guardado') setArea('dinheiro')
              if (v === 'livros') { setArea('leitura'); if (!target) setTarget(String(state.settings.books)) }
            }} />{!isHealth(source) && <p className="muted" style={{ marginTop: 8 }}>{HINT[source]}</p>}</div>
            {source === 'habito' && (habits.length
              ? <Tiles label="Hábito" options={habits.map((h) => ({ value: h.id, label: h.name }))} value={habitId} onChange={(id) => { setHabit(id); const h = habits.find((x) => x.id === id); if (h) setArea(h.area) }} />
              : <p className="error">Você ainda não tem hábitos. Crie um em Hábitos primeiro.</p>)}
            <div className="two">
              <label className="field">Começa<input className="input" type="date" value={startsOn} onChange={(e) => setStart(e.target.value)} /></label>
              <label className="field">Termina<input className="input" type="date" value={dueOn} onChange={(e) => setDue(e.target.value)} /></label>
            </div>
            <label className="field">Próximo passo<input className="input" value={next} onChange={(e) => setNext(e.target.value)} maxLength={160} placeholder="Enviar 2 candidaturas" /></label>
          </div>
        </details>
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
