export const AREAS = ['trabalho', 'estudo', 'treino', 'casa', 'leitura', 'pessoal'] as const
export type Area = (typeof AREAS)[number]
export const AREA_LABEL: Record<Area, string> = {
  trabalho: 'Trabalho', estudo: 'Estudo', treino: 'Treino', casa: 'Casa', leitura: 'Leitura', pessoal: 'Pessoal',
}

/** Tarefa avulsa. É a MESMA tabela de tarefas do Raiz (agenda_tasks). */
export interface Task {
  id: string
  title: string
  notes: string | null
  dueOn: string | null
  dueTime: string | null
  /** Minutos previstos; define o tamanho da fatia no círculo. */
  duration: number | null
  area: Area | null
  doneAt: string | null
  /** Minutos de foco já registrados. */
  focus: number
  /** Quantas vezes foi adiada. */
  postponed: number
  createdAt: string
}

/**
 * Regra que se repete. `habito` conta nos círculos de hábitos; `rotina`
 * (ex.: Trabalho) só ocupa espaço no dia.
 */
export interface Habit {
  id: string
  kind: 'habito' | 'rotina'
  name: string
  area: Area
  /** Vezes por semana (1 a 7). */
  goal: number
  /** Dias em que aparece no dia (0 = domingo). Vazio = sem dia certo. */
  days: number[]
  time: string | null
  duration: number | null
  startsOn: string
  archived: boolean
  position: number
}

export type LogStatus = 'feito' | 'pulado'
export interface Settings {
  wake: string
  sleep: string
  /** ml por dia */
  water: number
  /** minutos de sono por noite */
  sleepGoal: number
  meals: string[]
  /** livros por ano */
  books: number
}
export const DEFAULT_SETTINGS: Settings = {
  wake: '06:30', sleep: '23:00', water: 2000, sleepGoal: 480, meals: ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'], books: 12,
}

export type GoalArea = Area | 'dinheiro'
/** De onde vem o andamento: você digita, ou ele sai dos seus registros. */
export type GoalSource = 'manual' | 'habito' | 'livros' | 'guardado'
export interface Goal {
  id: string
  title: string
  area: GoalArea
  source: GoalSource
  habitId: string | null
  unit: string
  target: number
  progress: number
  startsOn: string
  dueOn: string
  nextStep: string | null
  archived: boolean
  position: number
}
export interface Workout {
  id: string
  name: string
  exercises: string[]
  days: number[]
  /** Hábito marcado quando o treino é concluído. */
  habitId: string | null
  archived: boolean
  position: number
}
export interface WorkoutLog { done: string[]; completed: boolean }
export interface DayLog {
  /** Minutos dormidos na noite que terminou neste dia. */
  sleep: number | null
  meals: string[]
}
export interface Book {
  id: string
  title: string
  author: string | null
  pages: number | null
  page: number
  status: 'quero' | 'lendo' | 'lido'
  finishedOn: string | null
}
export interface Note { id: string; title: string; body: string; updatedAt: string }

/** Listas simples: incluir, mudar e excluir funcionam igual para todas. */
export interface Lists { goals: Goal; workouts: Workout; books: Book; notes: Note }
export type ListName = keyof Lists

export interface LifeState {
  tasks: Task[]
  habits: Habit[]
  /** "<hábito>|<dia>" -> situação */
  logs: Record<string, LogStatus>
  /** dia -> ml */
  water: Record<string, number>
  settings: Settings
  goals: Goal[]
  workouts: Workout[]
  /** "<treino>|<dia>" -> exercícios feitos */
  workoutLogs: Record<string, WorkoutLog>
  days: Record<string, DayLog>
  books: Book[]
  notes: Note[]
}
export const EMPTY: LifeState = {
  tasks: [], habits: [], logs: {}, water: {}, settings: DEFAULT_SETTINGS, goals: [], workouts: [], workoutLogs: {}, days: {}, books: [], notes: [],
}
export const NO_DAY: DayLog = { sleep: null, meals: [] }

/** Uma mudança. Todas podem ser repetidas sem duplicar nada (o id nasce no aparelho). */
export type Change =
  | { t: 'task.add'; task: Task }
  | { t: 'task.set'; id: string; patch: Partial<Omit<Task, 'id' | 'createdAt'>> }
  | { t: 'task.del'; id: string }
  | { t: 'habit.add'; habit: Habit }
  | { t: 'habit.set'; id: string; patch: Partial<Omit<Habit, 'id'>> }
  | { t: 'habit.del'; id: string }
  | { t: 'log'; habitId: string; day: string; status: LogStatus | null }
  | { t: 'water'; day: string; ml: number }
  | { t: 'settings'; settings: Settings }
  | { t: 'wlog'; workoutId: string; day: string; log: WorkoutLog | null }
  | { t: 'day'; day: string; patch: Partial<DayLog> }
  | ListChange
export type ListChange = { [L in ListName]:
  | { t: 'add'; list: L; item: Lists[L] }
  | { t: 'set'; list: L; id: string; patch: Partial<Omit<Lists[L], 'id'>> }
  | { t: 'del'; list: L; id: string }
}[ListName]

export const logKey = (habitId: string, day: string) => `${habitId}|${day}`
