import type { dayCircle, DayItem, Slice } from '../data/day'
import { timeOf } from '../lib/dates'
import { areaColor } from './kit'

const R = 106
const C = 2 * Math.PI * R
const MIN = C / 1440
const OPACITY = { feito: 1, aberto: 0.42, pulado: 0.14 }

/** Relógio de 24h: meio-dia em cima, 18h à direita, meia-noite embaixo, 6h à esquerda. Cada tarefa com horário é uma fatia, que acende quando fica pronta. Vai das 0h às 23h59: o resto fica no círculo do dia seguinte. */
export function DayClock({ circle: { items, sleep }, now, done, total, onPick }: {
  circle: ReturnType<typeof dayCircle>; now: number | null; done: number; total: number; onPick(i: DayItem): void
}) {
  const arc = (s: Slice, color: string, opacity: number, width: number, extra: object = {}) => (
    <circle key={`${s.start}`} cx="132" cy="132" r={R} fill="none" stroke={color} strokeWidth={width} opacity={opacity}
      strokeDasharray={`${Math.max(s.length * MIN - 1.5, 2)} ${C}`} strokeDashoffset={-s.start * MIN} transform="rotate(90 132 132)" {...extra} />
  )
  const label = items.length
    ? `Círculo de 24 horas com ${items.length} ${items.length === 1 ? 'item' : 'itens'} com horário. ${done} de ${total} feitas.`
    : 'Círculo de 24 horas, ainda sem itens com horário.'
  return (
    <div className="clock">
      <svg viewBox="-16 -16 296 296" role="img" aria-label={label}>
        <circle cx="132" cy="132" r={R} fill="none" stroke="var(--raise)" strokeWidth="26" />
        <g>{sleep.map((s) => arc(s, 'var(--muted)', 0.45, 26))}</g>
        {items.map((s) => (
          <g key={`${s.item.key}${s.carried ? '-ontem' : ''}`} className="slice" onClick={() => onPick(s.item)}>
            <title>{s.carried ? `${s.item.title}, desde ontem às ${s.item.time}, até ${timeOf(s.length)}` : `${s.item.time} ${s.item.title}`}</title>
            {arc(s, areaColor(s.item.area), OPACITY[s.item.status], 26, { className: 'slice' })}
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
