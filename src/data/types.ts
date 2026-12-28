/** Área de fábrica (a chave) ou criada pela pessoa (o próprio nome). */
export type Area = string
/** A chave `treino` ficou no banco; na tela a área é Saúde. */
export const HEALTH_AREA = 'treino'
export const AREAS: readonly Area[] = ['trabalho', 'estudo', HEALTH_AREA, 'casa', 'leitura', 'pessoal']
const AREA_LABEL: Record<string, string> = {
  trabalho: 'Trabalho', estudo: 'Estudo', treino: 'Saúde', casa: 'Casa', leitura: 'Leitura', pessoal: 'Pessoal', dinheiro: 'Dinheiro',
}
export const areaLabel = (a: Area) => (Object.hasOwn(AREA_LABEL, a) ? AREA_LABEL[a] : a)
/** Já existe uma área com esse nome? Devolve o valor dela. */
export function findArea(name: string, custom: readonly string[]): Area | undefined {
  const n = name.trim().toLowerCase()
  return [...Object.keys(AREA_LABEL), ...custom].find((a) => a.toLowerCase() === n || areaLabel(a).toLowerCase() === n)
}

/** O que concluir a tarefa registra em Saúde. */
export type Health = 'agua' | 'treino' | 'corrida' | 'sono'
export const HEALTH_LABEL: Record<Health, string> = { agua: 'Água', treino: 'Treino', corrida: 'Corrida', sono: 'Sono' }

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
  health: Health | null
  /** Previsto: ml de água ou metros de corrida. */
  amount: number | null
  /** Treino montado que a tarefa conclui. */
  workoutId: string | null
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
  /** `corrida`: marcar pede distância e tempo. */
  health: Health | null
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
  /** Áreas criadas pela pessoa. */
  areas: string[]
  /** Como o LIFE chama a pessoa; `null` usa o nome da conta. */
  name: string | null
  /** Partes escondidas do menu e do Início. */
  hidden: Part[]
}
/** Partes do painel que dá para esconder. O id é o endereço da página. */
export const PARTS = [
  { id: 'hoje', label: 'Hoje' }, { id: 'metas', label: 'Metas' }, { id: 'financeiro', label: 'Financeiro' }, { id: 'habitos', label: 'Hábitos' },
  { id: 'saude', label: 'Saúde' }, { id: 'leituras', label: 'Leituras' }, { id: 'notas', label: 'Notas' },
] as const
export type Part = (typeof PARTS)[number]['id']
export const DEFAULT_SETTINGS: Settings = {
  wake: '06:30', sleep: '23:00', water: 2000, sleepGoal: 480, meals: ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'], books: 12, areas: [], name: null, hidden: [],
}

/** Área comum ou `dinheiro`. */
export type GoalArea = Area
/** De onde vem o andamento: você digita, ou ele sai dos seus registros. */
export type GoalSource = 'manual' | 'habito' | 'livros' | 'guardado' | 'corrida' | 'km' | 'treinos' | 'agua' | 'sono'
/** Passo de uma meta. `done` é o dia em que foi concluído. O de id "final" é o teste final. */
export interface GoalStep { id: string; text: string; done: string | null }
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
  /** Primeiro passo em aberto. */
  nextStep: string | null
  /** Falta em cópias salvas antes desta versão. */
  steps?: GoalStep[]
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
  /** Horário em que foi dormir nessa noite (HH:MM, pode passar da meia-noite). Nulo = não informado. */
  bedtime?: string | null
  meals: string[]
}
/** Corrida feita. `source`: tarefa ("id") ou hábito ("id|dia") que ela concluiu. */
export interface Run { id: string; day: string; meters: number; seconds: number | null; source: string | null }
export interface Book {
  id: string
  title: string
  author: string | null
  pages: number | null
  page: number
  status: 'quero' | 'lendo' | 'lido'
  finishedOn: string | null
}
/** `parentId`: nota em que esta fica dentro; nulo no primeiro nível. */
export interface Note { id: string; title: string; body: string; parentId: string | null; updatedAt: string }

/** Listas simples: incluir, mudar e excluir funcionam igual para todas. */
export interface Lists { goals: Goal; workouts: Workout; books: Book; notes: Note; runs: Run }
export type ListName = keyof Lists

export interface LifeState {
  tasks: Task[]
  habits: Habit[]
  /** "<hábito>|<dia>" -> situação */
  logs: Record<string, LogStatus>
  /** hábito|dia -> horário só daquele dia */
  times: Record<string, string>
  /** Por que o hábito foi pulado naquele dia, na mesma chave de `logs`. */
  reasons: Record<string, string>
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
  runs: Run[]
}
export const EMPTY: LifeState = {
  tasks: [], habits: [], logs: {}, times: {}, reasons: {}, water: {}, settings: DEFAULT_SETTINGS, goals: [], workouts: [], workoutLogs: {}, days: {}, books: [], notes: [], runs: [],
}
export const NO_DAY: DayLog = { sleep: null, bedtime: null, meals: [] }

/** Uma mudança. Todas podem ser repetidas sem duplicar nada (o id nasce no aparelho). */
export type Change =
  | { t: 'task.add'; task: Task }
  | { t: 'time'; habitId: string; day: string; time: string | null }
  | { t: 'task.set'; id: string; patch: Partial<Omit<Task, 'id' | 'createdAt'>> }
  | { t: 'task.del'; id: string }
  | { t: 'habit.add'; habit: Habit }
  | { t: 'habit.set'; id: string; patch: Partial<Omit<Habit, 'id'>> }
  | { t: 'habit.del'; id: string }
  | { t: 'log'; habitId: string; day: string; status: LogStatus | null; note?: string | null }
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
