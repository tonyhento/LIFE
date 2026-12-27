import { guessHealth } from './capture'
import { addDays, minutesOf, weekday } from '../lib/dates'
import { HEALTH_AREA, logKey, type Area, type Habit, type Health, type LifeState, type Task } from './types'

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

/** O hábito é para esse dia da semana? Sem dia escolhido, vale para todos. */
export const isHabitDay = (h: Pick<Habit, 'days'>, day: string) => !h.days.length || h.days.includes(weekday(day))

export function dayItems(s: LifeState, day: string): DayItem[] {
  const tasks = s.tasks
    .filter((t) => t.dueOn === day)
    .map(taskItem)
  const habits = s.habits
    // um registro já feito continua visível no dia dele, mesmo que a regra mude depois
    .filter((h) => (!h.archived && h.startsOn <= day && isHabitDay(h, day)) || !!s.logs[logKey(h.id, day)])
    .map((h) => habitItem(s, h, day))
  return [...tasks, ...habits].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99') || a.title.localeCompare(b.title))
}

/** Pulado sai da conta: não é falha. */
export function progress(items: DayItem[]) {
  const valid = items.filter((i) => i.status !== 'pulado')
  const done = valid.filter((i) => i.status === 'feito').length
  return { done, total: valid.length, ratio: valid.length ? done / valid.length : 0 }
}

/** Tarefas de dias anteriores em aberto. A que virou a noite só conta como atrasada depois que acaba. */
export function overdue(s: LifeState, today: string, nowMin: number) {
  const now = new Set(running(s, today, nowMin).map((i) => i.key))
  return s.tasks.filter((t) => !t.doneAt && t.dueOn && t.dueOn < today && !now.has(t.id)).sort((a, b) => a.dueOn!.localeCompare(b.dueOn!))
}
export const undated = (s: LifeState) => s.tasks.filter((t) => !t.doneAt && !t.dueOn)

/** Hábitos que valem para os círculos (rotinas ficam fora). */
export const activeHabits = (s: LifeState) =>
  s.habits.filter((h) => h.kind === 'habito' && !h.archived).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))

/** Hábitos de hoje: os marcados para este dia da semana, os sem dia certo e o que foi feito fora do dia. */
export function todayHabits(s: LifeState, day: string) {
  return activeHabits(s).filter((h) => (h.startsOn <= day && isHabitDay(h, day)) || s.logs[logKey(h.id, day)] === 'feito')
}
const DAY = 1440
const lasts = (i: Pick<DayItem, 'duration'>) => i.duration ?? 30
/** Itens de ontem que passaram da meia-noite e seguem neste dia. */
export const carried = (s: LifeState, day: string) =>
  dayItems(s, addDays(day, -1)).filter((i) => i.time && i.status !== 'pulado' && minutesOf(i.time) + lasts(i) > DAY)
/** Dos que vieram de ontem, os que ainda estão acontecendo. */
export const running = (s: LifeState, today: string, nowMin: number) =>
  carried(s, today).filter((i) => moment(i, nowMin + DAY) === 'agora')

export interface Slice { start: number; length: number }
/**
 * Círculo de um dia, das 0h às 23h59: nada dá a volta. O que passa da meia-noite para em 24h e continua no círculo do dia seguinte.
 * O sono tem duas pontas: a madrugada (a noite que termina neste dia) e o fim da noite, e começa quando a última atividade acaba.
 */
export function dayCircle(s: LifeState, day: string): { items: (Slice & { item: DayItem; carried: boolean })[]; sleep: Slice[] } {
  const items = [
    ...carried(s, day).map((item) => ({ item, carried: true, start: 0, length: Math.min(DAY, minutesOf(item.time!) + lasts(item) - DAY) })),
    ...dayItems(s, day).filter((i) => i.time).map((item) => { const start = minutesOf(item.time!); return { item, carried: false, start, length: Math.min(lasts(item), DAY - start) } }),
  ]
  /** Adia o sono enquanto houver uma atividade em cima do horário de dormir. */
  const after = (bed: number) => {
    for (const i of items.filter((x) => x.item.status !== 'pulado').sort((a, b) => a.start - b.start)) if (i.start <= bed && i.start + i.length > bed) bed = i.start + i.length
    return bed
  }
  const wake = minutesOf(s.settings.wake)
  const bed = minutesOf(s.settings.sleep)
  const log = s.days[day]
  const real = log?.sleep && log.bedtime ? minutesOf(log.bedtime) : null
  // anotado em Saúde: vale o horário real; a parte antes da meia-noite é do círculo de ontem
  const [from, to] = real === null ? [after(bed > wake ? 0 : bed), wake] : real + log.sleep! > DAY ? [0, real + log.sleep! - DAY] : [real, real + log.sleep!]
  const night = bed > wake ? after(bed) : DAY
  return { items, sleep: [{ start: from, length: to - from }, { start: night, length: DAY - night }].filter((x) => x.length > 0) }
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
