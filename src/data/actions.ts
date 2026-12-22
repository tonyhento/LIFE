import { workoutLog } from './areas'
import { activeHabits, dayItems, habitItem, isTraining, type DayItem } from './day'
import { newRun } from './make'
import { logKey, type Change, type LifeState, type Run, type Workout } from './types'

const sourceOf = (item: DayItem, day: string) => (item.source.kind === 'task' ? item.source.task.id : logKey(item.source.habit.id, day))

/**
 * Concluir ou reabrir um item. Num hábito com horário, é o mesmo registro da tela Hábitos.
 * Item de saúde leva o registro junto: água soma, treino fica concluído, e reabrir devolve.
 * `day` é o dia em que foi feito: tarefa de saúde atrasada, adiantada ou sem data vem para ele.
 */
export function completion(s: LifeState, item: DayItem, day: string, done: boolean): Change[] {
  const src = item.source
  const out: Change[] = [src.kind === 'habit'
    ? { t: 'log', habitId: src.habit.id, day, status: done ? 'feito' : null }
    : { t: 'task.set', id: src.task.id, patch: { doneAt: done ? new Date().toISOString() : null, ...(done && item.health && src.task.dueOn !== day ? { dueOn: day } : {}) } }]
  if (item.health === 'corrida' && !done) {
    for (const r of s.runs.filter((x) => x.source === sourceOf(item, day))) out.push({ t: 'del', list: 'runs', id: r.id })
  }
  if (src.kind === 'habit') return out
  if (item.health === 'agua') {
    const ml = (s.water[day] ?? 0) + (src.task.amount ?? 250) * (done ? 1 : -1)
    out.push({ t: 'water', day, ml: Math.min(20000, Math.max(0, ml)) })
  }
  const w = item.health === 'treino' && s.workouts.find((x) => x.id === src.task.workoutId)
  if (w) {
    out.push({ t: 'wlog', workoutId: w.id, day, log: done ? { done: w.exercises, completed: true } : null })
    if (w.habitId && (s.logs[logKey(w.habitId, day)] === 'feito') !== done) out.push({ t: 'log', habitId: w.habitId, day, status: done ? 'feito' : null })
  }
  return out
}

/** Anotar uma corrida também conclui a tarefa e o hábito de corrida que estavam em aberto no dia. */
export function logRun(s: LifeState, run: Pick<Run, 'day' | 'meters' | 'seconds'>, item?: DayItem): Change[] {
  const open = [
    ...dayItems(s, run.day), ...activeHabits(s).filter((h) => !h.days.length && h.startsOn <= run.day).map((h) => habitItem(s, h, run.day)),
  ].filter((i) => i.health === 'corrida' && i.status === 'aberto' && i.key !== item?.key)
  const all = item ? [item, ...open] : open
  return [{ t: 'add', list: 'runs', item: newRun({ ...run, source: all[0] ? sourceOf(all[0], run.day) : null }) }, ...all.flatMap((i) => completion(s, i, run.day, true))]
}

/**
 * Exercícios feitos num treino. Com todos, conclui o treino, o hábito ligado e a tarefa
 * de treino do dia (`item`, ou a que combina com ele); tirar um reabre os três.
 */
export function markExercises(s: LifeState, w: Workout, day: string, done: string[], item?: DayItem): Change[] {
  const completed = w.exercises.every((e) => done.includes(e))
  const was = workoutLog(s, w, day)?.completed ?? false
  const out: Change[] = [{ t: 'wlog', workoutId: w.id, day, log: done.length ? { done, completed } : null }]
  const target = item ?? dayItems(s, day).find((i) => isTraining(i) && (i.source.kind === 'task' ? !i.source.task.workoutId || i.source.task.workoutId === w.id : i.source.habit.id === w.habitId))
  const habits = new Set([w.habitId, target?.source.kind === 'habit' ? target.source.habit.id : null])
  for (const id of habits) {
    const on = id !== null && s.logs[logKey(id, day)] === 'feito'
    if (id && completed && !on) out.push({ t: 'log', habitId: id, day, status: 'feito' })
    if (id && !completed && was && on) out.push({ t: 'log', habitId: id, day, status: null })
  }
  if (target?.source.kind === 'task') {
    const { task } = target.source
    const patch = {
      ...(task.health !== 'treino' ? { health: 'treino' as const, amount: null } : {}), ...(task.workoutId !== w.id ? { workoutId: w.id } : {}),
      ...(completed && !task.doneAt ? { doneAt: new Date().toISOString(), dueOn: day } : {}), ...(!completed && was && task.doneAt ? { doneAt: null } : {}),
    }
    if (Object.keys(patch).length) out.push({ t: 'task.set', id: task.id, patch })
  }
  return out
}
