import type { DayItem } from './day'
import type { Change } from './types'

/** Concluir ou reabrir um item. Num hábito com horário, é o mesmo registro da tela Hábitos. */
export function completion(item: DayItem, day: string, done: boolean): Change {
  return item.source.kind === 'task'
    ? { t: 'task.set', id: item.source.task.id, patch: { doneAt: done ? new Date().toISOString() : null } }
    : { t: 'log', habitId: item.source.habit.id, day, status: done ? 'feito' : null }
}
