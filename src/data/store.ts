import { today } from '../lib/dates'
import { apply, undo } from './changes'
import { RemoteError, type Remote } from './remote'
import { EMPTY, type Change, type LifeState } from './types'

export type SyncStatus = 'local' | 'sincronizando' | 'ok' | 'offline' | 'esquema' | 'erro'
export interface View {
  state: LifeState
  status: SyncStatus
  /** Mudanças feitas aqui que ainda não chegaram ao banco. */
  pending: number
  /** Já existe alguma cópia dos dados neste aparelho. */
  loaded: boolean
}

/**
 * Dados de UMA conta. A tela lê sempre daqui, então tudo funciona sem internet:
 *   tela = última cópia do banco + fila de mudanças ainda não enviadas
 * Cada mudança da fila é uma chave própria no aparelho, para duas abas não
 * apagarem a fila uma da outra.
 */
export class LifeStore {
  private base: LifeState = EMPTY
  private queue: { key: string; change: Change }[] = []
  private listeners = new Set<() => void>()
  private view: View
  private running: Promise<void> | null = null
  private again = false
  private seq = 0
  private closed = false
  private sending: string | null = null
  private uid: string
  private remote: Remote | null
  private disk: Storage
  /** Avisa a tela quando o banco recusa uma mudança. */
  private onRejected: (message: string) => void = () => {}
  whenRejected(fn: (message: string) => void) { this.onRejected = fn }

  constructor(uid: string, remote: Remote | null, disk: Storage = localStorage) {
    this.uid = uid
    this.remote = remote
    this.disk = disk
    this.view = { state: EMPTY, status: remote ? 'sincronizando' : 'local', pending: 0, loaded: !remote }
    this.reload()
  }

  private get copyKey() { return `life:${this.uid}:copia` }
  private get opPrefix() { return `life:${this.uid}:op:` }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  getView = () => this.view

  private update(patch: Partial<View> = {}) {
    if (this.closed) return
    this.view = {
      ...this.view, ...patch,
      state: this.queue.reduce((s, q) => apply(s, q.change), this.base),
      pending: this.queue.length,
    }
    for (const fn of this.listeners) fn()
  }

  /** Lê o aparelho de novo (ao abrir e quando outra aba muda algo). */
  reload = () => {
    try {
      const copy = this.disk.getItem(this.copyKey)
      if (copy) {
        const saved = JSON.parse(copy) as LifeState
        // cópia de uma versão anterior do app: o que ela não tinha entra com o padrão
        this.base = { ...EMPTY, ...saved, settings: { ...EMPTY.settings, ...saved.settings } }
      }
      const keys = Array.from({ length: this.disk.length }, (_, i) => this.disk.key(i)!).filter((k) => k.startsWith(this.opPrefix)).sort()
      this.queue = keys.flatMap((key) => {
        const raw = this.disk.getItem(key)
        return raw ? [{ key, change: JSON.parse(raw) as Change }] : []
      })
      this.update(copy ? { loaded: true } : {})
    } catch {
      this.update()
    }
  }
  /** Para o evento `storage`: só interessa o que é desta conta. */
  touches = (key: string | null) => key === null || key.startsWith(`life:${this.uid}:`)

  private save(key: string, value: unknown) {
    try {
      this.disk.setItem(key, JSON.stringify(value))
    } catch {
      // aparelho sem espaço ou navegação privada: segue na memória desta aba
    }
  }

  /** Faz a mudança na hora e devolve como desfazer. */
  change(...changes: Change[]): () => void {
    const back: Change[] = []
    // depois de sair da conta, nada mais é gravado no aparelho
    if (this.closed) return () => {}
    for (const c of changes) {
      back.unshift(...undo(this.view.state, c))
      if (this.remote) {
        const key = `${this.opPrefix}${String(Date.now()).padStart(14, '0')}-${String(this.seq++).padStart(6, '0')}-${crypto.randomUUID().slice(0, 8)}`
        this.queue = [...this.queue, { key, change: c }]
        this.save(key, c)
        this.dropOlder(key, c)
      } else {
        this.base = apply(this.base, c)
        this.save(this.copyKey, this.base)
      }
      this.update()
    }
    void this.sync()
    return () => { if (back.length) this.change(...back) }
  }

  /** Ao escrever uma nota sem internet, só a última versão do texto precisa esperar na fila. */
  private dropOlder(key: string, c: Change) {
    if (c.t !== 'set' || c.list !== 'notes') return
    const fields = Object.keys(c.patch)
    const old = this.queue.filter((q) => q.key !== key && q.key !== this.sending && q.change.t === 'set' && q.change.list === 'notes'
      && q.change.id === c.id && Object.keys(q.change.patch).every((f) => fields.includes(f)))
    for (const q of old) this.disk.removeItem(q.key)
    this.queue = this.queue.filter((q) => !old.includes(q))
  }

  /** Envia a fila na ordem e busca a versão do banco. Uma vez por vez, inclusive entre abas. */
  sync = (): Promise<void> => {
    if (!this.remote || this.closed) return Promise.resolve()
    if (this.running) {
      this.again = true
      return this.running
    }
    const run = async () => {
      do {
        this.again = false
        const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
        await (locks ? locks.request(`life-sync-${this.uid}`, () => this.round(this.remote!)) : this.round(this.remote!))
      } while (this.again && this.view.status === 'ok')
    }
    this.running = run().finally(() => { this.running = null })
    return this.running
  }

  private async round(remote: Remote) {
    // outra aba pode ter enviado parte da fila enquanto esta esperava a vez
    this.reload()
    this.update({ status: 'sincronizando' })
    try {
      while (this.queue.length && !this.closed) {
        const [first] = this.queue
        this.sending = first.key
        try {
          await remote.push(first.change)
        } catch (e) {
          if (!(e instanceof RemoteError) || e.kind !== 'recusada') throw e
          this.onRejected(rejectedMessage(first.change))
        } finally { this.sending = null }
        // aplica na cópia antes de tirar da fila: a tela não pisca e nada se perde se a aba fechar
        this.base = apply(this.base, first.change)
        this.save(this.copyKey, this.base)
        this.disk.removeItem(first.key)
        this.queue = this.queue.filter((q) => q.key !== first.key)
        this.update()
      }
      const fresh = await remote.pull(today())
      if (this.closed) return
      this.base = fresh
      this.save(this.copyKey, fresh)
      this.update({ status: 'ok', loaded: true })
    } catch (e) {
      const kind = e instanceof RemoteError ? e.kind : 'rede'
      this.update({ status: kind === 'esquema' ? 'esquema' : kind === 'rede' ? 'offline' : 'erro' })
    }
  }

  /** Ao sair da conta: nada dela fica no aparelho. */
  wipe() {
    this.closed = true
    for (const k of Object.keys(this.disk)) if (k.startsWith(`life:${this.uid}:`)) this.disk.removeItem(k)
  }
  close() { this.closed = true }
}

function rejectedMessage(c: Change): string {
  const list = { goals: 'uma meta', workouts: 'um treino', books: 'um livro', notes: 'uma nota', runs: 'uma corrida' }
  const what = 'list' in c ? list[c.list] : c.t.startsWith('task') ? 'uma tarefa' : c.t.startsWith('habit') || c.t === 'log' || c.t === 'time' ? 'um hábito'
    : c.t === 'wlog' ? 'um treino' : c.t === 'settings' ? 'uma configuração' : 'um registro de saúde'
  return `O banco recusou a mudança em ${what}. Os dados voltaram ao que estava salvo.`
}
