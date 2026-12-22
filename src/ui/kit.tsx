import { useEffect, useRef, type ReactNode } from 'react'
import { AREA_LABEL, AREAS, type Area } from '../data/types'

export const AREA_COLOR: Record<Area, string> = {
  trabalho: 'var(--sol)', estudo: 'var(--mar)', treino: 'var(--agua)', casa: 'var(--rosa)', leitura: 'var(--lilas)', pessoal: 'var(--verde)',
}
const PATHS = {
  inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', hoje: 'M4 5h16v15H4zM8 12l3 3 5-6', habitos: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6', mais: 'M12 5v14M5 12h14', ok: 'M4 12l6 6L20 6',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', antes: 'M15 5l-7 7 7 7', depois: 'M9 5l7 7-7 7',
}
export function Icon({ name, size = 20, stroke = 1.8 }: { name: keyof typeof PATHS; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
export function Logo() {
  return (
    <div className="brand num">
      <img src="/icone.svg" width={30} height={30} alt="" />
      LIFE
    </div>
  )
}

/** Círculo de porcentagem. O texto acessível vem de quem usa. */
export function Ring({ ratio, color, size, font, children }: { ratio: number; color: string; size: number; font: number; children?: ReactNode }) {
  const C = 2 * Math.PI * 42
  const r = Math.min(1, Math.max(0, ratio))
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--raise)" strokeWidth="11" />
        <circle className="v" cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" opacity={r > 0 ? 1 : 0}
          strokeDasharray={`${C * r} ${C}`} transform="rotate(-90 50 50)" />
      </svg>
      <span className="num" style={{ fontSize: font }}>{children ?? `${Math.round(r * 100)}%`}</span>
    </span>
  )
}

export function Check({ on, label, onToggle }: { on: boolean; label: string; onToggle(): void }) {
  return (
    <button type="button" className="check" role="checkbox" aria-checked={on} aria-label={label} onClick={onToggle}>
      <i><Icon name="ok" size={15} stroke={4} /></i>
    </button>
  )
}

/** Janela com foco preso e Esc, pelo <dialog> do navegador. */
export function Dialog({ label, onClose, children, className }: { label: string; onClose(): void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={label} className={className} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}>
      {children}
    </dialog>
  )
}

export function Pills<T extends string | number>({ label, options, value, onChange }: { label: string; options: readonly { value: T; label: string }[]; value: T | null; onChange(v: T): void }) {
  return (
    <div className="field">
      <span aria-hidden="true">{label}</span>
      <div className="pills" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="pill" onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  )
}
export const AreaPills = ({ value, onChange }: { value: Area; onChange(a: Area): void }) => (
  <Pills label="Área" options={AREAS.map((a) => ({ value: a, label: AREA_LABEL[a] }))} value={value} onChange={onChange} />
)
export const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 540, 600, 720]
