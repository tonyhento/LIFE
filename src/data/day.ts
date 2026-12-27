import { guessHealth } from './capture'
import { minutesOf, weekday } from '../lib/dates'
import { HEALTH_AREA, logKey, type Area, type Habit, type Health, type LifeState, type Settings, type Task } from './types'

/** O que aparece num dia: tarefa avulsa ou hábito/rotina marcado para aquele dia da semana. */
export interface DayItem {
  key: string
  source: { kind: 'task'; task: Task } | { kind: 'habit'; habit: Habit }
  title: string
  area: Area
  time: string | null
  duration: number | null
  status: 'aberto' | 'feito' | 'pulado'
  health: Health | null
}
/** Treino na área Saúde: marcado como Treino ou, nas tarefas, com nome de treino ("Academia"). */
export const isTraining = (i: Pick<DayItem, 'area' | 'health' | 'title' | 'source'>) =>
  i.health === 'treino' || (!i.health && i.area === HEALTH_AREA && i.source.kind === 'task' && guessHealth(i.title).health === 'treino')
/** O que o toque no nome abre: estudo, o cronômetro; treino, os exercícios; o resto, a edição. */
export const itemOpens = (i: DayItem, day: string, today: string): 'foco' | 'treino' | 'editar' =>
  isTraining(i) && day <= today ? 'treino' : i.area === 'estudo' && day === today && i.status === 'aberto' ? 'foco' : 'editar'
export const taskItem = (t: Task): DayItem => ({
  key: t.id, source: { kind: 'task', task: t }, title: t.title, area: t.area ?? 'pessoal',
  time: t.dueTime, duration: t.duration, status: t.doneAt ? 'feito' : 'aberto', health: t.health ?? null,
})
export const habitItem = (s: LifeState, h: Habit, day: string): DayItem => ({
  key: h.id, source: { kind: 'habit', habit: h }, title: h.name, area: h.area,
  time: s.times[logKey(h.id, day)] ?? h.time, duration: h.duration, status: s.logs[logKey(h.id, day)] ?? 'aberto', health: h.health ?? null,
})

export function dayItems(s: LifeState, day: string): DayItem[] {
  const tasks = s.tasks
    .filter((t) => t.dueOn === day)
    .map(taskItem)
  const habits = s.habits
    // um registro já feito continua visível no dia dele, mesmo que a regra mude depois
    .filter((h) => (!h.archived && h.startsOn <= day && h.days.includes(weekday(day))) || (h.days.length > 0 && !!s.logs[logKey(h.id, day)]))
    .map((h) => habitItem(s, h, day))
  return [...tasks, ...habits].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.title.localeCompare(b.title))
}

/** Pulado sai da conta: não é falha. */
export function progress(items: DayItem[]) {
  const valid = items.filter((i) => i.status !== 'pulado')
  const done = valid.filter((i) => i.status === 'feito').length
  return { done, total: valid.length, ratio: valid.length ? done / valid.length : 0 }
}

export const overdue = (s: LifeState, today: string) =>
  s.tasks.filter((t) => !t.doneAt && t.dueOn && t.dueOn < today).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!))
export const undated = (s: LifeState) => s.tasks.filter((t) => !t.doneAt && !t.dueOn)

/** Hábitos que valem para os círculos (rotinas ficam fora). */
export const activeHabits = (s: LifeState) =>
  s.habits.filter((h) => h.kind === 'habito' && !h.archived).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))

/** Hábitos de hoje: os marcados para este dia da semana e os sem dia certo. */
export function todayHabits(s: LifeState, day: string) {
  return activeHabits(s).filter((h) => h.startsOn <= day && (!h.days.length || h.days.includes(weekday(day))))
}
/** Fatias do círculo em minutos, sem passar da meia-noite (o que passa vira duas). */
export function slices(start: number, length: number): { start: number; length: number }[] {
  const s = ((start % 1440) + 1440) % 1440
  const len = Math.min(Math.max(length, 0), 1440)
  return s + len <= 1440
    ? [{ start: s, length: len }]
    : [{ start: s, length: 1440 - s }, { start: 0, length: s + len - 1440 }]
}

/** Onde o sono começa no círculo do dia: o horário padrão ou, se há algo marcado até mais tarde, o fim dessa última atividade. */
export function bedStart(items: Pick<DayItem, 'time' | 'duration'>[], settings: Settings): number {
  const wake = minutesOf(settings.wake)
  const since = (m: number) => (m - wake + 1440) % 1440
  const timed = items.filter((i) => i.time)
  let bed = minutesOf(settings.sleep)
  // empurra o sono para o fim de uma atividade que atravessa o horário de dormir (começa antes, acaba depois); repete para noites com várias
  for (let guard = 0; guard <= timed.length; guard++) {
    const late = timed.map((i) => (minutesOf(i.time!) + (i.duration ?? 30)) % 1440)
      .filter((end, k) => since(minutesOf(timed[k].time!)) < since(bed) && since(end) > since(bed))
    if (!late.length) break
    bed = late.reduce((a, b) => (since(b) > since(a) ? b : a))
  }
  return bed
}

/** Situação do item agora, para destacar na lista. */
export function moment(i: DayItem, nowMin: number): 'agora' | 'atrasado' | null {
  if (i.status !== 'aberto' || !i.time) return null
  const start = minutesOf(i.time)
  const end = start + (i.duration ?? 30)
  return nowMin >= start && nowMin < end ? 'agora' : nowMin >= end ? 'atrasado' : null
}

/** Dias em que houve treino, venha o registro do treino montado, da tarefa ou do hábito. */
export function trainedDays(s: LifeState): Set<string> {
  const habits = new Set(s.habits.filter((h) => isTraining(habitItem(s, h, ''))).map((h) => h.id))
  return new Set([
    ...Object.entries(s.workoutLogs).filter(([, l]) => l.completed).map(([k]) => k.split('|')[1]),
    ...s.tasks.filter((t) => t.doneAt && t.dueOn && isTraining(taskItem(t))).map((t) => t.dueOn!),
    ...Object.entries(s.logs).filter(([k, v]) => v === 'feito' && habits.has(k.split('|')[0])).map(([k]) => k.split('|')[1]),
  ])
}
