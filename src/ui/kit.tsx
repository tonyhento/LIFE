import { useEffect, useRef, type ReactNode } from 'react'
import type { Area } from '../data/types'

const AREA_COLOR: Record<string, string> = {
  trabalho: 'var(--sol)', estudo: 'var(--mar)', treino: 'var(--agua)', casa: 'var(--rosa)', leitura: 'var(--lilas)', pessoal: 'var(--verde)', dinheiro: 'var(--mar)',
}
const PALETTE = ['var(--lilas)', 'var(--mar)', 'var(--rosa)', 'var(--sol)', 'var(--verde)', 'var(--agua)']
/** Área criada por você ganha uma cor fixa, tirada do nome. */
export const areaColor = (a: Area) => (Object.hasOwn(AREA_COLOR, a) ? AREA_COLOR[a] : PALETTE[[...a].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 997, 0) % PALETTE.length])
const PATHS = {
  metas: 'M5 21V4h12l-2.5 4L17 12H5', dinheiro: 'M3 7h18v12H3zM3 7l12-4v4M16 13h2', saude: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z',
  leituras: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14', notas: 'M6 3h9l4 4v14H6zM9 12h7M9 16h5', grade: 'M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01', maisareas: 'M5 12h.01M12 12h.01M19 12h.01', menos: 'M5 12h14',
  inicio: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', hoje: 'M4 5h16v15H4zM8 12l3 3 5-6', habitos: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6', mais: 'M12 5v14M5 12h14', ok: 'M4 12l6 6L20 6',
  desfazer: 'M8 5L4 9l4 4M4 9h9a6 6 0 0 1 0 12h-3',
  pasta: 'M3 6h6l2 3h10v10H3z',
  lixo: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', antes: 'M15 5l-7 7 7 7', depois: 'M9 5l7 7-7 7', baixo: 'M5 9l7 7 7-7', lista: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', baixar: 'M12 4v14M6 12l6 6 6-6', fechar: 'M6 6l12 12M18 6L6 18', calendario: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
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

/** Círculo de porcentagem. O texto acessível vem de quem usa. `mark`: traço do ritmo esperado (0 a 1). */
export function Ring({ ratio, color, size, font, children, mark }: { ratio: number; color: string; size: number; font: number; children?: ReactNode; mark?: number }) {
  const C = 2 * Math.PI * 42
  const r = Math.min(1, Math.max(0, ratio))
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--raise)" strokeWidth="11" />
        <circle className="v" cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" opacity={r > 0 ? 1 : 0}
          strokeDasharray={`${C * r} ${C}`} transform="rotate(-90 50 50)" />
        {mark !== undefined && <line x1="50" y1="1" x2="50" y2="16" stroke="var(--text)" strokeWidth="2.5" transform={`rotate(${mark * 360} 50 50)`} />}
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

/** Linha inteira que liga e desliga. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange(on: boolean): void }) {
  return <button type="button" role="switch" aria-checked={on} className="setrow" onClick={() => onChange(!on)}><span>{label}</span><i className="switch" aria-hidden="true" /></button>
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
/** Opções em grade: no celular, duas por linha do mesmo tamanho (a que sobra ocupa a linha). */
export function Tiles<T extends string>({ label, hideLabel, options, value, onChange }: { label: string; hideLabel?: boolean; options: readonly { value: T; label: string }[]; value: T | null; onChange(v: T): void }) {
  return (
    <div className="field">
      {!hideLabel && <span aria-hidden="true">{label}</span>}
      <div className="tiles" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className="pill" onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  )
}
export function Bar({ ratio, color, mark }: { ratio: number; color: string; mark?: number }) {
  return <span className="bar" aria-hidden="true"><b style={{ width: `${Math.min(1, Math.max(0, ratio)) * 100}%`, background: color }} />{mark !== undefined && <u style={{ left: `${mark * 100}%` }} />}</span>
}
export const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 540, 600, 720]
