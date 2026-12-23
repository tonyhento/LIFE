import { activeWorkouts, pagesIn, readDay, workoutLog, type Reading } from './areas'
import { activeHabits, dayItems, habitItem, isTraining, taskItem, type DayItem } from './day'
import { weekday } from '../lib/dates'
import { newRun } from './make'
import { logKey, type Change, type LifeState, type Run, type Workout } from './types'

const sourceOf = (item: DayItem, day: string) => (item.source.kind === 'task' ? item.source.task.id : logKey(item.source.habit.id, day))

/* ---------- Água ---------- */
const clampMl = (ml: number) => Math.min(20000, Math.max(0, ml))
/** Muda a água do dia e leva junto o hábito de água: bateu a meta, marca; caiu abaixo, desmarca. */
export function waterTo(s: LifeState, day: string, ml: number, goal = s.settings.water): Change[] {
  const next = clampMl(ml)
  const status = next >= goal ? 'feito' as const : null
  return [
    ...(next === (s.water[day] ?? 0) ? [] : [{ t: 'water' as const, day, ml: next }]),
    ...s.habits.filter((h) => h.health === 'agua' && !h.archived && h.startsOn <= day && (s.logs[logKey(h.id, day)] === 'feito') !== !!status)
      .map((h) => ({ t: 'log' as const, habitId: h.id, day, status })),
  ]
}
/** Marcar o hábito completa a meta do dia; desmarcar tira o último copo. */
function waterHabit(s: LifeState, id: string, day: string, done: boolean): Change[] {
  const [cur, goal] = [s.water[day] ?? 0, s.settings.water]
  const out = waterTo(s, day, done ? Math.max(cur, goal) : cur >= goal ? goal - 250 : cur)
  // dia anterior ao começo do hábito, ou pulado: o próprio registro ainda precisa mudar
  if (!out.some((c) => c.t === 'log' && c.habitId === id)) out.push({ t: 'log', habitId: id, day, status: done ? 'feito' : null })
  return out
}

/* ---------- Treino: um registro só, visto em vários lugares ---------- */
const linked = (s: LifeState, habitId: string) => activeWorkouts(s).filter((w) => w.habitId === habitId)
/** O item mexe no treino do dia? Treino em si, ou hábito que um treino montado marca. */
const isGym = (s: LifeState, i: DayItem) => isTraining(i) || (i.source.kind === 'habit' && linked(s, i.source.habit.id).length > 0)
/** Treino montado que um item representa naquele dia: o dele, o que já foi começado ou o do dia da semana. */
export function workoutFor(s: LifeState, item: DayItem, day: string): Workout | null {
  const list = activeWorkouts(s)
  const today = (w: Workout) => w.days.includes(weekday(day))
  const { source: src } = item
  const own = src.kind === 'habit' ? linked(s, src.habit.id) : list.filter((w) => w.id === src.task.workoutId)
  return own.find(today) ?? own[0] ?? list.find((w) => workoutLog(s, w, day)) ?? list.find(today) ?? null
}
/**
 * Leva o treino feito (ou desfeito) no dia para todos os lugares: hábitos de treino, hábito
 * ligado ao treino montado e tarefas de treino. `gone`: treinos que deixaram de estar completos.
 */
function spreadTraining(s: LifeState, day: string, done: boolean, w: Workout | null, gone: Workout[], item?: DayItem): Change[] {
  const out: Change[] = []
  const goneIds = new Set(gone.map((x) => x.id))
  // dois treinos no mesmo dia: desfazer um não desmarca o que o outro sustenta
  const still = !done && s.workouts.some((x) => !goneIds.has(x.id) && workoutLog(s, x, day)?.completed)
  const links = new Set((done ? (w ? [w] : []) : gone).map((x) => x.habitId))
  for (const h of s.habits) {
    const self = item?.source.kind === 'habit' && item.source.habit.id === h.id
    const general = !h.archived && h.startsOn <= day && isTraining(habitItem(s, h, day)) && !still
    if (!self && !general && !links.has(h.id)) continue
    const now = s.logs[logKey(h.id, day)]
    if (done ? now !== 'feito' : now === 'feito' || (self && now)) out.push({ t: 'log', habitId: h.id, day, status: done ? 'feito' : null })
  }
  for (const t of s.tasks) {
    const self = item?.source.kind === 'task' && item.source.task.id === t.id
    const same = t.dueOn === day && isTraining(taskItem(t)) && (done ? !t.workoutId || !w || t.workoutId === w.id : t.workoutId ? goneIds.has(t.workoutId) || !gone.length : !still)
    if (!self && !same) continue
    const patch = {
      ...(isTraining(taskItem(t)) && t.health !== 'treino' ? { health: 'treino' as const, amount: null } : {}), ...(done && w && t.workoutId !== w.id ? { workoutId: w.id } : {}),
      ...(done && !t.doneAt ? { doneAt: new Date().toISOString() } : {}), ...(done && t.dueOn !== day ? { dueOn: day } : {}), ...(!done && t.doneAt ? { doneAt: null } : {}),
    }
    if (Object.keys(patch).length) out.push({ t: 'task.set', id: t.id, patch })
  }
  return out
}

