import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { block, COMMANDS, findCommands, LANGS, MAX_BODY, paint, parse, serialize, shortcut, type Block, type Command } from '../data/blocks'
import { useLife } from '../data/LifeProvider'
import type { Note } from '../data/types'
import { Icon } from './kit'

interface Doc { title: string; body: string; blocks: Block[] }
/** Menu de comandos. `at`: onde está a barra no texto; null quando veio do botão. */
interface Menu { id: string; q: string; at: number | null; i: number }
const LISTS = ['lista', 'num', 'tarefa']
const nameOf = (b: Block) => COMMANDS.find((c) => c.type === b.type)!.name
const hold = (e: { preventDefault(): void }) => e.preventDefault()

/** Salva sozinho: pouco depois de parar de digitar, ao sair da nota e ao fechar o app. */
export function NoteEditor({ note, phone, fresh, saverRef, onDirty, onInside, children }: { note: Note; phone: boolean; fresh: boolean; saverRef: RefObject<(() => void) | null>; onDirty(on: boolean): void; onInside(): void; children?: ReactNode }) {
  const { act } = useLife()
  const [doc, setDoc] = useState<Doc>(() => ({ title: note.title, body: note.body, blocks: parse(note.body) }))
  const [base, setBase] = useState({ title: note.title, body: note.body })
  const [dirty, setDirty] = useState(false)
  const [full, setFull] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  // a nota mudou por fora (outro aparelho, Desfazer): mostra a versão nova, menos se há algo digitado aqui
  if (note.title !== base.title || note.body !== base.body) {
    setBase({ title: note.title, body: note.body })
    if (!dirty && (note.title !== doc.title || note.body !== doc.body)) { setDoc({ title: note.title, body: note.body, blocks: note.body === doc.body ? doc.blocks : parse(note.body) }); setMenu(null) }
  }

  /* ---------- salvar ---------- */
  const pending = useRef<{ title: string; body: string } | null>(null)
  const flush = useCallback(() => {
    if (!pending.current) return
    const patch = { ...pending.current, updatedAt: new Date().toISOString() }
    pending.current = null
    setDirty(false)
    act(null, { t: 'set', list: 'notes', id: note.id, patch })
  }, [act, note.id])
  const last = useRef(flush)
  useEffect(() => { last.current = flush }, [flush])
  useEffect(() => { onDirty(dirty); if (!dirty) return; const t = setTimeout(() => last.current(), 800); return () => clearTimeout(t) }, [dirty, doc, onDirty])
  useEffect(() => {
    const out = () => last.current()
    saverRef.current = out
    window.addEventListener('pagehide', out)
    document.addEventListener('visibilitychange', out)
    return () => { window.removeEventListener('pagehide', out); document.removeEventListener('visibilitychange', out); out(); saverRef.current = null; onDirty(false) }
  }, [saverRef, onDirty])

  /* ---------- foco e histórico ---------- */
  const want = useRef<{ id: string; pos?: number } | null>(null)
  const go = (id: string, pos?: number) => {
    const el = document.getElementById(`bl-${id}`)
    if (!el) return
    el.focus()
    if (el instanceof HTMLTextAreaElement) { const p = pos ?? el.value.length; el.setSelectionRange(p, p) }
  }
  useLayoutEffect(() => { if (want.current) { const w = want.current; want.current = null; go(w.id, w.pos) } })
  const past = useRef<Block[][]>([])
  const future = useRef<Block[][]>([])
  const typing = useRef({ id: '', at: 0 })

  function put(next: Partial<Doc>): boolean {
    const d = { ...doc, ...next }
    if (next.blocks) d.body = serialize(next.blocks)
    if (d.body.length > MAX_BODY) { setFull(true); return false }
    setFull(false); setDoc(d); setDirty(true)
    pending.current = { title: d.title, body: d.body }
    return true
  }
  /** `typed`: bloco em que se digita; letras seguidas contam como um passo só no desfazer. */
  function commit(blocks: Block[], to?: { id: string; pos?: number }, typed?: string) {
    if (!put({ blocks })) return
    const now = Date.now()
    if (!typed || typing.current.id !== typed || now - typing.current.at > 700) past.current = [...past.current.slice(-99), doc.blocks]
    typing.current = { id: typed ?? '', at: now }
    future.current = []
    if (to) want.current = to
  }
  function travel(from: RefObject<Block[][]>, into: RefObject<Block[][]>) {
    const blocks = from.current.pop()
    if (!blocks || !put({ blocks })) return
    into.current.push(doc.blocks)
    typing.current = { id: '', at: 0 }
    setMenu(null)
    const changed = blocks.find((b) => !doc.blocks.includes(b)) ?? blocks.find((b) => b.id === focus) ?? blocks.at(-1)!
    want.current = { id: changed.id }
  }

  /* ---------- mudar os blocos ---------- */
  const list = doc.blocks
  const swap = (id: string, p: Partial<Block>) => list.map((b) => (b.id === id ? { ...b, ...p } : b))
  const splice = (i: number, n: number, ...add: Block[]) => [...list.slice(0, i), ...add, ...list.slice(i + n)]
  function remove(b: Block) {
    const i = list.indexOf(b)
    const next = list.length === 1 ? [block()] : splice(i, 1)
    commit(next, { id: next[Math.max(0, i - 1)].id })
  }
  function apply(type: Command['type'], m: Menu | null) {
    const i = Math.max(0, list.findIndex((b) => b.id === (m?.id ?? focus ?? list.at(-1)!.id)))
    const b = list[i]
    setMenu(null)
    if (type === 'excluir') return remove(b)
    const at = m?.at ?? null
    const text = at === null ? b.text : b.text.slice(0, at) + b.text.slice(at + 1 + m!.q.length)
    if (type === 'nota') { if (text !== b.text) commit(swap(b.id, { text })); return onInside() }
    if (b.type === 'divisor' || ((type === 'codigo' || type === 'divisor') && text.trim())) {
      // código e divisor não engolem o que já foi escrito: entram logo abaixo
      const n = block(type, '', type === 'codigo' ? { lang: 'ts' } : {})
      const add = type === 'divisor' ? [n, block()] : [n]
      return commit(splice(i, 1, b.type === 'divisor' ? b : { ...b, text }, ...add), { id: add.at(-1)!.id })
    }
    if (type === 'divisor') { const n = block(); return commit(splice(i, 1, { ...b, type, text: '' }, n), { id: n.id }) }
    if (b.type === 'codigo' && type !== 'codigo' && text.includes('\n')) {
      const parts = text.split('\n').map((t) => block(type, t))
      return commit(splice(i, 1, ...parts), { id: parts[0].id })
    }
    commit(swap(b.id, { type, text, done: false, lang: type === 'codigo' ? b.lang || 'ts' : undefined }), { id: b.id, pos: at ?? undefined })
  }
  function enter(b: Block, from: number, to: number) {
    const i = list.indexOf(b)
    const keep = LISTS.includes(b.type)
    if (keep && !b.text) return commit(swap(b.id, { type: 'texto', done: undefined }), { id: b.id, pos: 0 })
    const n = block(keep ? b.type : 'texto', b.text.slice(to))
    setMenu(null)
    commit(splice(i, 1, { ...b, text: b.text.slice(0, from) }, n), { id: n.id, pos: 0 })
  }
  function change(b: Block, el: HTMLTextAreaElement) {
    const v = el.value
    const pos = el.selectionStart
    if (b.type === 'codigo') return commit(swap(b.id, { text: v }), undefined, b.id)
    const i = list.indexOf(b)
    if (v.includes('\n')) {
      const cut = v.indexOf('\n')
      // teclado do celular manda a quebra como texto; colar traz várias linhas, que viram blocos
      if (v.length === b.text.length + 1 && v.slice(0, cut) + v.slice(cut + 1) === b.text) return enter(b, cut, cut)
      const parts = b.type === 'texto' && !b.text ? parse(v) : [{ ...b, text: v.slice(0, cut) }, ...parse(v.slice(cut + 1))]
      setMenu(null)
      const end = parts.at(-1)!
      return commit(splice(i, 1, ...parts), { id: end.id, pos: Math.max(0, end.text.length - (v.length - pos)) })
    }
    const auto = b.type === 'texto' ? shortcut(v) : null
    if (auto) {
      setMenu(null)
      if (auto.type === 'divisor') { const n = block(); return commit(splice(i, 1, { ...b, type: 'divisor', text: '' }, n), { id: n.id }) }
      return commit(swap(b.id, { type: auto.type, text: auto.text, lang: auto.type === 'codigo' ? 'ts' : undefined }), { id: b.id, pos: 0 })
    }
    const m = /(^|\s)\/([^\s/]{0,16})$/.exec(v.slice(0, pos))
    setMenu(m ? { id: b.id, q: m[2], at: pos - m[2].length - 1, i: 0 } : null)
    commit(swap(b.id, { text: v }), undefined, b.id)
  }
  /** Apagar no começo do bloco: primeiro ele volta a ser texto, depois junta com o de cima. */
  function back(b: Block): boolean {
    const i = list.indexOf(b)
    if (b.type === 'codigo' && b.text) return false
    if (b.type !== 'texto') { commit(swap(b.id, { type: 'texto', done: undefined, lang: undefined }), { id: b.id, pos: 0 }); return true }
    const up = list[i - 1]
    if (!up) return false
    if (up.type === 'divisor') commit(splice(i - 1, 1), { id: b.id, pos: 0 })
    else if (up.type === 'codigo') { if (b.text) go(up.id); else commit(splice(i, 1), { id: up.id }) }
    else commit(splice(i - 1, 2, { ...up, text: up.text + b.text }), { id: up.id, pos: up.text.length })
    return true
  }
  const options = menu ? findCommands(menu.q) : []
  const active = menu ? Math.min(menu.i, options.length - 1) : -1

  // o menu abre inteiro na tela e, no celular, sem cobrir a linha em que se escreve
  const shown = options.length > 0 ? menu?.id : undefined
  useEffect(() => { if (shown) document.getElementById(phone ? `bl-${shown}` : 'comandos')?.scrollIntoView?.({ block: 'nearest' }) }, [shown, phone])

  function key(b: Block, e: KeyboardEvent<HTMLElement>) {
    if (e.nativeEvent.isComposing) return
    const mod = e.ctrlKey || e.metaKey
    if (mod && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? travel(future, past) : travel(past, future) }
    if (mod && !e.altKey && e.key.toLowerCase() === 'y') { e.preventDefault(); return travel(future, past) }
    if (menu?.id === b.id && options.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return setMenu({ ...menu, i: (active + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length }) }
      if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); return apply(options[active].type, menu) }
      if (e.key === 'Escape') { e.preventDefault(); return setMenu(null) }
    }
    const i = list.indexOf(b)
    const el = e.currentTarget
    if (!(el instanceof HTMLTextAreaElement)) {
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); return remove(b) }
      if (e.key === 'Enter') { e.preventDefault(); const n = block(); return commit(splice(i + 1, 0, n), { id: n.id }) }
    }
    const [from, to] = el instanceof HTMLTextAreaElement ? [el.selectionStart, el.selectionEnd] : [0, 0]
    if (b.type === 'codigo') {
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); return commit(swap(b.id, { text: `${b.text.slice(0, from)}  ${b.text.slice(to)}` }), { id: b.id, pos: from + 2 }) }
      if (e.key === 'Enter' && mod) { e.preventDefault(); const n = block(); return commit(splice(i + 1, 0, n), { id: n.id }) }
    } else if (e.key === 'Enter') { e.preventDefault(); return enter(b, from, to) }
    if (e.key === 'Backspace' && from === 0 && to === 0 && back(b)) return e.preventDefault()
    if (e.key === 'Delete' && from === to && to === b.text.length && b.type !== 'codigo') {
      const down = list[i + 1]
      if (!down || down.type === 'codigo') return
      e.preventDefault()
      return commit(splice(i, 2, { ...b, text: b.text + down.text }), { id: b.id, pos: b.text.length })
    }
    const step = e.shiftKey || mod || e.altKey ? 0 : e.key === 'ArrowUp' && from === 0 ? -1 : e.key === 'ArrowDown' && to === b.text.length ? 1 : 0
    if (step && list[i + step]) { e.preventDefault(); go(list[i + step].id, step > 0 ? 0 : undefined) }
  }
  function toEnd() {
    const end = list.at(-1)!
    if (end.type === 'texto' && !end.text) return go(end.id)
    const n = block()
    commit([...list, n], { id: n.id })
  }

  /* ---------- celular: a barra fica em cima do teclado ---------- */
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const v = window.visualViewport
    if (!phone || !v) return
    const place = () => {
      bar.current?.style.setProperty('--teclado', `${Math.max(0, window.innerHeight - v.height - v.offsetTop)}px`)
      bar.current?.style.setProperty('--altura', `${v.height}px`)
    }
    place()
    v.addEventListener('resize', place); v.addEventListener('scroll', place)
    return () => { v.removeEventListener('resize', place); v.removeEventListener('scroll', place) }
  }, [phone])

  const panel = menu && options.length > 0 && (
    <div role="listbox" id="comandos" aria-label="Comandos" className="cmds" onMouseDown={hold}>
      {options.map((c, i) => (
        <div key={c.type} role="presentation">
          {!phone && !menu.q && c.group !== options[i - 1]?.group && <div className="cmdgroup" role="presentation">{c.group}</div>}
          <button type="button" role="option" id={`cmd-${c.type}`} tabIndex={-1} aria-label={c.name} aria-selected={i === active} ref={i === active && menu.i > 0 ? (el) => el?.scrollIntoView?.({ block: 'nearest' }) : undefined} onClick={() => apply(c.type, menu)}>
            <i aria-hidden="true">{c.sign}</i><span>{c.name}</span>{!phone && <kbd>{c.hint}</kbd>}
          </button>
        </div>
      ))}
    </div>
  )
  const numbers: number[] = []
  list.forEach((b, i) => { numbers[i] = b.type === 'num' ? (numbers[i - 1] ?? 0) + 1 : 0 })
  const current = list.find((b) => b.id === focus)
  return (
    <article className="doc" aria-label="Nota aberta">
      <div className="grow doctitle">
        <div aria-hidden="true">{doc.title}{'\u200b'}</div>
        <textarea aria-label="Título da nota" placeholder="Sem título" rows={1} value={doc.title} maxLength={160} autoFocus={fresh}
          onFocus={() => { setFocus(null); setMenu(null) }}
          onChange={(e) => put({ title: e.target.value.replace(/\n/g, ' ') })}
          onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === doc.title.length)) { e.preventDefault(); go(list[0].id, 0) } }} />
      </div>
      {children}
      {list.map((b, n) => {
        const shared = {
          id: `bl-${b.id}`, onFocus: () => { setFocus(b.id); if (menu && menu.id !== b.id) setMenu(null) },
          onKeyDown: (e: KeyboardEvent<HTMLElement>) => key(b, e),
          'aria-controls': menu?.id === b.id && panel ? 'comandos' : undefined, 'aria-activedescendant': menu?.id === b.id && panel ? `cmd-${options[active].type}` : undefined,
        }
        const area = { ...shared, rows: 1, value: b.text, onChange: (e: ChangeEvent<HTMLTextAreaElement>) => change(b, e.target) }
        return (
          <div key={b.id} className="bl" data-t={b.type} data-feito={b.done || undefined}>
            {!phone && focus === b.id && <button type="button" className="blmore" aria-label="Comandos do bloco" aria-expanded={menu?.id === b.id} onMouseDown={hold} onClick={() => { setMenu(menu ? null : { id: b.id, q: '', at: null, i: 0 }); go(b.id) }}><Icon name="mais" size={17} stroke={2} /></button>}
            {(b.type === 'lista' || b.type === 'num') && <span className="blmark" aria-hidden="true">{b.type === 'num' ? `${numbers[n]}.` : '•'}</span>}
            {b.type === 'tarefa' && <button type="button" className="blcheck" role="checkbox" aria-checked={!!b.done} aria-label={`${b.done ? 'Reabrir' : 'Concluir'}: ${b.text || 'tarefa'}`} onClick={() => commit(swap(b.id, { done: !b.done }))}><i><Icon name="ok" size={12} stroke={4} /></i></button>}
            {b.type === 'divisor' && <div {...shared} className="blline" role="separator" tabIndex={0} aria-label="Divisor" />}
            {b.type === 'codigo' && (
              <div className="blcode">
                <div>
                  <select aria-label="Linguagem do código" value={b.lang ?? ''} onChange={(e) => commit(swap(b.id, { lang: e.target.value }))}>{LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}{!LANGS.some(([k]) => k === (b.lang ?? '')) && <option value={b.lang}>{b.lang}</option>}</select>
                  <button type="button" onClick={() => void navigator.clipboard?.writeText(b.text).then(() => { setCopied(b.id); setTimeout(() => setCopied(null), 1500) }, () => {})}>{copied === b.id ? 'Copiado' : 'Copiar'}</button>
                </div>
                <div className="grow">
                  <div aria-hidden="true">{paint(b.text, b.lang).map((t, i) => <span key={i} className={t.kind ? `tk-${t.kind}` : undefined}>{t.text}</span>)}{'\u200b'}</div>
                  <textarea {...area} aria-label="Código" placeholder="Escreva ou cole o código" spellCheck={false} autoCapitalize="off" autoCorrect="off" />
                </div>
              </div>
            )}
            {b.type !== 'codigo' && b.type !== 'divisor' && (
              <div className="grow">
                <div aria-hidden="true">{b.text}{'\u200b'}</div>
                <textarea {...area} aria-label={nameOf(b)} placeholder={b.type !== 'texto' ? nameOf(b) : focus === b.id || list.length === 1 ? (phone ? 'Escreva aqui' : 'Escreva, ou digite / para os comandos') : ''} />
              </div>
            )}
            {!phone && menu?.id === b.id && panel}
          </div>
        )
      })}
      {full && <p className="error" role="alert">A nota chegou ao limite de tamanho. Continue em outra nota.</p>}
      <button type="button" className="docend" aria-label="Continuar escrevendo no fim" onClick={toEnd} />
      {phone && (
        <div className="blbar" ref={bar} onMouseDown={hold}>
          {panel}
          <div role="toolbar" aria-label="Formatar">
            <button type="button" aria-label="Comandos do bloco" aria-expanded={!!menu} onClick={() => { const id = focus ?? list.at(-1)!.id; if (menu) return setMenu(null); if (!focus) go(id); setMenu({ id, q: '', at: null, i: 0 }) }}>/</button>
            {(['h2', 'lista', 'tarefa', 'codigo'] as const).map((t) => { const c = COMMANDS.find((x) => x.type === t)!; const on = current?.type === t; return <button key={t} type="button" aria-label={c.name} aria-pressed={on} onClick={() => apply(on ? 'texto' : t, null)}>{c.sign}</button> })}
          </div>
        </div>
      )}
    </article>
  )
}
