import { addDays, weekDays, weekday } from '../lib/dates'
import { logKey, NO_DAY, type Book, type Goal, type LifeState, type Workout } from './types'

/* ---------- Metas ---------- */
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00Z`) - Date.parse(`${a}T12:00Z`)) / 86_400_000)

/** Quanto do prazo já passou (0 a 1): é o ritmo esperado. */
export function expected(g: Goal, today: string): number {
  return Math.min(1, Math.max(0, days(g.startsOn, today) / days(g.startsOn, g.dueOn)))
}
/** Andamento atual. `null`: depende do Financeiro, que ainda não respondeu (ou está sem internet). */
export function goalValue(s: LifeState, g: Goal, savedCents: number | null): number | null {
  switch (g.source) {
    case 'manual':
      return g.progress
    case 'livros':
      return s.books.filter((b) => b.finishedOn && b.finishedOn >= g.startsOn && b.finishedOn <= g.dueOn).length
    case 'habito':
      return !g.habitId ? 0 : Object.entries(s.logs).filter(([k, v]) => {
        const [id, day] = k.split('|')
        return v === 'feito' && id === g.habitId && day >= g.startsOn && day <= g.dueOn
      }).length
    case 'guardado':
      return savedCents === null ? null : savedCents / 100
  }
}
const isPercent = (g: Goal) => g.source === 'manual' && g.unit === '%'
const isMoney = (g: Goal) => g.source === 'guardado' || g.unit === 'R$'
export function goalAmount(g: Goal, n: number): string {
  if (isMoney(g)) return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + (isPercent(g) ? '%' : '')
}
export interface GoalView { goal: Goal; value: number | null; ratio: number; expected: number; text: string; pace: string }
export function goalView(s: LifeState, g: Goal, today: string, savedCents: number | null): GoalView {
  const value = goalValue(s, g, savedCents)
  const ratio = (value ?? 0) / g.target
  const exp = expected(g, today)
  const unit = isMoney(g) || isPercent(g) ? '' : g.source === 'livros' ? ' livros' : g.unit ? ` ${g.unit}` : g.source === 'habito' ? ' vezes' : ''
  const text = value === null ? 'Conecte à internet para ver' : isPercent(g) ? `${goalAmount(g, value)} concluído` : `${goalAmount(g, value)} de ${goalAmount(g, g.target)}${unit}`
  let pace = ''
  if (value !== null) {
    const gap = (exp - ratio) * g.target
    const behind = isMoney(g) ? Math.round(gap * 100) / 100 : Math.ceil(gap - 1e-9)
    pace = ratio >= 1 ? 'Concluída' : today < g.startsOn ? 'Ainda não começou' : today > g.dueOn ? 'Prazo encerrado'
      : behind > 0 && gap / g.target > 0.01 ? `${goalAmount(g, behind)}${unit} atrás do ritmo` : ratio - exp > 0.03 ? 'À frente do ritmo' : 'No ritmo'
  }
  return { goal: g, value, ratio, expected: exp, text, pace }
}
export const activeGoals = (s: LifeState) => s.goals.filter((g) => !g.archived).sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))
/** Média das metas: cada uma vale no máximo 100%. As que ainda não têm número ficam fora. */
export function goalsAverage(views: GoalView[]) {
  const known = views.filter((v) => v.value !== null)
  const avg = (f: (v: GoalView) => number) => (known.length ? known.reduce((a, v) => a + Math.min(1, f(v)), 0) / known.length : 0)
  return { ratio: avg((v) => v.ratio), expected: avg((v) => v.expected), count: known.length }
}

/* ---------- Saúde ---------- */
export const dayLog = (s: LifeState, day: string) => s.days[day] ?? NO_DAY
export const activeWorkouts = (s: LifeState) => s.workouts.filter((w) => !w.archived).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
export const workoutLog = (s: LifeState, w: Workout, day: string) => s.workoutLogs[logKey(w.id, day)]
export const workoutOf = (s: LifeState, day: string) => activeWorkouts(s).find((w) => w.days.includes(weekday(day))) ?? activeWorkouts(s)[0] ?? null
/** Treinos concluídos na semana e quantos estavam previstos. */
export function trainingWeek(s: LifeState, day: string) {
  const week = weekDays(day)
  const done = Object.entries(s.workoutLogs).filter(([k, l]) => l.completed && week.includes(k.split('|')[1])).length
  const ws = activeWorkouts(s)
  return { done, planned: ws.reduce((a, w) => a + w.days.length, 0) || ws.length }
}
/** Refeições marcadas que ainda existem nas preferências. */
export const mealsDone = (s: LifeState, day: string) => s.settings.meals.filter((m) => dayLog(s, day).meals.includes(m)).length
export const nights = (s: LifeState, day: string) => Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((d) => ({ day: d, minutes: dayLog(s, d).sleep }))

/* ---------- Leituras ---------- */
export const reading = (s: LifeState) => s.books.filter((b) => b.status === 'lendo')
export const readIn = (s: LifeState, year: string) =>
  s.books.filter((b) => b.finishedOn?.startsWith(year)).sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!))
/** Avança páginas; chegar ao fim conclui o livro. */
export function turnPages(b: Book, n: number, today: string): Partial<Omit<Book, 'id'>> {
  const page = Math.max(0, Math.min(b.pages ?? 20000, b.page + n))
  return b.pages && page === b.pages ? { page, status: 'lido', finishedOn: today } : { page }
}

/* ---------- Notas ---------- */
export const recentNotes = (s: LifeState) => [...s.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
export const noteTitle = (n: { title: string; body: string }) => n.title.trim() || n.body.trim().split('\n')[0].slice(0, 60) || 'Sem título'
