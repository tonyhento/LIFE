import { noteLines } from './blocks'
import { addDays, shortDate, weekDays, weekday } from '../lib/dates'
import { trainedDays } from './day'
import { logKey, NO_DAY, type Book, type Goal, type GoalStep, type GoalSource, type LifeState, type Note, type Run, type Workout } from './types'

/* ---------- Metas ---------- */
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00Z`) - Date.parse(`${a}T12:00Z`)) / 86_400_000)

/** Quanto do prazo já passou (0 a 1): é o ritmo esperado. */
export function expected(g: Goal, today: string): number {
  return Math.min(1, Math.max(0, days(g.startsOn, today) / days(g.startsOn, g.dueOn)))
}
const inGoal = (g: Goal, day: string) => day >= g.startsOn && day <= g.dueOn
/** Corridas dentro do prazo da meta, da mais nova para a mais antiga. */
export const runsOf = (s: LifeState, g: Goal) => sortedRuns(s).filter((r) => inGoal(g, r.day))
/** Unidade das metas que se preenchem sozinhas. */
const UNIT: Partial<Record<GoalSource, string>> = { livros: 'livros', habito: 'vezes', corrida: 'km', km: 'km', treinos: 'treinos', agua: 'dias', sono: 'noites' }
export const goalUnit = (g: Pick<Goal, 'source' | 'unit'>) => (g.source === 'manual' ? g.unit : g.unit || UNIT[g.source] || '')
/** Meta sem número ("tirar a certificação"): vai de 0 a 100 e termina quando a pessoa diz que alcançou. */
export const isOpenGoal = (g: Pick<Goal, 'unit'>) => g.unit === '%'
/** Passos da meta. O "próximo passo" de antes desta versão vale como o primeiro. */
export const goalSteps = (g: Goal): GoalStep[] => {
  const list = (g.steps ?? []).filter((x) => x.id !== 'final')
  return list.length || !g.nextStep ? list : [{ id: 'proximo', text: g.nextStep, done: null }]
}
export const finalStep = (g: Goal) => (g.steps ?? []).find((x) => x.id === 'final')
/** Meta sem número com passos: eles somam 90% e o teste final dá os 10% que faltam. */
export const isStepped = (g: Goal) => g.source === 'manual' && isOpenGoal(g) && goalSteps(g).length > 0
/** Grava os passos e mantém o "próximo passo" igual ao primeiro em aberto. */
export const withSteps = (g: Goal | null, steps: GoalStep[], final = g ? finalStep(g) : undefined): Pick<Goal, 'steps' | 'nextStep'> =>
  ({ steps: [...steps, ...(final?.text ? [final] : [])], nextStep: steps.find((x) => !x.done)?.text ?? null })
/** O teste final só abre com todos os passos concluídos. */
export const isTestOpen = (g: Goal) => goalSteps(g).every((x) => x.done)
const stepsRatio = (g: Goal) => { const all = goalSteps(g); return all.filter((x) => x.done).length / all.length }
const habitDays = (s: LifeState, g: Goal) => (!g.habitId ? 0 : Object.entries(s.logs).filter(([k, v]) => {
  const [id, day] = k.split('|')
  return v === 'feito' && id === g.habitId && inGoal(g, day)
}).length)
/** Quantas vezes o hábito cabe no prazo: os dias marcados nele ou, sem dia certo, as vezes por semana. */
export function plannedDays(s: LifeState, g: Goal): number {
  const h = s.habits.find((x) => x.id === g.habitId)
  if (!h) return 1
  const span = days(g.startsOn, g.dueOn) + 1
  const n = h.days.length ? Array.from({ length: span }, (_, i) => weekday(addDays(g.startsOn, i))).filter((d) => h.days.includes(d)).length : Math.round((span / 7) * h.goal)
  return Math.max(1, n)
}
/** Andamento atual. `null`: depende do Financeiro, que ainda não respondeu (ou está sem internet). */
export function goalValue(s: LifeState, g: Goal, savedCents: number | null): number | null {
  switch (g.source) {
    case 'manual':
      return isStepped(g) ? (isTestOpen(g) && g.progress >= 100 ? 100 : Math.round(stepsRatio(g) * 90)) : g.progress
    case 'livros':
      return booksFor(s, g).length
    case 'habito':
      if (!isOpenGoal(g)) return habitDays(s, g)
      // cumprir todos os dias ainda não é alcançar: o 100% quem dá é a pessoa
      return g.progress >= 100 ? 100 : Math.min(99, Math.floor((habitDays(s, g) / plannedDays(s, g)) * 100))
    case 'corrida':
      return Math.max(0, ...runsOf(s, g).map((r) => r.meters)) / 1000
    case 'km':
      return runsOf(s, g).reduce((a, r) => a + r.meters, 0) / 1000
    case 'treinos': // dias diferentes: treino montado, tarefa e hábito do mesmo dia contam uma vez
      return [...trainedDays(s)].filter((d) => inGoal(g, d)).length
    case 'agua':
      return Object.entries(s.water).filter(([d, ml]) => inGoal(g, d) && ml >= s.settings.water).length
    case 'sono':
      return Object.entries(s.days).filter(([d, l]) => inGoal(g, d) && (l.sleep ?? 0) >= s.settings.sleepGoal).length
    case 'guardado':
      return savedCents === null ? null : savedCents / 100
  }
}
const isPercent = isOpenGoal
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
  const unit = isMoney(g) || isPercent(g) || !goalUnit(g) ? '' : ` ${goalUnit(g)}`
  const text = value === null ? 'Conecte à internet para ver' : isPercent(g) ? (ratio >= 1 ? 'Alcançada' : g.source === 'habito' ? `${habitDays(s, g)} de ${plannedDays(s, g)} dias` : isStepped(g) ? (stepsRatio(g) === 1 ? 'Falta só o teste final' : `${goalSteps(g).filter((x) => x.done).length} de ${goalSteps(g).length} ${goalSteps(g).length === 1 ? 'passo' : 'passos'}`) : `${goalAmount(g, value)} concluído`) : `${goalAmount(g, value)} de ${goalAmount(g, g.target)}${unit}`
  let pace = ''
  if (value !== null) {
    const gap = (exp - ratio) * g.target
    const left = Math.round((g.target - value) * 100) / 100
    const behind = isMoney(g) ? Math.round(gap * 100) / 100 : Math.ceil(gap - 1e-9)
    const rest = days(today, g.dueOn)
    pace = ratio >= 1 ? (isPercent(g) ? '' : 'Concluída') : today < g.startsOn && !(g.source === 'livros' && value > 0) ? 'Ainda não começou' : today > g.dueOn ? 'Prazo encerrado'
      // a maior distância não cresce todo dia: ritmo não faz sentido, falta quanto faz
      : isPercent(g) && g.source === 'manual' ? (rest === 0 ? 'O prazo é hoje' : rest === 1 ? 'Falta 1 dia' : `Faltam ${rest} dias`)
      : g.source === 'corrida' ? `${left === 1 ? 'Falta' : 'Faltam'} ${goalAmount(g, left)} km`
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
/** Primeiro dia do treino na semana, de segunda (0) a domingo (6); sem dia certo vai para o fim. */
const firstDay = (w: Workout) => Math.min(7, ...w.days.map((d) => (d + 6) % 7))
/** Na ordem da semana, que é a ordem em que se treina. */
export const activeWorkouts = (s: LifeState) => s.workouts.filter((w) => !w.archived).sort((a, b) => firstDay(a) - firstDay(b) || a.position - b.position || a.name.localeCompare(b.name))
export const workoutLog = (s: LifeState, w: Workout, day: string) => s.workoutLogs[logKey(w.id, day)]
export const workoutOf = (s: LifeState, day: string) => activeWorkouts(s).find((w) => w.days.includes(weekday(day))) ?? activeWorkouts(s)[0] ?? null
const REPS = String.raw`\d+(?:\s*(?:-|–|a|/)\s*\d+)*`
const UNIT_END = String.raw`(?:s|segs?|segundos?|min|mins|minutos?|h|horas?|reps?)\.?`
const SERIES = new RegExp(String.raw`^(.*?\S)(?:\s*[-–:,]\s*|\s+)(\d+\s*[x×]\s*(?:${REPS}(?:\s*${UNIT_END})?|falha|m[áa]x\.?)|${REPS}\s*${UNIT_END})$`, 'i')
/** "Agachamento 4x6-8" -> nome e série; sem série no fim, fica tudo no nome. Só muda a exibição. */
export function splitExercise(text: string): { name: string; series: string } {
  const m = SERIES.exec(text.trim())
  return m ? { name: m[1], series: m[2] } : { name: text.trim(), series: '' }
}
/** Treinos concluídos na semana e quantos estavam previstos. */
export function trainingWeek(s: LifeState, day: string) {
  const trained = trainedDays(s)
  const done = weekDays(day).filter((d) => trained.has(d)).length
  const ws = activeWorkouts(s)
  return { done, planned: ws.reduce((a, w) => a + w.days.length, 0) || ws.length }
}
/** Refeições marcadas que ainda existem nas preferências. */
export const mealsDone = (s: LifeState, day: string) => s.settings.meals.filter((m) => dayLog(s, day).meals.includes(m)).length
export const nights = (s: LifeState, day: string) => Array.from({ length: 7 }, (_, i) => addDays(day, i - 6)).map((d) => ({ day: d, minutes: dayLog(s, d).sleep }))

/* ---------- Corridas ---------- */
export const sortedRuns = (s: LifeState): Run[] => [...s.runs].sort((a, b) => b.day.localeCompare(a.day))
export const formatKm = (meters: number) => `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} km`
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`
export const formatTime = (sec: number) => (sec % 60 ? `${clock(sec)} min` : `${sec / 60} min`)
/** Minutos por quilômetro. */
export const formatPace = (r: Pick<Run, 'meters' | 'seconds'>) => (r.seconds ? `${clock(Math.round(r.seconds / (r.meters / 1000)))} por km` : '')

