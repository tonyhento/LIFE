import { minutesOf } from '../lib/dates'
import { bedStart, slices, type DayItem } from '../data/day'
import type { Settings } from '../data/types'
import { areaColor } from './kit'

const R = 106
const C = 2 * Math.PI * R
const MIN = C / 1440
const OPACITY = { feito: 1, aberto: 0.42, pulado: 0.14 }

/** Relógio de 24h: meio-dia em cima, 18h à direita, meia-noite embaixo, 6h à esquerda. Cada tarefa com horário é uma fatia, que acende quando fica pronta. */
export function DayClock({ items, settings, now, done, total, onPick }: {
  items: DayItem[]; settings: Settings; now: number | null; done: number; total: number; onPick(i: DayItem): void
}) {
  const wake = minutesOf(settings.wake)
  const bed = bedStart(items, settings)
  const timed = items.filter((i) => i.time)
  const arc = (s: { start: number; length: number }, color: string, opacity: number, width: number, extra: object = {}) => (
    <circle key={`${s.start}`} cx="132" cy="132" r={R} fill="none" stroke={color} strokeWidth={width} opacity={opacity}
      strokeDasharray={`${Math.max(s.length * MIN - 1.5, 2)} ${C}`} strokeDashoffset={-s.start * MIN} transform="rotate(90 132 132)" {...extra} />
  )
  const label = timed.length
    ? `Círculo de 24 horas com ${timed.length} ${timed.length === 1 ? 'item' : 'itens'} com horário. ${done} de ${total} feitas.`
    : 'Círculo de 24 horas, ainda sem itens com horário.'
  return (
    <div className="clock">
      <svg viewBox="-16 -16 296 296" role="img" aria-label={label}>
        <circle cx="132" cy="132" r={R} fill="none" stroke="var(--raise)" strokeWidth="26" />
        <g>{slices(bed, (wake - bed + 1440) % 1440).map((s) => arc(s, 'var(--muted)', 0.45, 26))}</g>
        {timed.map((i) => (
          <g key={i.key} className="slice" onClick={() => onPick(i)}>
            <title>{`${i.time} ${i.title}`}</title>
            {slices(minutesOf(i.time!), i.duration ?? 30).map((s) => arc(s, areaColor(i.area), OPACITY[i.status], 26, { className: 'slice' }))}
          </g>
        ))}
        {now !== null && <line x1="132" y1="8" x2="132" y2="45" stroke="var(--text)" strokeWidth="4" strokeLinecap="round" transform={`rotate(${now / 4 + 180} 132 132)`} />}
        <g textAnchor="middle" aria-hidden="true">
          <text x="132" y="4">12h</text><text x="270" y="136">18h</text><text x="132" y="270">0h</text><text x="-6" y="136">6h</text>
        </g>
      </svg>
      <div>
        <div className="num" style={{ fontSize: 42, lineHeight: 1 }}>{now === null ? `${done}/${total}` : `${String(Math.floor(now / 60)).padStart(2, '0')}:${String(now % 60).padStart(2, '0')}`}</div>
        <div className="muted" style={{ marginTop: 6 }}>{total ? `${done} de ${total} feitas` : 'dia livre'}</div>
      </div>
    </div>
  )
}
