import { createContext, use, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { completion, logRun, workoutFor } from '../data/actions'
import { activeGoals, dayLog, formatKm, formatPace, formatTime, goalView, booksOf, pagesIn, readDay, readText } from '../data/areas'
import { apply } from '../data/changes'
import { habitItem, isTraining, type DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { logKey, type Change, type LifeState, type Run } from '../data/types'
import { maskTime, parseTime, sleepMinutes } from '../data/sleep'
import { formatMinutes, minutesOf, timeOf } from '../lib/dates'
import { readNumber } from '../lib/number'
import { DateField } from './DateField'
import { HabitDayDialog } from './HabitDayDialog'
import { Dialog } from './kit'
import { ReadDialog } from './ReadDialog'

type Open = { k: 'run'; day: string; item?: DayItem; run?: Run } | { k: 'sleep'; day: string; item: DayItem } | { k: 'read'; day: string; item: DayItem; done: boolean } | { k: 'habit'; day: string; item: DayItem }
interface HealthActions {
  /** Conclui ou reabre. Corrida pede distância e tempo; sono pede quanto dormiu; leitura, qual livro, se houver mais de um aberto. */
  toggle(item: DayItem, day: string, done: boolean, text?: string | null): void
  /** Hábito pulado ou em aberto num dia: dizer que fez, justificar ou limpar. */
  habitDay(item: DayItem, day: string): void
  /** Anota uma corrida, ou corrige uma já anotada. */
  run(run?: Run): void
}
const Context = createContext<HealthActions | null>(null)
export function useHealth(): HealthActions {
  const v = use(Context)
  if (!v) throw new Error('useHealth fora do HealthProvider')
  return v
}

/** Aviso depois de anotar: a corrida e quanto cada meta ligada a corridas andou. */
export function runToast(s: LifeState, today: string, r: Pick<Run, 'day' | 'meters' | 'seconds'>, changes: Change[]): string {
  const next = changes.reduce(apply, s)
  const moved = activeGoals(next).filter((g) => (g.source === 'corrida' || g.source === 'km') && r.day >= g.startsOn && r.day <= g.dueOn)
    .map((g) => `${g.title}: ${Math.round(Math.min(1, goalView(next, g, today, null).ratio) * 100)}%`)
  return [`${formatKm(r.meters)}${r.seconds ? ` em ${formatTime(r.seconds)}` : ''}`, ...moved].join('. ')
}

export function HealthProvider({ children }: { children: ReactNode }) {
  const { state, today, act } = useLife()
  const [open, setOpen] = useState<Open | null>(null)
  const value = useMemo<HealthActions>(() => ({
    toggle(item, day, done, text) {
      // ainda não chegou o dia: o que se faz agora conta para hoje
      const when = day > today ? today : day
      if (done && item.health === 'corrida') return setOpen({ k: 'run', day: when, item })
      if (done && isTraining(item)) {
        // o treino do dia é uma corrida (treino ligado ao hábito de corrida): pede km e tempo, e salvar marca os dois
        const link = workoutFor(state, item, when)?.habitId
        const runHabit = state.habits.find((h) => h.id === link && h.health === 'corrida' && state.logs[logKey(h.id, when)] !== 'feito')
        if (runHabit) return setOpen({ k: 'run', day: when, item: habitItem(state, runHabit, when) })
      }
      if (done && item.health === 'sono' && item.source.kind === 'task') return setOpen({ k: 'sleep', day: when, item })
      const amount = item.health === 'agua' && item.source.kind === 'task' ? item.source.task.amount ?? 250 : 0
      const on = item.health || isTraining(item) || item.source.kind === 'habit' ? when : day
      const pages = pagesIn(item.title, item.area)
      if (pages && booksOf(state, on, done).length > 1) return setOpen({ k: 'read', day: on, item, done })
      const read = readDay(state, { pages }, on, done)
      act(read ? readText(read, done)
        : done && amount ? `Feita: +${amount} ml de água` : text === undefined ? (done ? 'Feita' : 'Reaberta') : text, ...completion(state, item, on, done))
    },
    habitDay: (item, day) => setOpen({ k: 'habit', day, item }),
    run: (run) => setOpen({ k: 'run', day: run?.day ?? today, run }),
  }), [state, today, act])
  const close = () => setOpen(null)
  return (
    <Context value={value}>
      {children}
      {open?.k === 'run' && <RunDialog day={open.day} item={open.item} run={open.run} onClose={close} />}
      {open?.k === 'habit' && open.item.source.kind === 'habit' && <HabitDayDialog item={open.item} habit={open.item.source.habit} day={open.day} onClose={close} onDone={() => { close(); value.toggle(open.item, open.day, true) }} />}
      {open?.k === 'read' && <ReadDialog item={open.item} day={open.day} done={open.done} onClose={close} />}
      {open?.k === 'sleep' && <SleepDialog day={open.day} item={open.item} onClose={close} />}
    </Context>
  )
}

const show = (n: number) => String(n).replace('.', ',')
function RunDialog({ day: first, item, run, onClose }: { day: string; item?: DayItem; run?: Run; onClose(): void }) {
  const { state, today, act } = useLife()
  const planned = item?.source.kind === 'task' ? item.source.task.amount : null
  const [day, setDay] = useState(first)
  const [km, setKm] = useState(run ? show(run.meters / 1000) : planned ? show(planned / 1000) : '')
  const [min, setMin] = useState(run?.seconds ? String(Math.floor(run.seconds / 60)) : '')
  const [sec, setSec] = useState(run?.seconds && run.seconds % 60 ? String(run.seconds % 60) : '')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const meters = Math.round((readNumber(km) ?? 0) * 1000)
  const seconds = Number(min || 0) * 60 + Number(sec || 0) || null

  function save(e: FormEvent) {
    e.preventDefault()
    if (!(meters >= 1 && meters <= 1_000_000)) return setError('Quantos quilômetros você correu?')
    if (!/^\d{0,4}$/.test(min) || !/^\d{0,2}$/.test(sec) || Number(sec) > 59) return setError('Confira o tempo: minutos inteiros e segundos até 59.')
    if (!day || day > today) return setError('Escolha um dia que já chegou.')
    const data = { day, meters, seconds }
    if (run) act('Corrida corrigida', { t: 'set', list: 'runs', id: run.id, patch: data })
    else { const changes = logRun(state, data, item); act(runToast(state, today, data, changes), ...changes) }
    onClose()
  }
  const label = run ? 'Editar corrida' : item ? item.title : 'Anotar corrida'
  return (
    <Dialog label={label} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{label}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <div className="two">
          <label className="field">Quantos km<input className="input num" inputMode="decimal" autoComplete="off" value={km} onChange={(e) => setKm(e.target.value)} placeholder="2" autoFocus={!run} /></label>
          <DateField label="Dia" max={today} value={day} onChange={setDay} />
        </div>
        <div className="two">
          <label className="field">Minutos<input className="input num" inputMode="numeric" autoComplete="off" maxLength={4} value={min} onChange={(e) => setMin(e.target.value.trim())} placeholder="20" /></label>
          <label className="field">Segundos<input className="input num" inputMode="numeric" autoComplete="off" maxLength={2} value={sec} onChange={(e) => setSec(e.target.value.trim())} placeholder="0" /></label>
        </div>
        <p className="muted" style={{ minHeight: 20 }}>{meters > 0 && seconds ? `Ritmo: ${formatPace({ meters, seconds })}` : 'O tempo pode ficar em branco.'}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
        {run && <button type="button" className="btn quiet danger" onClick={() => { if (!confirm) return setConfirm(true); act('Corrida excluída', { t: 'del', list: 'runs', id: run.id }); onClose() }}>{confirm ? 'Confirmar exclusão' : 'Excluir corrida'}</button>}
      </form>
    </Dialog>
  )
}

function TimeField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange(v: string): void; autoFocus?: boolean }) {
  return <label className="field">{label}<input className="input num" inputMode="numeric" autoComplete="off" placeholder="--:--" maxLength={5} value={value} autoFocus={autoFocus} onChange={(e) => onChange(maskTime(e.target.value))} /></label>
}