/* ---------- Leituras ---------- */
export const reading = (s: LifeState) => s.books.filter((b) => b.status === 'lendo')
const finished = (s: LifeState, ok: (day: string) => boolean) => s.books.filter((b) => b.finishedOn && ok(b.finishedOn)).sort((a, b) => b.finishedOn!.localeCompare(a.finishedOn!))
/** Livros que contam na meta: os concluídos no prazo e os do mês anterior ao começo, se nenhuma outra meta de livros já os conta. */
export const booksFor = (s: LifeState, g: Goal) =>
  finished(s, (d) => inGoal(g, d) || (d < g.startsOn && d >= addDays(g.startsOn, -31) && !s.goals.some((x) => x.id !== g.id && x.source === 'livros' && inGoal(x, d))))
/** A meta de livros que Leituras acompanha: a que está valendo ou, se não há, a próxima. Sem meta, o número do Perfil no ano atual. */
export function bookPlan(s: LifeState, today: string): { goal: Goal | null; target: number; when: string; read: Book[] } {
  const year = today.slice(0, 4)
  const goal = activeGoals(s).filter((g) => g.source === 'livros' && g.dueOn >= today).sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.dueOn.localeCompare(b.dueOn))[0]
  if (!goal) return { goal: null, target: s.settings.books, when: `em ${year}`, read: finished(s, (d) => d.startsWith(year)) }
  const whole = goal.startsOn.slice(0, 4) === goal.dueOn.slice(0, 4) && goal.dueOn.endsWith('12-31')
  return { goal, target: goal.target, when: whole ? `em ${goal.dueOn.slice(0, 4)}` : `até ${shortDate(goal.dueOn)}`, read: booksFor(s, goal) }
}
/** Avança páginas; chegar ao fim conclui o livro. */
export function turnPages(b: Book, n: number, today: string): Partial<Omit<Book, 'id'>> {
  const page = Math.max(0, Math.min(b.pages ?? 20000, b.page + n))
  return b.pages && page === b.pages ? { page, status: 'lido', finishedOn: today } : { page }
}

