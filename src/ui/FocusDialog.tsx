import { useEffect, useState } from 'react'
import type { DayItem } from '../data/day'
import { useLife } from '../data/LifeProvider'
import { completion } from '../data/actions'
import { Dialog, Ring } from './kit'

const PRESETS = [15, 25, 50]

/**
 * Cronômetro. Conta pelo relógio (não por "tiques"), então continua certo com a
 * tela apagada. O tempo de foco fica salvo na tarefa.
 */
export function FocusDialog({ item, onClose }: { item: DayItem; onClose(): void }) {
  const { act, today, say } = useLife()
  const [minutes, setMinutes] = useState(25)
  const [spent, setSpent] = useState(0) // ms antes da última pausa
  const [since, setSince] = useState<number | null>(null)
  const [clock, setClock] = useState(0) // última leitura do relógio
  const total = minutes * 60_000
  const measure = (at: number) => Math.min(total, spent + (since ? Math.max(0, at - since) : 0))
  const elapsed = measure(clock)
  const left = Math.ceil((total - elapsed) / 1000)
  const over = left <= 0
  const running = !!since && !over

  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setClock(Date.now()), 250)
    let lock: WakeLockSentinel | undefined
    let ended = false
    navigator.wakeLock?.request('screen').then((l) => { if (ended) void l.release(); else lock = l }).catch(() => {})
    return () => { ended = true; clearInterval(t); void lock?.release() }
  }, [running])
  useEffect(() => { if (over) navigator.vibrate?.([200, 100, 200]) }, [over])

  function pick(m: number) { setMinutes(m); setSpent(0); setSince(null) }
  function finish(done: boolean) {
    const min = Math.round(measure(Date.now()) / 60_000)
    const task = item.source.kind === 'task' ? item.source.task : null
    const changes = [
      ...(task && min > 0 ? [{ t: 'task.set' as const, id: task.id, patch: { focus: task.focus + min } }] : []),
      ...(done && item.status !== 'feito' ? [completion(item, today, true)] : []),
    ]
    if (changes.length) act(done ? (min ? `Feita, com ${min} min de foco` : 'Feita') : `${min} min de foco salvos`, ...changes)
    else if (done) say('Feita')
    onClose()
  }
  const started = elapsed > 0
  return (
    <Dialog label="Modo foco" onClose={() => finish(false)} className="focus">
      <div className="focus-in">
        <button type="button" className="btn" onClick={() => finish(false)}>Fechar</button>
        <h2 style={{ fontSize: 24, maxWidth: '20ch' }}>{item.title}</h2>
        <Ring ratio={1 - elapsed / total} color="var(--sol)" size={272} font={54}>
          <span style={{ textAlign: 'center' }}>
            <span role="timer" aria-label={`Faltam ${Math.ceil(left / 60)} minutos`}>{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</span>
            <span className="muted" style={{ display: 'block', fontStretch: '100%', fontWeight: 400, letterSpacing: 0 }} aria-live="polite">{over ? 'tempo encerrado' : running ? 'em foco' : started ? 'pausado' : 'pronto'}</span>
          </span>
        </Ring>
        <div className="pills" style={{ justifyContent: 'center', alignItems: 'center' }}>
          {PRESETS.map((m) => <button key={m} type="button" className="pill" aria-pressed={m === minutes} disabled={running} onClick={() => pick(m)}>{m} min</button>)}
          <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input className="input" style={{ width: 84 }} type="number" inputMode="numeric" min={1} max={180} value={minutes} disabled={running} aria-label="Minutos"
              onChange={(e) => pick(Math.min(180, Math.max(1, parseInt(e.target.value, 10) || 1)))} /> min
          </label>
        </div>
        <div className="actions" style={{ justifyContent: 'center' }}>
          {!over && <button type="button" className="btn pri" style={{ minHeight: 52, minWidth: 130 }} onClick={() => { const at = Date.now(); if (since) { setSpent(measure(at)); setSince(null) } else { setClock(at); setSince(at) } }}>{since ? 'Pausar' : started ? 'Continuar' : 'Iniciar'}</button>}
          <button type="button" className={over ? 'btn pri' : 'btn'} style={{ minHeight: 52 }} onClick={() => finish(true)}>Concluir tarefa</button>
        </div>
      </div>
    </Dialog>
  )
}
