import type { GoalView } from '../data/areas'
import { areaLabel } from '../data/types'
import { areaColor, Bar } from './kit'

const percent = (v: GoalView) => (v.value === null ? '' : `${Math.round(Math.min(1, v.ratio) * 100)}%`)
export function GoalList({ views, onOpen }: { views: GoalView[]; onOpen(id: string): void }) {
  return (
    <ul className="goals">{views.map((v) => (
      <li key={v.goal.id}>
        <button type="button" onClick={() => onOpen(v.goal.id)} aria-label={`${v.goal.title}, ${areaLabel(v.goal.area)}, ${percent(v) || 'sem número agora'}`}>
          <small>{areaLabel(v.goal.area)}</small>
          <span><b>{v.goal.title}</b><span className="muted">{percent(v)}</span></span>
          <Bar ratio={v.ratio} color={areaColor(v.goal.area)} />
        </button>
      </li>
    ))}</ul>
  )
}
