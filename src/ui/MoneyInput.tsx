import { useLayoutEffect, useRef, type ChangeEvent } from 'react'
import { finishMoney, typeMoney } from '../lib/moneyText'

/** Campo de valor em reais: põe o ponto e a vírgula sozinho. O texto continua servindo para `parseMoney`. */
export function MoneyInput({ value, onChange, placeholder = '0,00', negative }: { value: string; onChange(text: string): void; placeholder?: string; negative?: boolean }) {
  const field = useRef<HTMLInputElement>(null)
  // quantos dígitos (e a vírgula) ficam à direita do cursor: é o que não muda quando os pontos entram
  const right = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = field.current
    if (!el || right.current === null) return
    let at = value.length
    for (let left = right.current; at > 0 && left > 0; at--) if (value[at - 1] !== '.') left--
    right.current = null
    if (document.activeElement === el) el.setSelectionRange(at, at)
  })
  function change(e: ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value
    const next = typeMoney(negative ? raw : raw.replace(/-/g, ''), value)
    right.current = Math.min(raw.slice(e.target.selectionStart ?? raw.length).replace(/[^\d,]/g, '').length, next.length)
    onChange(next)
  }
  const finish = () => { const done = finishMoney(value); if (done !== value) onChange(done) }
  return <input ref={field} className="input num" inputMode={negative ? 'text' : 'decimal'} value={value} placeholder={placeholder} autoComplete="off"
    onChange={change} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Enter') finish() }} />
}
