import { currentTab, layoutTabs } from '../ui/tabs'
import { device } from '../lib/pwa'
import { describe, expect, it, vi } from 'vitest'
import { apply, undo } from './changes'
import { capture, guessGoal, guessHealth } from './capture'
import { completion, logRun, markExercises, waterTo } from './actions'
import { dayCircle, dayItems, habitItem, itemOpens, taskItem, moment, overdue, progress, running } from './day'
import { classify, columns, RemoteError, type Remote } from './remote'
import { LifeStore } from './store'
import { activeGoals, activeWorkouts, bookPlan, expected, pagesIn, goalsAverage, goalView, noteTree, trainingWeek, turnPages, splitExercise } from './areas'
import { newBook, newGoal, newRun, newWorkout } from './make'
import { DEFAULT_SETTINGS, EMPTY, findArea, logKey, type Change, type Habit, type LifeState, type Task, type Goal } from './types'
import { addDays, dayOfYear, weekStart } from '../lib/dates'
import { safeRedirect } from '../lib/redirect'
import { readSupabaseEnv } from '../lib/env'

const task = (p: Partial<Task> = {}): Task => ({ id: 't1', title: 'Dentista', notes: null, dueOn: '2027-01-05', dueTime: '15:00', duration: 60, area: 'pessoal', doneAt: null, focus: 0, postponed: 0, health: null, amount: null, workoutId: null, createdAt: '2027-01-01T00:00:00Z', ...p })
const habit = (p: Partial<Habit> = {}): Habit => ({ id: 'h1', kind: 'habito', name: 'Treinar', area: 'treino', health: null, goal: 4, days: [1, 2, 4], time: '18:30', duration: 60, startsOn: '2027-01-01', archived: false, position: 0, ...p })
const state = (p: Partial<LifeState> = {}): LifeState => ({ ...EMPTY, ...p })

describe('datas', () => {
  it('semana começa na segunda; virada de ano e bissexto', () => {
    expect(weekStart('2027-01-03')).toBe('2026-12-28')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(dayOfYear('2027-03-17')).toEqual({ day: 76, total: 365 })
    expect(dayOfYear('2028-12-31')).toEqual({ day: 366, total: 366 })
  })
})

describe('anotação rápida', () => {
  const T = '2026-12-21' // segunda
  const c = (s: string) => capture(s, T)
  it.each([
    ['dentista 15h', { title: 'Dentista', day: T, time: '15:00', duration: null }],
    ['dentista amanhã às 15h30', { title: 'Dentista', day: '2026-12-22', time: '15:30' }],
    ['Serviço 8h às 12h', { title: 'Serviço', time: '08:00', duration: 240, area: 'trabalho' }],
    ['plantão das 22h às 6h', { title: 'Plantão', time: '22:00', duration: 480 }],
    ['estudar React 45 min', { title: 'Estudar React', duration: 45, time: null, area: 'estudo' }],
    ['treino sexta 18:30', { title: 'Treino', day: '2026-12-25', time: '18:30', area: 'treino' }],
    ['reunião segunda às 9h', { title: 'Reunião', day: '2026-12-28', time: '09:00' }],
    ['ligar para o banco 05/01', { title: 'Ligar para o banco', day: '2027-01-05' }],
    ['fazer a segunda parte do curso', { title: 'Fazer a segunda parte do curso', day: T }],
    ['depois de amanhã prova', { title: 'Prova', day: '2026-12-23' }],
    ['comprar pão', { title: 'Comprar pão', day: T, time: null, area: 'pessoal' }],
    ['pagar 31/02', { title: 'pagar 31/02', day: T }],
  ])('%s', (text, expected) => expect(c(text)).toMatchObject({ kind: 'task', ...expected }))
  it('água', () => {
    expect(c('água')).toEqual({ kind: 'water', ml: 250 })
    expect(c('agua 500 ml')).toEqual({ kind: 'water', ml: 500 })
    expect(c('  ')).toBeNull()
  })
})

describe('dia', () => {
  const s = state({
    tasks: [task(), task({ id: 't2', title: 'Sem hora', dueTime: null }), task({ id: 't3', dueOn: '2027-01-06' })],
    habits: [habit(), habit({ id: 'h2', name: 'Trabalho', kind: 'rotina', days: [2], time: '08:00' }), habit({ id: 'h3', days: [], time: null }), habit({ id: 'h4', startsOn: '2027-02-01' }), habit({ id: 'h5', archived: true })],
    logs: { [logKey('h2', '2027-01-05')]: 'pulado' },
  })
  it('junta tarefas e hábitos do dia, por horário, sem hora no fim', () => {
    expect(dayItems(s, '2027-01-05').map((i) => i.key)).toEqual(['h2', 't1', 'h1', 't2', 'h3'])
  })
  it('pulado não conta', () => expect(progress(dayItems(s, '2027-01-05'))).toEqual({ done: 0, total: 4, ratio: 0 }))
  it('hábito arquivado continua no dia em que foi feito', () => {
    const x = { ...s, logs: { [logKey('h5', '2027-01-05')]: 'feito' as const } }
    expect(dayItems(x, '2027-01-05').some((i) => i.key === 'h5')).toBe(true)
  })
  it('agora e atrasado', () => {
    const [i] = dayItems(state({ tasks: [task()] }), '2027-01-05')
    expect([moment(i, 899), moment(i, 930), moment(i, 960)]).toEqual([null, 'agora', 'atrasado'])
  })
})

