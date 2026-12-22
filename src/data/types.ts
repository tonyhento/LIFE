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
export interface Settings { wake: string; sleep: string; water: number }
export const DEFAULT_SETTINGS: Settings = { wake: '06:30', sleep: '23:00', water: 2000 }

export interface LifeState {
  tasks: Task[]
  habits: Habit[]
  /** "<hábito>|<dia>" -> situação */
  logs: Record<string, LogStatus>
  /** dia -> ml */
  water: Record<string, number>
  settings: Settings
}
export const EMPTY: LifeState = { tasks: [], habits: [], logs: {}, water: {}, settings: DEFAULT_SETTINGS }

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

export const logKey = (habitId: string, day: string) => `${habitId}|${day}`
