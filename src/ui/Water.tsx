import { useLife } from '../data/LifeProvider'
import { Ring } from './kit'

export const liters = (ml: number) => `${(ml / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L`

/** Os copos do dia: tocar marca até ali. */
export function Cups() {
  const { state, today, act } = useLife()
  const ml = state.water[today] ?? 0
  const goal = state.settings.water
  return (
    <div className="cups" style={{ marginTop: 16 }}>
      {Array.from({ length: Math.min(12, Math.ceil(goal / 250)) }, (_, i) => {
        const level = Math.min((i + 1) * 250, goal)
        return <button key={i} type="button" className="cup" aria-pressed={ml >= level} aria-label={`${level} ml`}
          onClick={() => act(null, { t: 'water', day: today, ml: ml === level ? i * 250 : level })} />
      })}
    </div>
  )
}

export function Water() {
  const { state, today } = useLife()
  const ml = state.water[today] ?? 0
  const goal = state.settings.water
  return (
    <section className="card">
      <div className="cardhead">
        <div><h2>Água</h2><p className="muted"><span className="num" style={{ fontSize: 22, color: 'var(--text)' }}>{ml.toLocaleString('pt-BR')} ml</span> de {goal.toLocaleString('pt-BR')}</p></div>
        <Ring ratio={ml / goal} color="var(--agua)" size={64} font={14} />
      </div>
      <Cups />
    </section>
  )
}
