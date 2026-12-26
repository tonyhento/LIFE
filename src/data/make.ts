import type { Book, Goal, Habit, Note, Run, Task, Workout } from './types'

export const newTask = (p: Partial<Task> & Pick<Task, 'title'>): Task => ({
  id: crypto.randomUUID(), notes: null, dueOn: null, dueTime: null, duration: null, area: 'pessoal',
  doneAt: null, focus: 0, postponed: 0, health: null, amount: null, workoutId: null, createdAt: new Date().toISOString(), ...p,
})
export const newHabit = (p: Partial<Habit> & Pick<Habit, 'name' | 'startsOn'>): Habit => ({
  id: crypto.randomUUID(), kind: 'habito', area: 'pessoal', health: null, goal: 7, days: [], time: null, duration: null, archived: false, position: 0, ...p,
})
export const newGoal = (p: Partial<Goal> & Pick<Goal, 'title' | 'target' | 'startsOn' | 'dueOn'>): Goal => ({
  id: crypto.randomUUID(), area: 'pessoal', source: 'manual', habitId: null, unit: '', progress: 0, nextStep: null, steps: [], archived: false, position: 0, ...p,
})
export const newWorkout = (p: Partial<Workout> & Pick<Workout, 'name' | 'exercises'>): Workout => ({
  id: crypto.randomUUID(), days: [], habitId: null, archived: false, position: 0, ...p,
})
export const newBook = (p: Partial<Book> & Pick<Book, 'title'>): Book => ({
  id: crypto.randomUUID(), author: null, pages: null, page: 0, status: 'lendo', finishedOn: null, ...p,
})
export const newRun = (p: Partial<Run> & Pick<Run, 'day' | 'meters'>): Run => ({ id: crypto.randomUUID(), seconds: null, source: null, ...p })
export const newNote = (parentId: string | null = null): Note => ({ id: crypto.randomUUID(), title: '', body: '', parentId, updatedAt: new Date().toISOString() })