/** "Ler 20 páginas" na área Leitura: quantas páginas valem ao concluir. 0: não mexe no livro. */
export const pagesIn = (name: string, area: string) => (area === 'leitura' ? Number(/(\d{1,3})\s*p[aá]g/i.exec(name)?.[1] ?? 0) : 0)
/** Livros que uma leitura pode mexer. Ao desmarcar, vale também o que foi terminado naquele dia. */
export const booksOf = (s: LifeState, day: string, done: boolean) => [...(done ? [] : s.books.filter((b) => b.status === 'lido' && b.finishedOn === day)), ...reading(s)]
/** Leitura do dia num livro; sem escolha, vale o primeiro aberto. */
export interface Reading { bookId?: string; pages: number }
/** Concluir avança o livro e reabrir volta; o que tinha acabado naquele dia volta para Lendo agora. */
export function readDay(s: LifeState, { bookId, pages }: Reading, day: string, done: boolean): { book: Book; patch: Partial<Omit<Book, 'id'>> } | null {
  const list = booksOf(s, day, done)
  const book = bookId ? list.find((b) => b.id === bookId) : list[0]
  if (!book || !pages) return null
  return { book, patch: done ? turnPages(book, pages, day) : { page: Math.max(0, book.page - pages), ...(book.status === 'lido' ? { status: 'lendo' as const, finishedOn: null } : {}) } }
}
export function readText(read: ReturnType<typeof readDay>, done: boolean): string {
  if (!read) return done ? 'Feita' : 'Reaberta'
  const { book, patch } = read
  return patch.status === 'lido' ? `Você terminou ${book.title}!` : `${book.title}: ${done ? 'agora' : 'de volta'} na página ${patch.page}${book.pages ? ` de ${book.pages}` : ''}`
}