describe('mudanças', () => {
  const goal = newGoal({ id: 'g1', title: 'Treinar 160 vezes', source: 'habito', habitId: 'h1', target: 160, startsOn: '2027-01-01', dueOn: '2027-12-31' })
  const workout = newWorkout({ id: 'w1', name: 'Costas', exercises: ['Remada', 'Puxada'], habitId: 'h1' })
  const book = newBook({ id: 'b1', title: 'Dom Casmurro', pages: 200, page: 195 })
  const note = { id: 'n1', title: 'Ideias', body: 'texto', parentId: null, updatedAt: '2027-01-01T00:00:00Z' }
  const s = state({ tasks: [task()], habits: [habit()], logs: { 'h1|2027-01-05': 'feito' }, water: { '2027-01-05': 250 }, goals: [goal], workouts: [workout], books: [book], notes: [note],
    workoutLogs: { 'w1|2027-01-05': { done: ['Remada'], completed: false } }, days: { '2027-01-05': { sleep: 450, bedtime: null, meals: ['Almoço'] } } })
  const all: Change[] = [
    { t: 'task.add', task: task({ id: 'x' }) }, { t: 'task.set', id: 't1', patch: { title: 'Z', doneAt: 'agora' } }, { t: 'task.del', id: 't1' },
    { t: 'habit.set', id: 'h1', patch: { goal: 2 } }, { t: 'habit.del', id: 'h1' }, { t: 'log', habitId: 'h1', day: '2027-01-05', status: null },
    { t: 'log', habitId: 'h1', day: '2027-01-06', status: 'feito' }, { t: 'water', day: '2027-01-05', ml: 900 },
    { t: 'settings', settings: { ...DEFAULT_SETTINGS, wake: '07:00', sleep: '22:00', water: 3000, meals: ['Almoço'] } },
  ]
  all.push(
    { t: 'set', list: 'goals', id: 'g1', patch: { progress: 3, title: 'X' } }, { t: 'del', list: 'goals', id: 'g1' }, { t: 'del', list: 'workouts', id: 'w1' },
    { t: 'add', list: 'books', item: newBook({ title: 'Outro' }) }, { t: 'set', list: 'notes', id: 'n1', patch: { body: 'novo' } },
    { t: 'wlog', workoutId: 'w1', day: '2027-01-05', log: null }, { t: 'wlog', workoutId: 'w1', day: '2027-01-06', log: { done: [], completed: true } },
    { t: 'day', day: '2027-01-05', patch: { sleep: null } },
  )
  it.each(all.map((c) => [c.t, c] as const))('desfazer %s volta ao que era', (_, c) => {
    expect(undo(s, c).reduce(apply, apply(s, c))).toEqual(s)
  })
  it('incluir duas vezes não duplica', () => expect(apply(s, { t: 'task.add', task: task() }).tasks).toHaveLength(1))
})

/** Banco falso que segue as mesmas regras de repetição do real. */
class FakeRemote implements Remote {
  db = EMPTY
  mode: 'ok' | 'rede' | 'perde-resposta' | 'esquema' = 'ok'
  refuse: ((c: Change) => boolean) | null = null
  pushes = 0
  async pull() {
    if (this.mode === 'rede') throw new RemoteError('rede', 'sem rede')
    if (this.mode === 'esquema') throw new RemoteError('esquema', 'falta tabela')
    return this.db
  }
  async push(c: Change) {
    this.pushes++
    if (this.mode === 'rede') throw new RemoteError('rede', 'sem rede')
    if (this.refuse?.(c)) throw new RemoteError('recusada', 'não pode')
    this.db = apply(this.db, c)
    if (this.mode === 'perde-resposta') { this.mode = 'rede'; throw new RemoteError('rede', 'caiu') }
  }
}

describe('uso sem internet', () => {
  it('a tela muda na hora; a fila sobrevive a fechar o app e chega depois', async () => {
    const remote = new FakeRemote(); remote.mode = 'rede'
    const a = new LifeStore('u', remote)
    a.change({ t: 'task.add', task: task() }); a.change({ t: 'task.set', id: 't1', patch: { doneAt: 'x' } })
    await a.sync()
    expect(a.getView()).toMatchObject({ status: 'offline', pending: 2 })
    expect(a.getView().state.tasks[0].doneAt).toBe('x')
    a.close()
    const b = new LifeStore('u', remote)
    expect(b.getView().state.tasks[0].doneAt).toBe('x')
    remote.mode = 'ok'
    await b.sync()
    expect(b.getView()).toMatchObject({ status: 'ok', pending: 0 })
    expect(remote.db.tasks[0].doneAt).toBe('x')
  })
  it('resposta perdida não duplica nem perde', async () => {
    const remote = new FakeRemote(); remote.mode = 'perde-resposta'
    const s = new LifeStore('u', remote)
    s.change({ t: 'task.add', task: task() }); await s.sync()
    expect(s.getView().pending).toBe(1)
    remote.mode = 'ok'; await s.sync()
    expect(remote.db.tasks).toHaveLength(1)
    expect(s.getView().pending).toBe(0)
  })
  it('mudança recusada avisa, sai da fila e não trava as outras', async () => {
    const remote = new FakeRemote(); remote.refuse = (c) => c.t === 'water'
    const s = new LifeStore('u', remote); const said = vi.fn(); s.whenRejected(said)
    s.change({ t: 'water', day: '2027-01-05', ml: 99999 }); s.change({ t: 'task.add', task: task() })
    await s.sync(); await s.sync()
    expect(said).toHaveBeenCalledOnce()
    expect(s.getView()).toMatchObject({ pending: 0, status: 'ok' })
    expect(s.getView().state.water).toEqual({})
    expect(s.getView().state.tasks).toHaveLength(1)
  })
  it('sem a migração, nada da fila se perde', async () => {
    const remote = new FakeRemote(); remote.mode = 'esquema'
    const push = remote.push.bind(remote)
    remote.push = async (c) => { if (remote.mode === 'esquema') throw new RemoteError('esquema', 'x'); return push(c) }
    const s = new LifeStore('u', remote)
    s.change({ t: 'task.add', task: task() }); await s.sync()
    expect(s.getView()).toMatchObject({ status: 'esquema', pending: 1 })
  })
  it('duas abas não apagam a fila uma da outra', async () => {
    const remote = new FakeRemote(); remote.mode = 'rede'
    const a = new LifeStore('u', remote); const b = new LifeStore('u', remote)
    a.change({ t: 'task.add', task: task({ id: 'a' }) }); b.change({ t: 'task.add', task: task({ id: 'b' }) })
    await Promise.all([a.sync(), b.sync()])
    remote.mode = 'ok'; await a.sync()
    expect(remote.db.tasks.map((t) => t.id).sort()).toEqual(['a', 'b'])
  })
  it('contas separadas e nada fica depois de sair', () => {
    const a = new LifeStore('u1', new FakeRemote()); a.change({ t: 'water', day: '2027-01-05', ml: 250 })
    expect(new LifeStore('u2', new FakeRemote()).getView().state.water).toEqual({})
    a.wipe()
    expect(Object.keys(localStorage).filter((k) => k.startsWith('life:u1'))).toEqual([])
  })
  it('desfazer funciona pela mesma fila', async () => {
    const remote = new FakeRemote(); const s = new LifeStore('u', remote)
    s.change({ t: 'task.add', task: task() }); const back = s.change({ t: 'task.del', id: 't1' }); back()
    await s.sync(); await s.sync()
    expect(remote.db.tasks).toHaveLength(1)
  })
})

