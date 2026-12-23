import { waterTo } from '../data/actions'
import { useLife } from '../data/LifeProvider'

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
          onClick={() => act(null, ...waterTo(state, today, ml === level ? i * 250 : level))} />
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
      <h2 className="dothead">Água de hoje</h2>
      <p className="muted" style={{ marginTop: 10 }}><span className="num" style={{ fontSize: 30, color: 'var(--text)' }}>{ml.toLocaleString('pt-BR')}</span> ml de {goal.toLocaleString('pt-BR')}</p>
      <Cups />
      <p className="muted" style={{ marginTop: 12 }}>Toque no copo para marcar</p>
    </section>
  )
}
