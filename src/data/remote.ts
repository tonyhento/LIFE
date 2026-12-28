import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays } from '../lib/dates'
import { DEFAULT_SETTINGS, logKey, type Book, type Change, type Goal, type Habit, type LifeState, type ListName, type Note, type Run, type Task, type Workout } from './types'

/** `rede`: tentar de novo depois. `esquema`: falta a migração. `recusada`: o banco não aceita a mudança. */
export type FailKind = 'rede' | 'esquema' | 'recusada'
export class RemoteError extends Error {
  kind: FailKind
  constructor(kind: FailKind, message: string) {
    super(message)
    this.kind = kind
  }
}

export interface Remote {
  pull(today: string): Promise<LifeState>
  push(change: Change): Promise<void>
}

interface PgResult { error: { code?: string; message: string } | null; status: number }

export function classify({ error, status }: PgResult): RemoteError | null {
  if (!error) return null
  const code = error.code ?? ''
  if (['42P01', '42703', 'PGRST204', 'PGRST205'].includes(code)) return new RemoteError('esquema', error.message)
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return new RemoteError('rede', error.message)
  // tabela existe, mas ainda sem as permissões novas: também é migração pendente
  if (code === '42501' && /permission denied for/.test(error.message)) return new RemoteError('esquema', error.message)
  return new RemoteError('recusada', error.message)
}
const check = (r: PgResult) => {
  const e = classify(r)
  if (e) throw e
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>
const hm = (t: string | null) => (t ? t.slice(0, 5) : null)

const toTask = (r: Row): Task => ({
  id: r.id, title: r.title, notes: r.notes, dueOn: r.due_on, dueTime: hm(r.due_time), duration: r.duration_minutes,
  area: r.area, health: r.health, amount: r.health_amount, workoutId: r.workout_id, doneAt: r.done_at, focus: r.focus_minutes, postponed: r.postponed, createdAt: r.created_at,
})
const toHabit = (r: Row): Habit => ({
  id: r.id, kind: r.kind, name: r.name, area: r.area, health: r.health, goal: r.weekly_goal, days: r.weekdays, time: hm(r.start_time),
  duration: r.duration_minutes, startsOn: r.starts_on, archived: r.archived, position: r.position,
})
const TASK_COLS = {
  title: 'title', notes: 'notes', dueOn: 'due_on', dueTime: 'due_time', duration: 'duration_minutes',
  area: 'area', doneAt: 'done_at', focus: 'focus_minutes', postponed: 'postponed',
  health: 'health', amount: 'health_amount', workoutId: 'workout_id',
} as const
const HABIT_COLS = {
  kind: 'kind', name: 'name', area: 'area', health: 'health', goal: 'weekly_goal', days: 'weekdays', time: 'start_time',
  duration: 'duration_minutes', startsOn: 'starts_on', archived: 'archived', position: 'position',
} as const
const LISTS: Record<ListName, { table: string; cols: Record<string, string> }> = {
  goals: { table: 'life_goals', cols: {
    title: 'title', area: 'area', source: 'source', habitId: 'habit_id', unit: 'unit', target: 'target', progress: 'progress',
    startsOn: 'starts_on', dueOn: 'due_on', nextStep: 'next_step', steps: 'steps', archived: 'archived', position: 'position' } },
  workouts: { table: 'life_workouts', cols: { name: 'name', exercises: 'exercises', days: 'weekdays', habitId: 'habit_id', archived: 'archived', position: 'position' } },
  books: { table: 'life_books', cols: { title: 'title', author: 'author', pages: 'pages', page: 'page', status: 'status', finishedOn: 'finished_on' } },
  notes: { table: 'life_notes', cols: { title: 'title', body: 'body', parentId: 'parent_id' } },
  runs: { table: 'life_runs', cols: { day: 'day', meters: 'meters', seconds: 'seconds', source: 'source' } },
}
const SETTINGS_COLS = { wake: 'wake_time', sleep: 'sleep_time', water: 'water_goal_ml', sleepGoal: 'sleep_goal_minutes', meals: 'meals', books: 'books_goal', areas: 'areas', name: 'display_name', hidden: 'hidden' }
/** Linha do banco -> objeto da tela, pelo mesmo mapa usado para gravar. */
function fromRow<T>(cols: Record<string, string>, r: Row): T {
  return Object.fromEntries([['id', r.id], ...Object.entries(cols).map(([k, c]) => [k, r[c]])]) as T
}
export function columns(map: Record<string, string>, o: object): Row {
  return Object.fromEntries(Object.entries(o).filter(([k, v]) => map[k] && v !== undefined).map(([k, v]) => [map[k], v]))
}

export class SupabaseRemote implements Remote {
  private db: SupabaseClient
  constructor(db: SupabaseClient) {
    this.db = db
  }

  /** O PostgREST devolve no máximo 1.000 linhas por vez; sem paginar, sumiriam dados em silêncio. */
  private async all(page: (from: number, to: number) => PromiseLike<PgResult & { data: Row[] | null }>): Promise<Row[]> {
    const rows: Row[] = []
    for (;;) {
      const r = await page(rows.length, rows.length + 999)
      check(r)
      rows.push(...(r.data ?? []))
      if ((r.data?.length ?? 0) < 1000) return rows
    }
  }

  async pull(today: string): Promise<LifeState> {
    const yearStart = `${today.slice(0, 4)}-01-01`
    const list = (l: ListName) => this.all((a, b) => this.db.from(LISTS[l].table).select('*').order('created_at').order('id').range(a, b))
    // metas ligadas a hábitos contam desde o começo delas, não só os últimos dois meses
    const goals = (await list('goals')).map((r): Goal => ({ ...fromRow<Goal>(LISTS.goals.cols, r), target: Number(r.target), progress: Number(r.progress) }))
    // o mesmo vale para metas de treino, água e sono
    const since = [addDays(today, -62), ...goals.filter((g) => ['treinos', 'agua', 'sono'].includes(g.source)).map((g) => g.startsOn)].sort()[0]
    const logsSince = [since, yearStart, ...goals.filter((g) => g.source === 'habito').map((g) => g.startsOn)].sort()[0]
    const [tasks, habits, logs, water, settings, workouts, workoutLogs, days, books, notes, runs, times] = await Promise.all([
      this.all((a, b) => this.db.from('agenda_tasks')
        .select('id,title,notes,due_on,due_time,duration_minutes,area,done_at,focus_minutes,postponed,health,health_amount,workout_id,created_at')
        .or(`done_at.is.null,due_on.gte.${since}`).order('created_at').order('id').range(a, b)),
      this.all((a, b) => this.db.from('life_habits').select('*').order('created_at').order('id').range(a, b)),
      this.all((a, b) => this.db.from('life_habit_logs').select('habit_id,logged_on,status,note').gte('logged_on', logsSince)
        .order('logged_on').order('habit_id').range(a, b)),
      this.all((a, b) => this.db.from('life_water').select('day,ml').gte('day', since).order('day').range(a, b)),
      this.db.from('life_settings').select(Object.values(SETTINGS_COLS).join(',')).maybeSingle(),
      list('workouts'),
      this.all((a, b) => this.db.from('life_workout_logs').select('workout_id,logged_on,done,completed').gte('logged_on', since)
        .order('logged_on').order('workout_id').range(a, b)),
      this.all((a, b) => this.db.from('life_days').select('day,sleep_minutes,bed_time,meals').gte('day', since).order('day').range(a, b)),
      list('books'),
      list('notes'),
      list('runs'),
      // banco ainda sem esta tabela: o resto sincroniza e valem os horários padrão
      this.all((a, b) => this.db.from('life_habit_times').select('habit_id,day,start_time').gte('day', since).order('day').order('habit_id').range(a, b))
        .catch((e: unknown) => { if (e instanceof RemoteError && e.kind === 'esquema') return [] as Row[]; throw e }),
    ])
    check(settings)
    const cfg = settings.data as unknown as Row | null
    return {
      tasks: tasks.map(toTask),
      habits: habits.map(toHabit),
      logs: Object.fromEntries(logs.map((l) => [logKey(l.habit_id, l.logged_on), l.status])),
      reasons: Object.fromEntries(logs.filter((l) => l.note).map((l) => [logKey(l.habit_id, l.logged_on), l.note])),
      times: Object.fromEntries(times.map((x) => [logKey(x.habit_id, x.day), hm(x.start_time)!])),
      water: Object.fromEntries(water.map((w) => [w.day, w.ml])),
      settings: cfg
        ? { wake: hm(cfg.wake_time)!, sleep: hm(cfg.sleep_time)!, water: cfg.water_goal_ml, sleepGoal: cfg.sleep_goal_minutes, meals: cfg.meals, books: cfg.books_goal, areas: cfg.areas, name: cfg.display_name, hidden: cfg.hidden }
        : DEFAULT_SETTINGS,
      goals,
      workouts: workouts.map((r) => fromRow<Workout>(LISTS.workouts.cols, r)),
      workoutLogs: Object.fromEntries(workoutLogs.map((l) => [logKey(l.workout_id, l.logged_on), { done: l.done, completed: l.completed }])),
      days: Object.fromEntries(days.map((d) => [d.day, { sleep: d.sleep_minutes, bedtime: hm(d.bed_time), meals: d.meals }])),
      books: books.map((r) => fromRow<Book>(LISTS.books.cols, r)),
      notes: notes.map((r): Note => ({ ...fromRow<Note>(LISTS.notes.cols, r), updatedAt: r.updated_at })),
      runs: runs.map((r) => fromRow<Run>(LISTS.runs.cols, r)),
    }
  }

  async push(c: Change): Promise<void> {
    const db = this.db
    // Inclusão repetida (a resposta se perdeu) é ignorada pelo id: nada duplica.
    const once = { onConflict: 'id', ignoreDuplicates: true }
    switch (c.t) {
      case 'task.add':
        return check(await db.from('agenda_tasks').upsert({ id: c.task.id, ...columns(TASK_COLS, c.task) }, once))
      case 'task.set':
        return check(await db.from('agenda_tasks').update(columns(TASK_COLS, c.patch)).eq('id', c.id))
      case 'task.del':
        return check(await db.from('agenda_tasks').delete().eq('id', c.id))
      case 'habit.add':
        return check(await db.from('life_habits').upsert({ id: c.habit.id, ...columns(HABIT_COLS, c.habit) }, once))
      case 'habit.set':
        return check(await db.from('life_habits').update(columns(HABIT_COLS, c.patch)).eq('id', c.id))
      case 'habit.del':
        return check(await db.from('life_habits').delete().eq('id', c.id))
      case 'log':
        return check(c.status
          ? await db.from('life_habit_logs').upsert({ habit_id: c.habitId, logged_on: c.day, status: c.status, note: c.status === 'pulado' ? c.note ?? null : null }, { onConflict: 'habit_id,logged_on' })
          : await db.from('life_habit_logs').delete().eq('habit_id', c.habitId).eq('logged_on', c.day))
      case 'time':
        return check(c.time
          ? await db.from('life_habit_times').upsert({ habit_id: c.habitId, day: c.day, start_time: c.time }, { onConflict: 'habit_id,day' })
          : await db.from('life_habit_times').delete().eq('habit_id', c.habitId).eq('day', c.day))
      case 'water':
        return check(await db.from('life_water').upsert({ day: c.day, ml: c.ml }, { onConflict: 'owner_id,day' }))
      case 'settings':
        return check(await db.from('life_settings').upsert(
          columns(SETTINGS_COLS, c.settings), { onConflict: 'owner_id' }))
      case 'wlog':
        return check(c.log
          ? await db.from('life_workout_logs').upsert({ workout_id: c.workoutId, logged_on: c.day, done: c.log.done, completed: c.log.completed }, { onConflict: 'workout_id,logged_on' })
          : await db.from('life_workout_logs').delete().eq('workout_id', c.workoutId).eq('logged_on', c.day))
      case 'day':
        return check(await db.from('life_days').upsert({ day: c.day, ...columns({ sleep: 'sleep_minutes', bedtime: 'bed_time', meals: 'meals' }, c.patch) }, { onConflict: 'owner_id,day' }))
      case 'add':
      case 'set': {
        const row = columns(LISTS[c.list].cols, c.t === 'add' ? c.item : c.patch)
        if (c.t === 'set' && !Object.keys(row).length) return
        const { table } = LISTS[c.list]
        const send = async (r: Row) => (c.t === 'add' ? await db.from(table).upsert({ id: c.item.id, ...r }, once) : await db.from(table).update(r).eq('id', c.id))
        const res = await send(row)
        // a nota de cima foi excluída em outro aparelho: esta fica no primeiro nível, sem se perder
        if (res.error?.code === '23503' && row.parent_id) return check(await send({ ...row, parent_id: null }))
        return check(res)
      }
      case 'del':
        return check(await db.from(LISTS[c.list].table).delete().eq('id', c.id))
    }
  }
}