describe('fronteiras', () => {
  it('classifica erros do banco', () => {
    const k = (code: string, status: number, message = 'x') => classify({ error: { code, message }, status })?.kind
    expect(k('', 0)).toBe('rede'); expect(k('PGRST301', 401)).toBe('rede'); expect(k('PGRST205', 404)).toBe('esquema')
    expect(k('42501', 403, 'permission denied for table life_water')).toBe('esquema'); expect(k('42501', 403, 'new row violates row-level security')).toBe('recusada')
    expect(k('23514', 400)).toBe('recusada'); expect(classify({ error: null, status: 200 })).toBeNull()
  })
  it('só envia colunas conhecidas', () => expect(columns({ a: 'x' }, { a: null, b: 2 })).toEqual({ x: null }))
  it('redireciona só para dentro', () => {
    expect(safeRedirect('/habitos')).toBe('/habitos')
    for (const bad of ['//mal.com', 'https://mal.com', '/\\mal.com', '/entrar', null]) expect(safeRedirect(bad)).toBe('/')
  })
  it('recusa chave administrativa', () => {
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }).status).toBe('invalid')
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' }).status).toBe('ok')
  })
})

describe('metas, saúde e leituras', () => {
  const goal = newGoal({ id: 'g', title: 'Estudar', target: 200, progress: 50, unit: 'horas', startsOn: '2027-01-01', dueOn: '2027-12-31' })
  it('compara o andamento com o ritmo do prazo', () => {
    expect(expected(goal, '2026-12-22')).toBe(0); expect(expected(goal, '2028-01-05')).toBe(1)
    const v = (p: object, day = '2027-07-02', saved: number | null = null, s = EMPTY) => goalView(s, { ...goal, ...p }, day, saved)
    expect(v({})).toMatchObject({ value: 50, ratio: 0.25, text: '50 de 200 horas', pace: '50 horas atrás do ritmo' })
    expect(v({ progress: 100 }).pace).toBe('No ritmo'); expect(v({ progress: 150 }).pace).toBe('À frente do ritmo'); expect(v({ progress: 200 }).pace).toBe('Concluída')
    expect(v({}, '2026-12-22').pace).toBe('Ainda não começou')
    expect(v({ source: 'guardado', target: 5000 }, '2027-07-02', 115061).text.replace(/\s/g, ' ')).toBe('R$ 1.150,61 de R$ 5.000,00')
    // sem resposta do Financeiro não finge que é zero
    expect(v({ source: 'guardado' })).toMatchObject({ value: null, pace: '' })
    const s = { ...EMPTY, logs: { 'h|2027-02-01': 'feito' as const, 'h|2027-02-02': 'pulado' as const, 'h|2026-12-31': 'feito' as const, 'x|2027-02-01': 'feito' as const }, books: [newBook({ title: 'a', status: 'lido', finishedOn: '2027-03-01' }), newBook({ title: 'b', status: 'lido', finishedOn: '2026-03-01' })] }
    expect(v({ source: 'habito', habitId: 'h' }, '2027-07-02', null, s).value).toBe(1); expect(v({ source: 'livros' }, '2027-07-02', null, s).value).toBe(1)
  })
  it('média limita cada meta a 100% e ignora as sem número', () => {
    const views = [{ ...goal, progress: 400 }, { ...goal, progress: 0 }, { ...goal, source: 'guardado' as const }].map((g) => goalView(EMPTY, g, '2027-07-02', null))
    expect(goalsAverage(views)).toMatchObject({ ratio: 0.5, count: 2 })
    expect(activeGoals({ ...EMPTY, goals: [{ ...goal, archived: true }] })).toEqual([])
  })
  it('treinos da semana e páginas', () => {
    const w = newWorkout({ id: 'w', name: 'A', exercises: ['x'], days: [1, 4] })
    expect(trainingWeek({ ...EMPTY, workouts: [w], workoutLogs: { 'w|2027-01-04': { done: ['x'], completed: true }, 'w|2027-01-05': { done: [], completed: false }, 'w|2026-12-30': { done: ['x'], completed: true } } }, '2027-01-05')).toEqual({ done: 1, planned: 2 })
    const b = newBook({ title: 'a', pages: 100, page: 95 })
    expect(turnPages(b, 3, '2027-01-05')).toEqual({ page: 98 }); expect(turnPages(b, 10, '2027-01-05')).toEqual({ page: 100, status: 'lido', finishedOn: '2027-01-05' })
  })
  it('nota escrita sem internet guarda só a última versão na fila', async () => {
    const remote = new FakeRemote(); remote.mode = 'rede'; const s = new LifeStore('n', remote)
    s.change({ t: 'add', list: 'notes', item: { id: 'n1', title: '', body: '', parentId: null, updatedAt: '' } })
    for (const body of ['a', 'ab', 'abc']) s.change({ t: 'set', list: 'notes', id: 'n1', patch: { title: '', body, updatedAt: body } })
    await s.sync(); expect(s.getView().pending).toBe(2)
    remote.mode = 'ok'; await s.sync(); expect(remote.db.notes[0].body).toBe('abc')
  })
  it('cópia de uma versão antiga do app abre com os padrões novos', () => {
    localStorage.setItem('life:velho:copia', JSON.stringify({ tasks: [], habits: [], logs: {}, water: {}, settings: { wake: '05:00', sleep: '22:00', water: 1500 } }))
    expect(new LifeStore('velho', new FakeRemote()).getView().state).toMatchObject({ goals: [], notes: [], settings: { wake: '05:00', sleepGoal: 480, books: 12 } })
  })
  it('depois de sair, uma nota aberta não volta para o aparelho', () => {
    const s = new LifeStore('saiu', new FakeRemote()); s.wipe(); s.change({ t: 'add', list: 'notes', item: { id: 'n', title: 'x', body: '', parentId: null, updatedAt: '' } })
    expect(Object.keys(localStorage).filter((k) => k.startsWith('life:saiu'))).toEqual([])
  })
})

