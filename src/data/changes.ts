import { logKey, NO_DAY, type Change, type LifeState, type ListName } from './types'

type AnyItem = { id: string }
const listOf = (s: LifeState, l: ListName) => s[l] as AnyItem[]
const without = <T>(r: Record<string, T>, id: string) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith(id + '|')))
/** Ao excluir o hábito, metas e treinos ligados a ele continuam, sem o vínculo (igual ao banco). */
const unlink = <T extends { habitId: string | null }>(xs: T[], id: string) => xs.map((x) => (x.habitId === id ? { ...x, habitId: null } : x))

/** Aplica uma mudança ao estado. Função pura: vale para a tela e para refazer a fila. */
export function apply(s: LifeState, c: Change): LifeState {
  switch (c.t) {
    case 'task.add':
      return s.tasks.some((t) => t.id === c.task.id) ? s : { ...s, tasks: [...s.tasks, c.task] }
    case 'task.set':
      return { ...s, tasks: s.tasks.map((t) => (t.id === c.id ? { ...t, ...c.patch } : t)) }
    case 'task.del':
      return { ...s, tasks: s.tasks.filter((t) => t.id !== c.id) }
    case 'habit.add':
      return s.habits.some((h) => h.id === c.habit.id) ? s : { ...s, habits: [...s.habits, c.habit] }
    case 'habit.set':
      return { ...s, habits: s.habits.map((h) => (h.id === c.id ? { ...h, ...c.patch } : h)) }
    case 'habit.del':
      return {
        ...s,
        habits: s.habits.filter((h) => h.id !== c.id),
        logs: without(s.logs, c.id),
        times: without(s.times, c.id),
        reasons: without(s.reasons, c.id),
        goals: unlink(s.goals, c.id),
        workouts: unlink(s.workouts, c.id),
      }
    case 'log': {
      const logs = { ...s.logs }
      if (c.status) logs[logKey(c.habitId, c.day)] = c.status
      else delete logs[logKey(c.habitId, c.day)]
      const reasons = { ...s.reasons }
      if (c.status === 'pulado' && c.note) reasons[logKey(c.habitId, c.day)] = c.note
      else delete reasons[logKey(c.habitId, c.day)]
      return { ...s, logs, reasons }
    }
    case 'time': {
      const times = { ...s.times }
      if (c.time) times[logKey(c.habitId, c.day)] = c.time
      else delete times[logKey(c.habitId, c.day)]
      return { ...s, times }
    }
    case 'water':
      return { ...s, water: { ...s.water, [c.day]: c.ml } }
    case 'settings':
      return { ...s, settings: { ...s.settings, ...c.settings } }
    case 'wlog': {
      const workoutLogs = { ...s.workoutLogs }
      if (c.log) workoutLogs[logKey(c.workoutId, c.day)] = c.log
      else delete workoutLogs[logKey(c.workoutId, c.day)]
      return { ...s, workoutLogs }
    }
    case 'day':
      return { ...s, days: { ...s.days, [c.day]: { ...NO_DAY, ...s.days[c.day], ...c.patch } } }
    case 'add':
      return listOf(s, c.list).some((x) => x.id === c.item.id) ? s : { ...s, [c.list]: [...listOf(s, c.list), c.item] }
    case 'set':
      return { ...s, [c.list]: listOf(s, c.list).map((x) => (x.id === c.id ? { ...x, ...c.patch } : x)) }
    case 'del':
      return { ...s, [c.list]: listOf(s, c.list).filter((x) => x.id !== c.id), ...(c.list === 'workouts'
        ? { workoutLogs: without(s.workoutLogs, c.id), tasks: s.tasks.map((t) => (t.workoutId === c.id ? { ...t, workoutId: null } : t)) } : {}),
        ...(c.list === 'notes' ? { notes: s.notes.filter((n) => n.id !== c.id).map((n) => (n.parentId === c.id ? { ...n, parentId: null } : n)) } : {}) }
  }
}