/* ---------- Notas ---------- */
export const recentNotes = (s: LifeState) => [...s.notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
/** Notas dentro de notas. Ligação quebrada ou em círculo (dois aparelhos mudando juntos) volta ao primeiro nível: nenhuma nota some. */
export function noteTree(s: LifeState) {
  const byId = new Map(s.notes.map((n) => [n.id, n]))
  const parent = (n: Note): Note | null => {
    const first = byId.get(n.parentId ?? '') ?? null
    const seen = new Set<string>()
    for (let p = first; p && !seen.has(p.id); p = byId.get(p.parentId ?? '') ?? null) { if (p.id === n.id) return null; seen.add(p.id) }
    return first
  }
  const kids = new Map<string | null, Note[]>()
  for (const n of recentNotes(s)) { const k = parent(n)?.id ?? null; kids.set(k, [...(kids.get(k) ?? []), n]) }
  const children = (id: string | null) => kids.get(id) ?? []
  /** Tudo o que está dentro, em qualquer nível; cada nota vem depois da que a contém. */
  const inside = (id: string): Note[] => children(id).flatMap((n) => [n, ...inside(n.id)])
  /** Notas acima desta, da mais alta para a mais próxima. */
  const path = (n: Note): Note[] => { const p = parent(n); return p ? [...path(p), p] : [] }
  return { children, inside, path, parent }
}
export type NoteTree = ReturnType<typeof noteTree>
export const noteTitle = (n: { title: string; body: string }) => n.title.trim() || noteLines(n.body)[0]?.slice(0, 60) || 'Sem título'