describe('anotar nas áreas novas', () => {
  const c = (t: string) => capture(t, '2027-01-05')
  it.each([
    ['mercado 45,90', 'despesa', '45,90', 'Mercado', 'Mercado'], 
    ['recebi 200', 'receita', '200', '', 'Outros'], ['guardar 50', 'guardar', '50', 'Guardar', 'Outros'], ['fone no cartão R$ 300', 'compra', '300', 'Fone', 'Outros'],
    ['pagar fatura 150,37', 'fatura', '150,37', 'Pagar fatura', 'Outros'], ['uber 23 reais', 'despesa', '23', 'Uber', 'Transporte'],
  ])('%s', (t, launch, value, text, category) => {
    expect(c(t)).toEqual({ kind: 'money', launch, value, text, category })
  })
  it('número solto não vira dinheiro', () => {
    for (const t of ['estudar capítulo 3', 'mercado sábado', 'dentista 15h', 'pagar luz 10/12', 'paguei luz 10/12', 'treino 45 min', 'reunião 15:30']) expect(c(t)?.kind).toBe('task')
  })
  it('sono e páginas', () => { expect(c('dormi 7h30')).toEqual({ kind: 'sleep', minutes: 450 }); expect(c('dormi 8')).toEqual({ kind: 'sleep', minutes: 480 }); expect(c('li 12')).toEqual({ kind: 'pages', n: 12 }) })
})

