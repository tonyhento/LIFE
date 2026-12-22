import { describe, expect, it, vi } from 'vitest'
import { apply, undo } from './changes'
import { capture } from './capture'
import { dayItems, monthRatio, moment, progress, slices, weekRatio } from './day'
import { classify, columns, RemoteError, type Remote } from './remote'
import { LifeStore } from './store'
import { EMPTY, logKey, type Change, type Habit, type LifeState, type Task } from './types'
import { addDays, dayOfYear, weekStart } from '../lib/dates'
import { safeRedirect } from '../lib/redirect'
import { readSupabaseEnv } from '../lib/env'

const task = (p: Partial<Task> = {}): Task => ({ id: 't1', title: 'Dentista', notes: null, dueOn: '2027-01-05', dueTime: '15:00', duration: 60, area: 'pessoal', doneAt: null, focus: 0, postponed: 0, createdAt: '2027-01-01T00:00:00Z', ...p })
const habit = (p: Partial<Habit> = {}): Habit => ({ id: 'h1', kind: 'habito', name: 'Treinar', area: 'treino', goal: 4, days: [1, 2, 4], time: '18:30', duration: 60, startsOn: '2027-01-01', archived: false, position: 0, ...p })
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
    expect(dayItems(s, '2027-01-05').map((i) => i.key)).toEqual(['h2', 't1', 'h1', 't2'])
  })
  it('pulado não conta', () => expect(progress(dayItems(s, '2027-01-05'))).toEqual({ done: 0, total: 3, ratio: 0 }))
  it('hábito arquivado continua no dia em que foi feito', () => {
    const x = { ...s, logs: { [logKey('h5', '2027-01-05')]: 'feito' as const } }
    expect(dayItems(x, '2027-01-05').some((i) => i.key === 'h5')).toBe(true)
  })
  it('semana: cada hábito vale no máximo 100% e rotina fica fora', () => {
    const x = state({ habits: [habit({ goal: 1 }), habit({ id: 'h9', goal: 4 }), habit({ id: 'r', kind: 'rotina' })], logs: { 'h1|2027-01-04': 'feito', 'h1|2027-01-05': 'feito', 'h9|2027-01-05': 'feito', 'r|2027-01-05': 'feito' } })
    expect(weekRatio(x, '2027-01-05')).toBeCloseTo((1 + 0.25) / 2)
  })
  it('mês só aparece com uma semana de uso', () => {
    expect(monthRatio(state(), habit(), '2027-01-03')).toBeNull()
    expect(monthRatio(state({ logs: { 'h1|2027-01-05': 'feito' } }), habit({ goal: 7 }), '2027-01-10')).toBeCloseTo(0.1)
  })
  it('fatia que passa da meia-noite vira duas', () => {
    expect(slices(1380, 450)).toEqual([{ start: 1380, length: 60 }, { start: 0, length: 390 }])
    expect(slices(600, 60)).toEqual([{ start: 600, length: 60 }])
  })
  it('agora e atrasado', () => {
    const [i] = dayItems(state({ tasks: [task()] }), '2027-01-05')
    expect([moment(i, 899), moment(i, 930), moment(i, 960)]).toEqual([null, 'agora', 'atrasado'])
  })
})

describe('mudanças', () => {
  const s = state({ tasks: [task()], habits: [habit()], logs: { 'h1|2027-01-05': 'feito' }, water: { '2027-01-05': 250 } })
  const all: Change[] = [
    { t: 'task.add', task: task({ id: 'x' }) }, { t: 'task.set', id: 't1', patch: { title: 'Z', doneAt: 'agora' } }, { t: 'task.del', id: 't1' },
    { t: 'habit.set', id: 'h1', patch: { goal: 2 } }, { t: 'habit.del', id: 'h1' }, { t: 'log', habitId: 'h1', day: '2027-01-05', status: null },
    { t: 'log', habitId: 'h1', day: '2027-01-06', status: 'feito' }, { t: 'water', day: '2027-01-05', ml: 900 },
    { t: 'settings', settings: { wake: '07:00', sleep: '22:00', water: 3000 } },
  ]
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
