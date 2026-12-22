import { logKey, type Change, type LifeState } from './types'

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
        logs: Object.fromEntries(Object.entries(s.logs).filter(([k]) => !k.startsWith(c.id + '|'))),
      }
    case 'log': {
      const logs = { ...s.logs }
      if (c.status) logs[logKey(c.habitId, c.day)] = c.status
      else delete logs[logKey(c.habitId, c.day)]
      return { ...s, logs }
    }
    case 'water':
      return { ...s, water: { ...s.water, [c.day]: c.ml } }
    case 'settings':
      return { ...s, settings: c.settings }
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
        ...logs.map(([k, status]): Change => ({ t: 'log', habitId: c.id, day: k.split('|')[1], status })),
      ]
    }
    case 'log':
      return [{ ...c, status: before.logs[logKey(c.habitId, c.day)] ?? null }]
    case 'water':
      return [{ ...c, ml: before.water[c.day] ?? 0 }]
    case 'settings':
      return [{ t: 'settings', settings: before.settings }]
  }
}
