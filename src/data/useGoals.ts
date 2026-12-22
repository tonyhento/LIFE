import { activeGoals, goalView } from './areas'
import { useLife } from './LifeProvider'
import { savedCents } from './money'
import { useMoneyData } from './MoneyProvider'

/** Metas ativas com o andamento. Só consulta o Financeiro se alguma meta depender dele. */
export function useGoals() {
  const { state, today } = useLife()
  const goals = activeGoals(state)
  const needs = goals.some((g) => g.source === 'guardado')
  const { data } = useMoneyData(`guardado|${today}`, needs ? async ({ service }) => savedCents(await service.piggies(today)) : null)
  return goals.map((g) => goalView(state, g, today, data ?? null))
}
