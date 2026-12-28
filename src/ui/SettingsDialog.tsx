import { useState, type FormEvent } from 'react'
import { waterTo } from '../data/actions'
import { bookPlan } from '../data/areas'
import { useLife } from '../data/LifeProvider'
import { findArea } from '../data/types'
import { formatMinutes } from '../lib/dates'
import { Dialog, Pills } from './kit'

const withNow = (list: number[], now: number) => [...new Set([...list, now])].sort((a, b) => a - b)

export function SettingsDialog({ accountName, onClose }: { accountName: string; onClose(): void }) {
  const { state, today, act } = useLife()
  const s = state.settings
  const [name, setName] = useState(s.name ?? accountName)
  const [water, setWater] = useState(s.water)
  const [sleepGoal, setSleepGoal] = useState(s.sleepGoal)
  const [wake, setWake] = useState(s.wake)
  const [sleep, setSleep] = useState(s.sleep)
  const [books, setBooks] = useState(String(s.books))
  const [meals, setMeals] = useState(s.meals.join('\n'))
  const [areas, setAreas] = useState(s.areas.join('\n'))
  const [error, setError] = useState('')
  const own = !bookPlan(state, today).goal

  function save(e: FormEvent) {
    e.preventDefault()
    const n = Math.round(Number(books))
    if (!wake || !sleep) return setError('Preencha os horários de acordar e dormir.')
    if (own && !(n >= 1 && n <= 365)) return setError('Livros no ano: use um número de 1 a 365.')
    const list: string[] = []
    for (const line of areas.split('\n')) { const a = line.trim().replace(/\s+/g, ' ').slice(0, 24); if (a && !findArea(a, list)) list.push(a) }
    const typed = name.trim()
    act('Salvo', {
      t: 'settings', settings: {
        ...s, name: typed && (s.name || typed !== accountName) ? typed : null, water, sleepGoal, wake, sleep, books: own ? n : s.books,
        meals: [...new Set(meals.split('\n').map((m) => m.trim().slice(0, 40)).filter(Boolean))].slice(0, 10), areas: list.slice(0, 30),
      },
    }, ...(water === s.water ? [] : waterTo(state, today, state.water[today] ?? 0, water)))
    onClose()
  }
  return (
    <Dialog label="Você e as suas metas diárias" onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2>Você e as suas metas diárias</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Nome<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" /></label>
        <Pills<number> label="Água por dia" options={withNow([1500, 2000, 2500, 3000], s.water).map((n) => ({ value: n, label: `${(n / 1000).toLocaleString('pt-BR')} L` }))} value={water} onChange={setWater} />
        <Pills<number> label="Sono por noite" options={withNow([360, 420, 450, 480, 540], s.sleepGoal).map((n) => ({ value: n, label: formatMinutes(n) }))} value={sleepGoal} onChange={setSleepGoal} />
        <div className="two">
          <label className="field">Acordar<input className="input" type="time" value={wake} onChange={(e) => setWake(e.target.value)} /></label>
          <label className="field">Dormir<input className="input" type="time" value={sleep} onChange={(e) => setSleep(e.target.value)} /></label>
        </div>
        {own && <label className="field">Livros no ano<input className="input" type="number" inputMode="numeric" min={1} max={365} value={books} onChange={(e) => setBooks(e.target.value)} /></label>}
        <label className="field">Refeições do dia, uma por linha<textarea className="input" rows={4} value={meals} onChange={(e) => setMeals(e.target.value)} /></label>
        <label className="field">Suas áreas, uma por linha<textarea className="input" rows={3} value={areas} onChange={(e) => setAreas(e.target.value)} placeholder={'Igreja\nFamília'} /></label>
        <p className="muted">As áreas aparecem junto de Trabalho, Estudo e das outras. Tirar da lista não muda o que já usa a área.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
      </form>
    </Dialog>
  )
}