/** Mudanças que desfazem `c`, a partir do estado anterior a ela. */
export function undo(before: LifeState, c: Change): Change[] {
  const pick = <T extends object>(o: T, patch: object) =>
    Object.fromEntries(Object.keys(patch).map((k) => [k, o[k as keyof T]])) as Partial<T>
  switch (c.t) {
    case 'task.add':
      return [{ t: 'task.del', id: c.task.id }]
    case 'task.set': {
      const t = before.tasks.find((x) => x.id === c.id)
      return t ? [{ t: 'task.set', id: c.id, patch: pick(t, c.patch) }] : []
    }
    case 'task.del': {
      const t = before.tasks.find((x) => x.id === c.id)
      return t ? [{ t: 'task.add', task: t }] : []
    }
    case 'habit.add':
      return [{ t: 'habit.del', id: c.habit.id }]
    case 'habit.set': {
      const h = before.habits.find((x) => x.id === c.id)
      return h ? [{ t: 'habit.set', id: c.id, patch: pick(h, c.patch) }] : []
    }
    case 'habit.del': {
      const h = before.habits.find((x) => x.id === c.id)
      if (!h) return []
      const logs = Object.entries(before.logs).filter(([k]) => k.startsWith(c.id + '|'))
      return [
        { t: 'habit.add', habit: h },
        ...logs.map(([k, status]): Change => ({ t: 'log', habitId: c.id, day: k.split('|')[1], status, note: before.reasons[k] ?? null })),
        ...Object.entries(before.times).filter(([k]) => k.startsWith(c.id + '|')).map(([k, time]): Change => ({ t: 'time', habitId: c.id, day: k.split('|')[1], time })),
        ...before.goals.filter((g) => g.habitId === c.id).map((g): Change => ({ t: 'set', list: 'goals', id: g.id, patch: { habitId: c.id } })),
        ...before.workouts.filter((w) => w.habitId === c.id).map((w): Change => ({ t: 'set', list: 'workouts', id: w.id, patch: { habitId: c.id } })),
      ]
    }
    case 'log':
      return [{ ...c, status: before.logs[logKey(c.habitId, c.day)] ?? null, note: before.reasons[logKey(c.habitId, c.day)] ?? null }]
    case 'time':
      return [{ ...c, time: before.times[logKey(c.habitId, c.day)] ?? null }]
    case 'water':
      return [{ ...c, ml: before.water[c.day] ?? 0 }]
    case 'settings':
      return [{ t: 'settings', settings: before.settings }]
    case 'wlog':
      return [{ ...c, log: before.workoutLogs[logKey(c.workoutId, c.day)] ?? null }]
    case 'day':
      return [{ t: 'day', day: c.day, patch: pick(before.days[c.day] ?? NO_DAY, c.patch) }]
    case 'add':
      return [{ t: 'del', list: c.list, id: c.item.id } as Change]
    case 'set': {
      const x = listOf(before, c.list).find((i) => i.id === c.id)
      return x ? [{ t: 'set', list: c.list, id: c.id, patch: pick(x, c.patch) } as Change] : []
    }
    case 'del': {
      const x = listOf(before, c.list).find((i) => i.id === c.id)
      if (!x) return []
      const logs = c.list === 'workouts' ? Object.entries(before.workoutLogs).filter(([k]) => k.startsWith(c.id + '|')) : []
      return [{ t: 'add', list: c.list, item: x } as Change, ...logs.map(([k, log]): Change => ({ t: 'wlog', workoutId: c.id, day: k.split('|')[1], log })),
        ...(c.list === 'workouts' ? before.tasks.filter((t) => t.workoutId === c.id).map((t): Change => ({ t: 'task.set', id: t.id, patch: { workoutId: c.id } })) : []),
        ...(c.list === 'notes' ? before.notes.filter((n) => n.parentId === c.id).map((n): Change => ({ t: 'set', list: 'notes', id: n.id, patch: { parentId: c.id } })) : [])]
    }
  }
}