/**
 * Concluir ou reabrir um item. Num hábito com horário, é o mesmo registro da tela Hábitos.
 * Item de saúde leva o registro junto: água soma, treino vai para todos os lugares, e reabrir devolve.
 * `pick` é o livro escolhido quando há mais de um aberto.
 * `day` é o dia em que foi feito: tarefa de saúde atrasada, adiantada ou sem data vem para ele.
 */
export function completion(s: LifeState, item: DayItem, day: string, done: boolean, pick?: Reading): Change[] {
  const src = item.source
  const out: Change[] = []
  if (item.health === 'corrida' && !done) {
    for (const r of s.runs.filter((x) => x.source === sourceOf(item, day))) out.push({ t: 'del', list: 'runs', id: r.id })
  }
  if (isGym(s, item)) {
    const w = workoutFor(s, item, day)
    // reabrir uma tarefa ou hábito com treino próprio desfaz só aquele; os outros desfazem o treino do dia
    const own = src.kind === 'task' ? !!src.task.workoutId : !isTraining(item)
    const gone = done ? [] : s.workouts.filter((x) => workoutLog(s, x, day)?.completed && (!own || x.id === w?.id))
    if (done && w && !workoutLog(s, w, day)?.completed) out.push({ t: 'wlog', workoutId: w.id, day, log: { done: w.exercises, completed: true } })
    for (const x of gone) out.push({ t: 'wlog', workoutId: x.id, day, log: null })
    return [...out, ...spreadTraining(s, day, done, w, gone, item)]
  }
  if (src.kind === 'habit' && item.health === 'agua') return waterHabit(s, src.habit.id, day, done)
  out.push(src.kind === 'habit'
    ? { t: 'log', habitId: src.habit.id, day, status: done ? 'feito' : null }
    : { t: 'task.set', id: src.task.id, patch: { doneAt: done ? new Date().toISOString() : null, ...(done && item.health && src.task.dueOn !== day ? { dueOn: day } : {}) } })
  const read = done !== (item.status === 'feito') ? readDay(s, pick ?? { pages: pagesIn(item.title, item.area) }, day, done) : null
  if (read) out.push({ t: 'set', list: 'books', id: read.book.id, patch: read.patch })
  if (src.kind === 'task' && item.health === 'agua') {
    out.push(...waterTo(s, day, (s.water[day] ?? 0) + (src.task.amount ?? 250) * (done ? 1 : -1)))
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

/** Exercícios feitos num treino. Com todos, o treino do dia vai para todos os lugares; tirar um desfaz. */
export function markExercises(s: LifeState, w: Workout, day: string, done: string[], item?: DayItem): Change[] {
  const completed = w.exercises.every((e) => done.includes(e))
  const was = workoutLog(s, w, day)?.completed ?? false
  const out: Change[] = [{ t: 'wlog', workoutId: w.id, day, log: done.length ? { done, completed } : null }]
  if (completed) return [...out, ...spreadTraining(s, day, true, w, [], item)]
  if (was) return [...out, ...spreadTraining(s, day, false, null, [w], item)]
  // ainda no meio: a tarefa aberta já fica ligada ao treino escolhido
  const task = item?.source.kind === 'task' ? item.source.task : null
  if (task && (task.health !== 'treino' || task.workoutId !== w.id)) out.push({ t: 'task.set', id: task.id, patch: { health: 'treino', amount: null, workoutId: w.id } })
  return out
}
