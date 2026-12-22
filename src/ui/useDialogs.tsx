import { useState, type ReactNode } from 'react'
import type { DayItem } from '../data/day'
import type { Habit, Task } from '../data/types'
import { FocusDialog } from './FocusDialog'
import { HabitDialog } from './HabitDialog'
import { TaskDialog } from './TaskDialog'
import { TrainingDialog } from './TrainingDialog'

type Open = { k: 'foco'; item: DayItem } | { k: 'treino'; item: DayItem; day: string } | { k: 'tarefa'; task: Task | null; day: string } | { k: 'habito'; habit: Habit | null }

export function useDialogs(): { focus(i: DayItem): void; train(i: DayItem, day: string): void; edit(i: DayItem): void; task(t: Task | null, day: string): void; habit(h: Habit | null): void; node: ReactNode } {
  const [open, setOpen] = useState<Open | null>(null)
  const close = () => setOpen(null)
  return {
    focus: (item) => setOpen({ k: 'foco', item }),
    train: (item, day) => setOpen({ k: 'treino', item, day }),
    edit: (i) => setOpen(i.source.kind === 'task' ? { k: 'tarefa', task: i.source.task, day: i.source.task.dueOn ?? '' } : { k: 'habito', habit: i.source.habit }),
    task: (task, day) => setOpen({ k: 'tarefa', task, day }),
    habit: (habit) => setOpen({ k: 'habito', habit }),
    node: !open ? null
      : open.k === 'foco' ? <FocusDialog item={open.item} onClose={close} />
        : open.k === 'treino' ? <TrainingDialog item={open.item} day={open.day} onClose={close} />
        : open.k === 'tarefa' ? <TaskDialog task={open.task} day={open.day} onClose={close} />
          : <HabitDialog habit={open.habit} onClose={close} />,
  }
}
