import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { addDays, longDate, monthTitle, parseShortDate, shortDate, today as deviceToday, weekStart } from '../lib/dates'
import { addMonths, lastDayOfMonth } from '../raiz/financeiro/domain/dates'
import { Dialog, Icon } from './kit'

/** Só os algarismos, com as barras no lugar: "231226" vira "23/12/26". */
const mask = (t: string) => { const d = t.replace(/\D/g, '').slice(0, 8); return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/') }

/**
 * Data em DD/MM/AA, igual em qualquer navegador (o campo nativo segue o idioma
 * dele). Dá para digitar ou escolher no calendário. O valor é "AAAA-MM-DD" ou ''.
 */
export function DateField({ label, value, onChange, max }: { label: string; value: string; onChange(v: string): void; max?: string }) {
  const id = useId()
  // o que está sendo digitado; null = mostra o valor
  const [text, setText] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [bad, setBad] = useState(false)
  const valid = (t: string) => { const iso = parseShortDate(t); return iso && (!max || iso <= max) ? iso : null }
  function type(raw: string) {
    const t = mask(raw)
    setText(t); setBad(false)
    const iso = valid(t)
    if (iso || !t) onChange(iso ?? '')
  }
  /** Data pela metade ou que não existe: avisa e volta para a última válida. */
  function leave() {
    if (text !== null && text && !valid(text)) setBad(true)
    setText(null)
  }
  function enter(e: KeyboardEvent) {
    if (e.key === 'Enter' && text && !valid(text)) { e.preventDefault(); setBad(true) }
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="datefield">
        <input id={id} className="input" inputMode="numeric" autoComplete="off" placeholder="DD/MM/AA" value={text ?? (value ? shortDate(value) : '')} aria-invalid={bad || undefined} aria-describedby={bad ? `${id}e` : undefined}
          onChange={(e) => type(e.target.value)} onFocus={(e) => e.target.select()} onBlur={leave} onKeyDown={enter} />
        <button type="button" className="iconbtn" aria-label={`Abrir calendário: ${label}`} onClick={() => { setBad(false); setOpen(true) }}><Icon name="calendario" /></button>
      </div>
      {bad && <span id={`${id}e`} className="error" role="alert">{max ? `Use uma data até ${shortDate(max)}.` : 'Data inválida. Ex.: 23/12/26'}</span>}
      {open && createPortal(<Calendar label={label} value={value} max={max} onClose={() => setOpen(false)} onPick={(v) => { setText(null); onChange(v); setOpen(false) }} />, document.body)}
    </div>
  )
}

function Calendar({ label, value, max, onPick, onClose }: { label: string; value: string; max?: string; onPick(v: string): void; onClose(): void }) {
  const today = deviceToday()
  const [day, setDay] = useState(value || (max && max < today ? max : today))
  const grid = useRef<HTMLDivElement>(null)
  const move = useRef(true)
  useEffect(() => { if (move.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); move.current = false }, [day])
  const month = day.slice(0, 7)
  const start = weekStart(`${month}-01`)
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i)).filter((_, i, all) => all[i - (i % 7)].slice(0, 7) <= month)
  const turn = (n: number) => { const m = addMonths(month, n); const last = lastDayOfMonth(m); const d = `${m}-${day.slice(8)}`; setDay(d > last ? last : d) }
  function keys(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (step) { e.preventDefault(); move.current = true; setDay(addDays(day, step)) }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); move.current = true; turn(e.key === 'PageUp' ? -1 : 1) }
  }
  return (
    <Dialog label={`Calendário: ${label}`} onClose={onClose} className="calendar"><div className="sheet">
      <div className="cardhead">
        <button type="button" className="iconbtn" aria-label="Mês anterior" onClick={() => turn(-1)}><Icon name="antes" /></button>
        <h2 aria-live="polite">{monthTitle(month)}</h2>
        <button type="button" className="iconbtn" aria-label="Próximo mês" onClick={() => turn(1)}><Icon name="depois" /></button>
      </div>
      <div className="calgrid" ref={grid} role="group" aria-label={monthTitle(month)} onKeyDown={keys}>
        {['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {days.map((d) => (
          <button key={d} type="button" tabIndex={d === day ? 0 : -1} disabled={!!max && d > max} aria-label={`${longDate(d)} de ${d.slice(0, 4)}`} aria-pressed={d === value} aria-current={d === today ? 'date' : undefined}
            className={d.startsWith(month) ? undefined : 'out'} onClick={() => onPick(d)}>{Number(d.slice(8))}</button>
        ))}
      </div>
      <div className="pairbtn"><button type="button" className="btn" disabled={!!max && today > max} onClick={() => onPick(today)}>Hoje</button><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
    </div></Dialog>
  )
}
