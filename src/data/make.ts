import type { Habit, Task } from './types'

export const newTask = (p: Partial<Task> & Pick<Task, 'title'>): Task => ({
  id: crypto.randomUUID(), notes: null, dueOn: null, dueTime: null, duration: null, area: 'pessoal',
  doneAt: null, focus: 0, postponed: 0, createdAt: new Date().toISOString(), ...p,
})
export const newHabit = (p: Partial<Habit> & Pick<Habit, 'name' | 'startsOn'>): Habit => ({
  id: crypto.randomUUID(), kind: 'habito', area: 'pessoal', goal: 7, days: [], time: null, duration: null, archived: false, position: 0, ...p,
})
