import { useState, type FormEvent } from 'react'
import { pagesIn, reading } from '../data/areas'
import { guessHealth } from '../data/capture'
import { trainedDays } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { newHabit } from '../data/make'
import { HEALTH_AREA, logKey, type Area, type Habit } from '../data/types'
import { addDays, formatMinutes } from '../lib/dates'
import { AreaPicker } from './AreaPicker'
import { Dialog, DURATIONS, Pills } from './kit'

type Mark = 'so' | 'treino' | 'corrida' | 'agua'
export const DAYS = [[1, 'Seg'], [2, 'Ter'], [3, 'Qua'], [4, 'Qui'], [5, 'Sex'], [6, 'Sáb'], [0, 'Dom']] as const

export function HabitDialog({ habit, onClose }: { habit: Habit | null; onClose(): void }) {
  const { act, today, state } = useLife()
  const [kind, setKind] = useState<Habit['kind']>(habit?.kind ?? 'habito')
  const [name, setName] = useState(habit?.name ?? '')
  // enquanto você não escolher, a área e o "ao marcar" seguem o nome ("Treinar" já cai em Saúde, treino)
  const [pickedArea, setArea] = useState<Area | null>(habit?.area ?? null)
  const [pickedMark, setMark] = useState<Mark | null>(habit ? (habit.health && habit.health !== 'sono' ? habit.health : 'so') : null)
  const guess = guessHealth(name).health
  const guessed: Mark = guess && guess !== 'sono' ? guess : 'so'
  const area = pickedArea ?? (guessed === 'so' ? 'pessoal' : HEALTH_AREA)
  const mark = pickedMark ?? guessed
  const health = area === HEALTH_AREA && mark !== 'so' ? mark : null
  const pages = pagesIn(name, area)
  const books = reading(state)
  const book = books[0]
  const [days, setDays] = useState<number[]>(habit?.days ?? [])
  const [time, setTime] = useState(habit?.time ?? '')
  const [duration, setDuration] = useState(habit?.duration ? String(habit.duration) : '')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')

  function toggle(d: number) {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort()
    setDays(next)
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError('Dê um nome.')
    if (kind === 'rotina' && !days.length) return setError('Escolha em quais dias a rotina acontece.')
    if (time && !days.length) return setError('Para ter horário, escolha os dias da semana.')
    const fields = {
      kind, name: name.trim(), area, health, days, goal: days.length || 7,
      time: days.length && time ? time : null, duration: days.length && duration ? Number(duration) : null,
    }
    const id = habit?.id ?? crypto.randomUUID()
    // passou a ser treino ou água: os últimos dias em que você já cumpriu aparecem marcados
    const trained = !health || habit?.health === health ? new Set<string>() : health === 'treino' ? trainedDays(state)
      : new Set(health === 'agua' ? Object.keys(state.water).filter((d) => state.water[d] >= state.settings.water) : [])
    const past = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).filter((d) => trained.has(d) && state.logs[logKey(id, d)] !== 'feito')
      .map((day) => ({ t: 'log' as const, habitId: id, day, status: 'feito' as const }))
    if (habit) act('Salvo', { t: 'habit.set', id, patch: fields }, ...past)
    else act(kind === 'rotina' ? 'Rotina criada' : 'Hábito criado', { t: 'habit.add', habit: newHabit({ ...fields, id, startsOn: today, position: state.habits.length }) }, ...past)
    onClose()
  }
  const title = habit ? 'Editar' : 'Novo hábito ou rotina'
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <Pills<Habit['kind']> label="Tipo" options={[{ value: 'habito', label: 'Hábito' }, { value: 'rotina', label: 'Rotina' }]} value={kind} onChange={setKind} />
        <p className="muted">{kind === 'habito' ? 'Você marca quando faz. Ex.: treinar, ler, estudar.' : 'Só ocupa espaço no seu dia. Ex.: trabalho, faculdade.'}</p>
        <label className="field">Nome<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus={!habit} /></label>
        <AreaPicker value={area} onChange={setArea} />
        {area === HEALTH_AREA && <>
          <Pills<Mark> label="Ao marcar" options={[{ value: 'so', label: 'Só marcar' }, { value: 'treino', label: 'Treino da academia' }, { value: 'corrida', label: 'Anotar km e tempo' }, { value: 'agua', label: 'Meta de água' }]} value={mark} onChange={(v) => { setArea(HEALTH_AREA); setMark(v) }} />
          {mark === 'treino' && <p className="muted">Ligado aos exercícios: marcar em Hábitos, no Início, em Hoje ou em Saúde marca em todos.</p>}
          {mark === 'agua' && <p className="muted">Ligado aos copos: marca sozinho quando você chega em {state.settings.water.toLocaleString('pt-BR')} ml. Marcar aqui completa a água do dia. A meta fica em Ajustes.</p>}
        </>}
        {area === 'leitura' && kind === 'habito' && <p className="muted">{!pages ? 'Coloque a quantidade no nome (ex.: Ler 20 páginas) para o livro avançar sozinho ao marcar.'
          : books.length > 1 ? `Ao marcar, você escolhe qual livro leu e ele avança ${pages} páginas em Leituras.`
          : book ? `Ao marcar, ${book.title} avança ${pages} páginas em Leituras. Hoje você está na ${book.page}.` : `Ao marcar, o livro aberto em Leituras avança ${pages} páginas. Você ainda não tem um livro em Lendo agora.`}</p>}
        <div className="field">
          <span aria-hidden="true">Dias da semana{kind === 'habito' && ' (opcional)'}</span>
          <div className="pills" role="group" aria-label="Dias da semana">
            <button type="button" className="pill" aria-pressed={days.length === 7} onClick={() => setDays(days.length === 7 ? [] : [0, 1, 2, 3, 4, 5, 6])}>Todo dia</button>
            {DAYS.map(([d, l]) => <button key={d} type="button" className="pill" aria-pressed={days.includes(d)} onClick={() => toggle(d)}>{l}</button>)}
          </div>
          <span className="muted">{days.length ? 'Aparece na lista de Hoje nesses dias.' : kind === 'habito' ? 'Sem escolher, aparece na lista todos os dias, sem horário.' : ''}</span>
        </div>
        {days.length > 0 && (
          <div className="two">
            <label className="field">Horário<input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
            <label className="field">Duração
              <select className="input" value={duration} onChange={(e) => setDuration(e.target.value)}>
                <option value="">Sem duração</option>
                {[...new Set([...(duration ? [Number(duration)] : []), ...DURATIONS])].sort((a, b) => a - b).map((d) => <option key={d} value={d}>{formatMinutes(d)}</option>)}
              </select>
            </label>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="btn pri">Salvar</button>
          {habit && <button type="button" className="btn" onClick={() => { act(habit.archived ? 'De volta à lista' : 'Arquivado', { t: 'habit.set', id: habit.id, patch: { archived: !habit.archived } }); onClose() }}>{habit.archived ? 'Reativar' : 'Arquivar'}</button>}
          {habit && <button type="button" className="btn danger" onClick={() => { if (!confirm) return setConfirm(true); act('Excluído', { t: 'habit.del', id: habit.id }); onClose() }}>{confirm ? 'Confirmar exclusão' : 'Excluir'}</button>}
        </div>
        {confirm && <p className="muted" role="alert">Excluir apaga também todo o histórico. Arquivar guarda.</p>}
      </form>
    </Dialog>
  )
}