describe('saúde ligada às tarefas e às metas', () => {
  const D = '2027-01-05'
  const run = (s: LifeState, cs: Change[]) => cs.reduce(apply, s)
  const goal = (p: object) => newGoal({ title: 'g', target: 5, area: 'treino', startsOn: '2027-01-01', dueOn: '2027-12-31', ...p })
  const view = (s: LifeState, p: object) => goalView(s, goal(p), D, null)
  it('anotação: corrida feita, planejada e com outro nome', () => {
    for (const t of ['corrida 2km - 20min', 'corrida 2km 20 min', 'corri 2 km em 20 minutos', 'corrida 2,0km, 20']) expect(capture(t, D)).toEqual({ kind: 'run', meters: 2000, seconds: 1200 })
    expect(capture('corri 5,25km em 31:30', D)).toEqual({ kind: 'run', meters: 5250, seconds: 1890 }); expect(capture('corri 3km', D)).toEqual({ kind: 'run', meters: 3000, seconds: null })
    expect(capture('corrida 5km amanhã 18h', D)).toMatchObject({ kind: 'task', title: 'Corrida 5km', day: '2027-01-06', time: '18:00', area: 'treino', health: 'corrida', amount: 5000 })
    expect(capture('beber água 500ml 15h', D)).toMatchObject({ kind: 'task', area: 'treino', health: 'agua', amount: 500 }); expect(capture('dentista 15h', D)).toMatchObject({ health: null, amount: null })
    expect(guessHealth('beber 2 litros de água')).toEqual({ health: 'agua', amount: 2000 }); expect(guessHealth('pagar conta de água').health).toBeNull(); expect(guessHealth('recorrer da multa').health).toBeNull()
  })
  it('o nome da meta já diz o que conta', () => {
    expect(guessGoal('correr 5km')).toEqual({ area: 'treino', source: 'corrida', target: '5' }); expect(guessGoal('Correr 300 km no ano')).toMatchObject({ source: 'km', target: '300' })
    expect(guessGoal('Treinar 160 vezes')).toMatchObject({ source: 'treinos', target: '160' }); expect(guessGoal('Conseguir vaga')).toBeNull()
  })
  it('correr 5 km: vale a maior corrida; km soma todas; fora do prazo não conta', () => {
    const s = state({ runs: [newRun({ day: '2027-01-02', meters: 2000 }), newRun({ day: D, meters: 1500 }), newRun({ day: '2026-12-30', meters: 9000 })] })
    expect(view(s, { source: 'corrida' })).toMatchObject({ value: 2, ratio: 0.4, text: '2 de 5 km', pace: 'Faltam 3 km' }); expect(view(s, { source: 'km' }).value).toBe(3.5)
    expect(view(state(), { source: 'corrida' }).value).toBe(0)
  })
  it('treinos, água e sono contam dias', () => {
    const s = state({ workoutLogs: { [`w|${D}`]: { done: [], completed: true } }, tasks: [task({ health: 'treino', doneAt: 'x' }), task({ id: 't2', health: 'treino', doneAt: 'x', dueOn: '2027-01-04' })], water: { [D]: 2000, '2027-01-04': 1999 }, days: { [D]: { sleep: 480, meals: [] }, '2027-01-04': { sleep: 400, meals: [] } } })
    expect(view(s, { source: 'treinos' }).value).toBe(2); expect(view(s, { source: 'agua' }).value).toBe(1); expect(view(s, { source: 'sono' }).value).toBe(1)
  })
  it('corrida conclui a tarefa e o hábito do dia; reabrir a tarefa tira a corrida', () => {
    const t = task({ health: 'corrida', amount: 5000 }); const h = habit({ health: 'corrida', days: [] })
    const s = run(state({ tasks: [t], habits: [h] }), logRun(state({ tasks: [t], habits: [h] }), { day: D, meters: 2000, seconds: 1200 }))
    expect(s.runs).toMatchObject([{ meters: 2000, source: 't1' }]); expect(s.tasks[0].doneAt).toBeTruthy(); expect(s.logs[logKey('h1', D)]).toBe('feito')
    const back = run(s, completion(s, taskItem(s.tasks[0]), D, false)); expect(back.runs).toEqual([]); expect(back.tasks[0].doneAt).toBeNull()
    const only = run(state({ habits: [h] }), logRun(state({ habits: [h] }), { day: D, meters: 1000, seconds: null }, habitItem(state(), h, D)))
    expect(run(only, completion(only, habitItem(only, h, D), D, false))).toMatchObject({ runs: [], logs: {} })
  })
  it('água soma e devolve; atrasada vem para o dia em que foi feita', () => {
    const t = task({ health: 'agua', amount: 500, dueOn: '2027-01-02' }); const s0 = state({ tasks: [t], water: { [D]: 250 } })
    const s = run(s0, completion(s0, taskItem(t), D, true)); expect(s.water[D]).toBe(750); expect(s.tasks[0].dueOn).toBe(D)
    expect(run(s, completion(s, taskItem(s.tasks[0]), D, false)).water[D]).toBe(250)
  })
  it('tarefa de treino conclui o treino montado e o hábito dele; excluir o treino só solta a tarefa', () => {
    const w = newWorkout({ id: 'w', name: 'Costas', exercises: ['Remada', 'Puxada'], habitId: 'h1' }); const t = task({ health: 'treino', workoutId: 'w' })
    const s0 = state({ workouts: [w], habits: [habit()], tasks: [t] }); const s = run(s0, completion(s0, taskItem(t), D, true))
    expect(s.workoutLogs[`w|${D}`]).toEqual({ done: ['Remada', 'Puxada'], completed: true }); expect(s.logs[logKey('h1', D)]).toBe('feito')
    expect(run(s, completion(s, taskItem(s.tasks[0]), D, false))).toMatchObject({ workoutLogs: {}, logs: {} })
    const del: Change = { t: 'del', list: 'workouts', id: 'w' }; const gone = apply(s0, del); expect(gone.tasks[0].workoutId).toBeNull(); expect(run(gone, undo(s0, del)).tasks[0].workoutId).toBe('w')
  })
  it('o toque no nome: treino sem tipo é reconhecido pelo nome, e os exercícios ligam a tarefa ao treino', () => {
    const t = task({ title: 'Academia', area: 'treino' }); const opens = (p: object, day = D) => itemOpens(taskItem(task({ area: 'treino', ...p })), day, D)
    expect(opens({ title: 'Academia', health: null })).toBe('treino'); expect(opens({ title: 'Dentista', health: null })).toBe('editar'); expect(opens({ title: 'Correr', health: 'corrida' })).toBe('editar')
    expect(opens({ title: 'React', area: 'estudo' })).toBe('foco'); expect(opens({ title: 'Reunião', area: 'trabalho' })).toBe('editar'); expect(opens({ title: 'Academia' }, '2027-01-06')).toBe('editar')
    const w = newWorkout({ id: 'w', name: 'Costas', exercises: ['Remada'], habitId: null }); const s0 = state({ workouts: [w], tasks: [t] })
    const s = run(s0, markExercises(s0, w, D, ['Remada'])); expect(s.tasks[0]).toMatchObject({ health: 'treino', workoutId: 'w' }); expect(s.tasks[0].doneAt).toBeTruthy()
    expect(run(s, markExercises(s, w, D, [])).tasks[0].doneAt).toBeNull()
  })
  it('série no fim do exercício vai para o lado; o resto fica no nome', () => {
    for (const [t, name, series] of [['Agachamento 4x6-8', 'Agachamento', '4x6-8'], ['Mesa Flexora 3x12', 'Mesa Flexora', '3x12'], ['Prancha 30s', 'Prancha', '30s'], ['Prancha 30seg', 'Prancha', '30seg'], ['Caminhada na esteira 20min', 'Caminhada na esteira', '20min'],
      ['Prancha - 3 x 30 seg', 'Prancha', '3 x 30 seg'], ['Supino 4X12/10/8/6', 'Supino', '4X12/10/8/6'], ['Barra 3x falha', 'Barra', '3x falha'], ['Leg 45', 'Leg 45', ''], ['Leg press 45 3x12', 'Leg press 45', '3x12'], ['3x12', '3x12', ''], ['Rosca direta', 'Rosca direta', '']]) expect(splitExercise(t)).toEqual({ name, series })
  })
  it('treino: um registro só, em qualquer combinação', () => {
    const gym = habit({ id: 'g', name: 'Treinar', health: 'treino', days: [] }); const a = newWorkout({ id: 'a', name: 'Perna', exercises: ['x', 'y'], days: [2] }); const b = newWorkout({ id: 'b', name: 'Costas', exercises: ['z'], days: [1] })
    const s0 = state({ habits: [gym], workouts: [b, a], tasks: [task({ title: 'Academia', area: 'treino', health: 'treino' })] }) // D é terça
    const on = run(s0, completion(s0, habitItem(s0, gym, D), D, true))
    expect(on.workoutLogs).toEqual({ [`a|${D}`]: { done: ['x', 'y'], completed: true } }); expect(on.tasks[0]).toMatchObject({ workoutId: 'a' }); expect(on.tasks[0].doneAt).toBeTruthy()
    expect(goalView(on, goal({ source: 'treinos' }), D, null).value).toBe(1); expect(trainingWeek(on, D).done).toBe(1)
    const off = run(on, completion(on, habitItem(on, gym, D), D, false)); expect(off).toMatchObject({ workoutLogs: {}, logs: {} }); expect(off.tasks[0].doneAt).toBeNull()
    // dois treinos no dia: desfazer um não desmarca o hábito
    const two = run(on, markExercises(on, b, D, ['z'])); const one = run(two, markExercises(two, b, D, [])); expect(one.logs[logKey('g', D)]).toBe('feito'); expect(one.tasks[0].doneAt).toBeTruthy()
    expect(run(one, markExercises(one, a, D, ['x'])).logs).toEqual({})
    // dia sem treino montado: vale o hábito
    expect(run(s0, completion(s0, habitItem(s0, gym, '2027-01-07'), '2027-01-07', true))).toMatchObject({ workoutLogs: {}, logs: { 'g|2027-01-07': 'feito' } })
  })
  it('corrida ligada a um treino montado marca o treino e o hábito de treinar', () => {
    const gym = habit({ id: 'g', health: 'treino', days: [] }); const c = habit({ id: 'c', name: 'Corrida', health: 'corrida', days: [2] }); const w = newWorkout({ id: 'w', name: 'Corrida', exercises: ['5 km'], days: [2], habitId: 'c' })
    const s0 = state({ habits: [gym, c], workouts: [w] }); const s = run(s0, logRun(s0, { day: D, meters: 5000, seconds: null }))
    expect(s.workoutLogs[`w|${D}`]?.completed).toBe(true); expect(s.logs).toEqual({ [logKey('c', D)]: 'feito', [logKey('g', D)]: 'feito' })
    const off = run(s, completion(s, habitItem(s, c, D), D, false)); expect(off).toMatchObject({ workoutLogs: {}, logs: {}, runs: [] })
  })
  it('hábito de água: marca na meta, desmarca abaixo dela, e marcar completa os copos', () => {
    const h = habit({ id: 'a', health: 'agua', days: [] }); const s0 = state({ habits: [h], water: { [D]: 1750 } }); const key = logKey('a', D)
    const full = run(s0, waterTo(s0, D, 2000)); expect(full.logs[key]).toBe('feito'); expect(run(full, waterTo(full, D, 1750)).logs).toEqual({})
    expect(waterTo(full, D, 2250)).toEqual([{ t: 'water', day: D, ml: 2250 }]) // já marcado: só a água muda
    const on = run(s0, completion(s0, habitItem(s0, h, D), D, true)); expect(on).toMatchObject({ water: { [D]: 2000 }, logs: { [key]: 'feito' } })
    expect(run(on, completion(on, habitItem(on, h, D), D, false))).toMatchObject({ water: { [D]: 1750 }, logs: {} })
    const t = task({ health: 'agua', amount: 250 }); const s1 = { ...s0, tasks: [t] }; expect(run(s1, completion(s1, taskItem(t), D, true)).logs[key]).toBe('feito')
    expect(waterTo(s0, D, 1750, 1500)).toEqual([{ t: 'log', habitId: 'a', day: D, status: 'feito' }]) // meta menor em Perfil
  })
  it('ler N páginas: marcar avança o livro aberto e desmarcar volta', () => {
    const h = habit({ id: 'l', name: 'Ler 20 paginas', area: 'leitura' }); const b = newBook({ id: 'b', title: 'A Nuvem', pages: 490, page: 199, status: 'lendo' })
    const s0 = state({ habits: [h], books: [b] }); const mark = (s: LifeState, d: boolean) => run(s, completion(s, habitItem(s, h, D), D, d))
    const on = mark(s0, true); expect(on.books[0]).toMatchObject({ page: 219, status: 'lendo' }); expect(on.logs[logKey('l', D)]).toBe('feito')
    expect(mark(on, true).books[0].page).toBe(219) // já marcado não soma de novo
    expect(mark(on, false)).toMatchObject({ logs: {}, books: [{ page: 199 }] })
    const end = mark({ ...s0, books: [{ ...b, page: 470 }] }, true); expect(end.books[0]).toMatchObject({ page: 490, status: 'lido', finishedOn: D })
    expect(mark(end, false).books[0]).toMatchObject({ page: 470, status: 'lendo', finishedOn: null })
    expect([pagesIn('Ler', 'leitura'), pagesIn('Escrever 2 páginas', 'estudo'), pagesIn('Ler 15 págs', 'leitura')]).toEqual([0, 0, 15])
    // dois abertos: vale o escolhido, com as páginas que a pessoa disser
    const two = { ...s0, books: [b, newBook({ id: 'c', title: 'Outro', pages: 100, page: 10, status: 'lendo' })] }
    const other = run(two, completion(two, habitItem(two, h, D), D, true, { bookId: 'c', pages: 25 })); expect(other.books.map((x) => x.page)).toEqual([199, 35])
    expect(run(other, completion(other, habitItem(other, h, D), D, false, { bookId: 'c', pages: 25 })).books.map((x) => x.page)).toEqual([199, 10])
    expect(mark({ ...s0, books: [] }, true).logs[logKey('l', D)]).toBe('feito')
  })
  it('treinos na ordem da semana, de segunda a domingo', () => {
    const w = (name: string, days: number[], position: number) => newWorkout({ id: name, name, exercises: ['x'], days, position })
    const s = state({ workouts: [w('Livre', [], 0), w('Domingo', [0], 1), w('Costas', [1, 5], 2), w('Perna', [2], 2), w('Corrida', [6], 3), w('Peito', [4], 3)] })
    expect(activeWorkouts(s).map((x) => x.name)).toEqual(['Costas', 'Perna', 'Peito', 'Corrida', 'Domingo', 'Livre'])
  })
  it('"Passei" com passo em aberto não vale', () => {
    const g = newGoal({ title: 'Inglês', unit: '%', target: 100, startsOn: '2027-01-01', dueOn: '2027-12-31', progress: 100, nextStep: 'Curso' })
    expect(goalView(state(), g, D, null).ratio).toBe(0)
    expect(goalView(state(), { ...g, steps: [{ id: 'x', text: 'Curso', done: D }] }, D, null).ratio).toBe(1)
  })
  it('área nova não repete as que já existem', () => { expect(findArea(' saúde ', [])).toBe('treino'); expect(findArea('igreja', ['Igreja'])).toBe('Igreja'); expect(findArea('Família', ['Igreja'])).toBeUndefined() })
})
it('notas em círculo ou com ligação quebrada voltam ao primeiro nível', () => {
  const n = (id: string, parentId: string | null) => ({ id, parentId, title: id, body: '', updatedAt: '' })
  const t = noteTree(state({ notes: [n('a', 'b'), n('b', 'a'), n('c', 'a'), n('d', 'sumiu'), n('e', 'c')] }))
  expect(t.children(null).map((x) => x.id)).toEqual(['a', 'b', 'd']); expect(t.inside('a').map((x) => x.id)).toEqual(['c', 'e']); expect(t.path(n('e', 'c')).map((x) => x.id)).toEqual(['a', 'c'])
})
it('círculo do dia: para à meia-noite, continua no dia seguinte e o sono vem depois da última atividade', () => {
  const D1 = '2026-12-26'; const D2 = '2026-12-27'
  const lol = task({ id: 'lol', title: 'Lolzada', dueOn: D1, dueTime: '21:00', duration: 300 })
  const s = (more: Partial<LifeState> = {}, cfg = {}) => state({ settings: { ...DEFAULT_SETTINGS, wake: '05:30', sleep: '23:30', ...cfg }, ...more })
  const see = (x: LifeState, day: string) => { const c = dayCircle(x, day); return { items: c.items.map((i) => [i.item.title, i.start, i.start + i.length, i.carried]), sleep: c.sleep.map((i) => [i.start / 60, (i.start + i.length) / 60]) } }
  // noite comum: a madrugada de ontem para hoje e o começo da próxima
  expect(see(s(), D1)).toEqual({ items: [], sleep: [[0, 5.5], [23.5, 24]] })
  // hoje a fatia para às 24h, sem sono por cima; amanhã continua até 2h, e aí começa o sono
  expect(see(s({ tasks: [lol] }), D1)).toEqual({ items: [['Lolzada', 1260, 1440, false]], sleep: [[0, 5.5]] })
  expect(see(s({ tasks: [lol] }), D2)).toEqual({ items: [['Lolzada', 0, 120, true]], sleep: [[2, 5.5], [23.5, 24]] })
  // anotou em Saúde: vale o horário real, inclusive quando dormiu antes da meia-noite
  expect(see(s({ tasks: [lol], days: { [D2]: { sleep: 360, bedtime: '02:00', meals: [] } } }), D2).sleep).toEqual([[2, 8], [23.5, 24]])
  expect(see(s({ days: { [D2]: { sleep: 450, bedtime: '23:00', meals: [] } } }), D2).sleep).toEqual([[0, 6.5], [23.5, 24]])
  expect(see(s({ days: { [D2]: { sleep: 450, bedtime: null, meals: [] } } }), D2).sleep).toEqual([[0, 5.5], [23.5, 24]])
  // atividade colada em outra, acordar cedo e quem dorme sempre depois da meia-noite
  expect(see(s({ tasks: [lol, task({ id: 'x', title: 'Lanche', dueOn: D2, dueTime: '02:00', duration: 30 }), task({ id: 'y', title: 'Cedo', dueOn: D2, dueTime: '05:00', duration: 30 })] }), D2).sleep).toEqual([[2.5, 5.5], [23.5, 24]])
  expect(see(s({}, { sleep: '00:30' }), D1).sleep).toEqual([[0.5, 5.5]])
  // passou do horário de acordar: sem sono na madrugada. Terminar em ponto à meia-noite não continua
  expect(see(s({ tasks: [{ ...lol, duration: 600 }] }), D2).sleep).toEqual([[23.5, 24]]); expect(see(s({ tasks: [{ ...lol, duration: 180 }] }), D2).items).toEqual([])
  // na lista, segue como "agora" até acabar; só depois fica para trás
  const x = s({ tasks: [lol] }); expect(running(x, D2, 119).map((i) => i.key)).toEqual(['lol']); expect(overdue(x, D2, 119)).toEqual([]); expect(running(x, D2, 120)).toEqual([]); expect(overdue(x, D2, 120)).toHaveLength(1)
})
it('Leituras segue a meta de livros: a que está valendo, senão a próxima, senão o Perfil', () => {
  const T = '2026-12-26'; const g = (p: Partial<Goal>) => newGoal({ title: 'Ler', area: 'leitura', source: 'livros', target: 5, startsOn: '2027-01-01', dueOn: '2027-12-31', ...p })
  const next = g({})
  expect(bookPlan(state(), T)).toEqual({ goal: null, target: 12, when: 'em 2026', read: [] })
  expect(bookPlan(state({ goals: [next, g({ source: 'manual', startsOn: '2026-01-01' })] }), T)).toMatchObject({ target: 5, when: 'em 2027' })
  expect(bookPlan(state({ goals: [next, g({ target: 3, startsOn: '2026-12-01', dueOn: '2027-03-31' })] }), T)).toMatchObject({ target: 3, when: 'até 31/03/27' })
  expect(bookPlan(state({ goals: [{ ...next, archived: true }] }), T).goal).toBeNull(); expect(bookPlan(state({ goals: [next] }), '2028-01-01')).toMatchObject({ goal: null, when: 'em 2028' })
  // o livro concluído em 2027 conta igual nas duas telas
  const s = state({ goals: [next], books: [newBook({ title: 'A Nuvem', status: 'lido', finishedOn: '2027-01-20' }), newBook({ title: 'O Timbre' }), newBook({ title: 'velho', status: 'lido', finishedOn: '2026-11-02' })] })
  expect(bookPlan(s, '2027-02-01').read.map((b) => b.title)).toEqual(['A Nuvem']); expect(goalView(s, next, '2027-02-01', null)).toMatchObject({ value: 1, ratio: 0.2 })
  // terminou antes da virada: já entra na meta de 2027, a não ser que outra meta de livros conte aquele dia
  const early = { ...s, books: [newBook({ title: 'A Nuvem', status: 'lido' as const, finishedOn: '2026-12-29' })] }
  expect(bookPlan(early, '2026-12-29').read).toHaveLength(1); expect(goalView(early, next, '2026-12-29', null)).toMatchObject({ value: 1, pace: 'À frente do ritmo' })
  expect(goalView({ ...early, books: [] }, next, '2026-12-29', null).pace).toBe('Ainda não começou')
  const both = { ...early, goals: [next, g({ startsOn: '2026-01-01', dueOn: '2026-12-31' })] }; expect(both.goals.map((x) => goalView(both, x, '2027-01-02', null).value)).toEqual([0, 1])
})
it('motivo do pulo: some ao marcar feito e volta ao desfazer', () => {
  const D = '2027-01-05'; const s0 = state({ habits: [habit()] }); const k = logKey('h1', D)
  const skip = { t: 'log' as const, habitId: 'h1', day: D, status: 'pulado' as const, note: 'Viagem' }; const s1 = apply(s0, skip); expect(s1.reasons).toEqual({ [k]: 'Viagem' })
  const done = { t: 'log' as const, habitId: 'h1', day: D, status: 'feito' as const }; const s2 = apply(s1, done); expect(s2.reasons).toEqual({})
  expect(undo(s1, done).reduce(apply, s2)).toEqual(s1)
  const del = { t: 'habit.del' as const, id: 'h1' }; expect(undo(s1, del).reduce(apply, apply(s1, del))).toMatchObject({ logs: s1.logs, reasons: s1.reasons })
})
it('reconhece o aparelho para mostrar como instalar', () => {
  expect(device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Safari/604.1', 5)).toBe('iphone'); expect(device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5)).toBe('iphone')
  expect(device('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 0)).toBe('computador'); expect(device('Mozilla/5.0 (Linux; Android 15; Pixel 8) Chrome/143', 5)).toBe('android'); expect(device('Mozilla/5.0 (Windows NT 10.0) Chrome/143', 0)).toBe('computador')
})
it('barra do celular: o + no centro, sem buraco e sem Mais quando tudo cabe', () => {
  const all = ['hoje', 'metas', 'financeiro', 'habitos', 'saude', 'leituras', 'notas']; const only = (...on: string[]) => { const l = layoutTabs(all.filter((x) => !on.includes(x))); return [l.left, l.right, l.rest].map((x) => x.map((n) => n.label).join(' ')) }
  expect(only('financeiro')).toEqual(['Início Financeiro', 'Lançamentos Ajustes', '']); expect(only()).toEqual(['Início', 'Ajustes', '']); expect(only('hoje')).toEqual(['Início Hoje', 'Ajustes', ''])
  expect(only('hoje', 'financeiro')).toEqual(['Início Hoje', 'Financeiro Ajustes', '']); expect(only('metas', 'financeiro', 'notas')).toEqual(['Início Metas', 'Financeiro', 'Notas Ajustes'])
  expect(only(...all)).toEqual(['Início Hoje', 'Hábitos', 'Metas Financeiro Saúde Leituras Notas Ajustes'])
  const l = layoutTabs(all.filter((x) => x !== 'financeiro')); const at = (p: string) => currentTab([...l.left, ...l.right], p)
  expect(['/', '/financeiro', '/financeiro/contas', '/financeiro/lancamentos', '/perfil', '/hoje'].map(at)).toEqual(['/', '/financeiro', '/financeiro', '/financeiro/lancamentos', '/perfil', null])
})
