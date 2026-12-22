import { useState } from 'react'
import { useLife } from '../data/LifeProvider'
import { areaLabel, AREAS, findArea, type Area } from '../data/types'
import { Tiles } from './kit'

const NEW = '\u0000nova'
/** Áreas de fábrica, as suas e a opção de criar outra na hora. */
export function AreaPicker({ value, onChange, money }: { value: Area; onChange(a: Area): void; money?: boolean }) {
  const { state, act } = useLife()
  const [name, setName] = useState<string | null>(null)
  const list = [...AREAS, ...(money ? ['dinheiro'] : []), ...state.settings.areas]
  if (!list.includes(value)) list.push(value) // área que saiu da sua lista, mas ainda é a deste item
  function add() {
    const n = name?.trim().replace(/\s+/g, ' ') ?? ''
    if (!n) return
    const known = findArea(n, state.settings.areas)
    // "Dinheiro" só existe nas metas; nas tarefas, o nome vira uma área comum
    if (known && list.includes(known)) onChange(known)
    else {
      act(null, { t: 'settings', settings: { ...state.settings, areas: [...state.settings.areas, n] } })
      onChange(n)
    }
    setName(null)
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      <Tiles label="Área" options={[...list.map((a) => ({ value: a, label: areaLabel(a) })), ...(state.settings.areas.length < 30 ? [{ value: NEW, label: '+ Nova área' }] : [])]}
        value={name === null ? value : NEW} onChange={(v) => { if (v === NEW) setName('') ; else { setName(null); onChange(v) } }} />
      {name !== null && (
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="input" aria-label="Nome da nova área" placeholder="Igreja, Família, Viagens" maxLength={24} value={name} autoFocus onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
          <button type="button" className="btn" disabled={!name.trim()} onClick={add}>Adicionar</button>
        </div>
      )}
    </div>
  )
}
