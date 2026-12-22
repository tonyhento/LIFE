import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays } from '../lib/dates'
import { AREAS, DEFAULT_SETTINGS, logKey, type Change, type Habit, type LifeState, type Task } from './types'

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
  area: AREAS.includes(r.area) ? r.area : null, doneAt: r.done_at, focus: r.focus_minutes, postponed: r.postponed, createdAt: r.created_at,
})
const toHabit = (r: Row): Habit => ({
  id: r.id, kind: r.kind, name: r.name, area: r.area, goal: r.weekly_goal, days: r.weekdays, time: hm(r.start_time),
  duration: r.duration_minutes, startsOn: r.starts_on, archived: r.archived, position: r.position,
})
const TASK_COLS = {
  title: 'title', notes: 'notes', dueOn: 'due_on', dueTime: 'due_time', duration: 'duration_minutes',
  area: 'area', doneAt: 'done_at', focus: 'focus_minutes', postponed: 'postponed',
} as const
const HABIT_COLS = {
  kind: 'kind', name: 'name', area: 'area', goal: 'weekly_goal', days: 'weekdays', time: 'start_time',
  duration: 'duration_minutes', startsOn: 'starts_on', archived: 'archived', position: 'position',
} as const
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
    const since = addDays(today, -62)
    const [tasks, habits, logs, water, settings] = await Promise.all([
      this.all((a, b) => this.db.from('agenda_tasks')
        .select('id,title,notes,due_on,due_time,duration_minutes,area,done_at,focus_minutes,postponed,created_at')
        .or(`done_at.is.null,due_on.gte.${since}`).order('created_at').order('id').range(a, b)),
      this.all((a, b) => this.db.from('life_habits').select('*').order('created_at').order('id').range(a, b)),
      this.all((a, b) => this.db.from('life_habit_logs').select('habit_id,logged_on,status').gte('logged_on', since)
        .order('logged_on').order('habit_id').range(a, b)),
      this.all((a, b) => this.db.from('life_water').select('day,ml').gte('day', since).order('day').range(a, b)),
      this.db.from('life_settings').select('wake_time,sleep_time,water_goal_ml').maybeSingle(),
    ])
    check(settings)
    const cfg = settings.data as Row | null
    return {
      tasks: tasks.map(toTask),
      habits: habits.map(toHabit),
      logs: Object.fromEntries(logs.map((l) => [logKey(l.habit_id, l.logged_on), l.status])),
      water: Object.fromEntries(water.map((w) => [w.day, w.ml])),
      settings: cfg ? { wake: hm(cfg.wake_time)!, sleep: hm(cfg.sleep_time)!, water: cfg.water_goal_ml } : DEFAULT_SETTINGS,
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
          ? await db.from('life_habit_logs').upsert({ habit_id: c.habitId, logged_on: c.day, status: c.status }, { onConflict: 'habit_id,logged_on' })
          : await db.from('life_habit_logs').delete().eq('habit_id', c.habitId).eq('logged_on', c.day))
      case 'water':
        return check(await db.from('life_water').upsert({ day: c.day, ml: c.ml }, { onConflict: 'owner_id,day' }))
      case 'settings':
        return check(await db.from('life_settings').upsert(
          { wake_time: c.settings.wake, sleep_time: c.settings.sleep, water_goal_ml: c.settings.water }, { onConflict: 'owner_id' }))
    }
  }
}
