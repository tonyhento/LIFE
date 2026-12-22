import { addDays, minutesOf, weekday, weekDays } from '../lib/dates'
import { logKey, type Area, type Habit, type LifeState, type Task } from './types'

/** O que aparece num dia: tarefa avulsa ou hábito/rotina marcado para aquele dia da semana. */
export interface DayItem {
  key: string
  source: { kind: 'task'; task: Task } | { kind: 'habit'; habit: Habit }
  title: string
  area: Area
  time: string | null
  duration: number | null
  status: 'aberto' | 'feito' | 'pulado'
}

export function dayItems(s: LifeState, day: string): DayItem[] {
  const tasks = s.tasks
    .filter((t) => t.dueOn === day)
    .map((t): DayItem => ({
      key: t.id, source: { kind: 'task', task: t }, title: t.title, area: t.area ?? 'pessoal',
      time: t.dueTime, duration: t.duration, status: t.doneAt ? 'feito' : 'aberto',
    }))
  const habits = s.habits
    // um registro já feito continua visível no dia dele, mesmo que a regra mude depois
    .filter((h) => (!h.archived && h.startsOn <= day && h.days.includes(weekday(day))) || (h.days.length > 0 && !!s.logs[logKey(h.id, day)]))
    .map((h): DayItem => ({
      key: h.id, source: { kind: 'habit', habit: h }, title: h.name, area: h.area,
      time: h.time, duration: h.duration, status: s.logs[logKey(h.id, day)] ?? 'aberto',
    }))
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

export function weekCount(s: LifeState, h: Habit, day: string) {
  return weekDays(day).filter((d) => s.logs[logKey(h.id, d)] === 'feito').length
}
/** Média da semana: cada hábito vale no máximo 100%. */
export function weekRatio(s: LifeState, day: string) {
  const hs = activeHabits(s)
  return hs.length ? hs.reduce((a, h) => a + Math.min(1, weekCount(s, h, day) / h.goal), 0) / hs.length : 0
}
/** Hábitos de hoje: os marcados para este dia da semana e os sem dia certo. */
export function todayHabits(s: LifeState, day: string) {
  return activeHabits(s).filter((h) => h.startsOn <= day && (!h.days.length || h.days.includes(weekday(day))))
}
/** Aproveitamento dos últimos 30 dias em relação à meta semanal; null com menos de uma semana de uso. */
export function monthRatio(s: LifeState, h: Habit, day: string): number | null {
  let span = 30
  while (span > 0 && addDays(day, -span + 1) < h.startsOn) span--
  if (span < 7) return null
  let done = 0
  for (let i = 0; i < span; i++) if (s.logs[logKey(h.id, addDays(day, -i))] === 'feito') done++
  return Math.min(1, done / ((h.goal / 7) * span))
}

/** Fatias do círculo em minutos, sem passar da meia-noite (o que passa vira duas). */
export function slices(start: number, length: number): { start: number; length: number }[] {
  const s = ((start % 1440) + 1440) % 1440
  const len = Math.min(Math.max(length, 0), 1440)
  return s + len <= 1440
    ? [{ start: s, length: len }]
    : [{ start: s, length: 1440 - s }, { start: 0, length: s + len - 1440 }]
}

/** Situação do item agora, para destacar na lista. */
export function moment(i: DayItem, nowMin: number): 'agora' | 'atrasado' | null {
  if (i.status !== 'aberto' || !i.time) return null
  const start = minutesOf(i.time)
  const end = start + (i.duration ?? 30)
  return nowMin >= start && nowMin < end ? 'agora' : nowMin >= end ? 'atrasado' : null
}