/** Registra o sono por horário: você diz quando foi dormir e quando acordou, e ele calcula as horas. Sem `item`, é o card da Saúde. */
export function SleepDialog({ day, item, onClose }: { day: string; item?: DayItem; onClose(): void }) {
  const { state, act } = useLife()
  const log = dayLog(state, day)
  const [bed, setBed] = useState(log.bedtime ?? state.settings.sleep)
  const [wake, setWake] = useState(log.bedtime && log.sleep != null ? timeOf(minutesOf(log.bedtime) + log.sleep) : state.settings.wake)
  const [error, setError] = useState('')
  const b = parseTime(bed)
  const w = parseTime(wake)
  const minutes = b && w ? sleepMinutes(b, w) : null
  const title = item?.title ?? 'Sono'
  function save(e: FormEvent) {
    e.preventDefault()
    if (!b || !w) return setError('Confira os horários (24h, ex.: 23:30).')
    if (minutes === 0) return setError('O horário de acordar não pode ser igual ao de dormir.')
    act('Sono anotado', ...(item ? completion(state, item, day, true) : []), { t: 'day', day, patch: { sleep: minutes, bedtime: b } })
    onClose()
  }
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={save} noValidate>
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <p className="muted">Quando você foi dormir e quando acordou?</p>
        <div className="two">
          <TimeField label="Fui dormir" value={bed} onChange={setBed} autoFocus />
          <TimeField label="Acordei" value={wake} onChange={setWake} />
        </div>
        {minutes ? <p className="muted" aria-live="polite">{formatMinutes(minutes)} de sono</p> : null}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
      </form>
    </Dialog>
  )
}
