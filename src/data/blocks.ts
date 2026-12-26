/** Nota em blocos. No banco continua texto: Markdown, no mesmo campo `body` de sempre. */
export type BlockType = 'texto' | 'h1' | 'h2' | 'h3' | 'lista' | 'num' | 'tarefa' | 'citacao' | 'destaque' | 'codigo' | 'divisor'
/** `depth`: nível de recuo (o que está dentro vem logo depois, um nível a mais). `fold`: recolhível, aberto ou fechado. */
export interface Block { id: string; type: BlockType; text: string; done?: boolean; lang?: string; depth?: number; fold?: 'aberto' | 'fechado' }
export const MAX_BODY = 100_000

export const block = (type: BlockType = 'texto', text = '', more: Partial<Block> = {}): Block => ({ id: crypto.randomUUID(), type, text, ...more })

export interface Command { type: BlockType | 'recolher' | 'rh1' | 'rh2' | 'rh3' | 'dentro' | 'fora' | 'nota' | 'excluir'; name: string; sign: string; hint: string; group: string; words: string }
export const COMMANDS: Command[] = [
  { type: 'texto', name: 'Texto', sign: 'T', hint: '', group: 'Texto', words: 'texto paragrafo normal' },
  { type: 'h1', name: 'Título grande', sign: 'H1', hint: '#', group: 'Texto', words: 'titulo grande h1' },
  { type: 'h2', name: 'Título médio', sign: 'H2', hint: '##', group: 'Texto', words: 'titulo medio h2' },
  { type: 'h3', name: 'Título pequeno', sign: 'H3', hint: '###', group: 'Texto', words: 'titulo pequeno h3' },
  { type: 'recolher', name: 'Recolhível', sign: '▸', hint: '>>', group: 'Recolher', words: 'recolhivel recolher toggle esconder abrir fechar seta' },
  { type: 'rh1', name: 'Título grande recolhível', sign: '▸H1', hint: '', group: 'Recolher', words: 'recolhivel titulo toggle h1' },
  { type: 'rh2', name: 'Título médio recolhível', sign: '▸H2', hint: '', group: 'Recolher', words: 'recolhivel titulo toggle h2' },
  { type: 'rh3', name: 'Título pequeno recolhível', sign: '▸H3', hint: '', group: 'Recolher', words: 'recolhivel titulo toggle h3' },
  { type: 'lista', name: 'Lista', sign: '•', hint: '-', group: 'Listas', words: 'lista marcadores topicos' },
  { type: 'num', name: 'Lista numerada', sign: '1.', hint: '1.', group: 'Listas', words: 'lista numerada numeros' },
  { type: 'tarefa', name: 'Tarefas', sign: '☐', hint: '[]', group: 'Listas', words: 'tarefas checklist fazer caixa' },
  { type: 'codigo', name: 'Código', sign: '</>', hint: '```', group: 'Blocos', words: 'codigo code programar sql' },
  { type: 'citacao', name: 'Citação', sign: '”', hint: '>', group: 'Blocos', words: 'citacao frase trecho' },
  { type: 'destaque', name: 'Destaque', sign: '!', hint: '!', group: 'Blocos', words: 'destaque aviso importante' },
  { type: 'divisor', name: 'Divisor', sign: '—', hint: '---', group: 'Blocos', words: 'divisor linha separar' },
  { type: 'dentro', name: 'Recuar para dentro', sign: '⇥', hint: 'Tab', group: 'Esta nota', words: 'recuar dentro mover indentar' },
  { type: 'fora', name: 'Trazer para fora', sign: '⇤', hint: 'Shift+Tab', group: 'Esta nota', words: 'trazer fora mover tirar' },
  { type: 'nota', name: 'Nota aqui dentro', sign: '↳', hint: '', group: 'Esta nota', words: 'nota dentro pasta subpasta subnota pagina' },
  { type: 'excluir', name: 'Excluir bloco', sign: '×', hint: '', group: 'Esta nota', words: 'excluir apagar remover bloco' },
]
export const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const findCommands = (q: string) => COMMANDS.filter((c) => !q || c.words.split(' ').some((w) => w.startsWith(plain(q))))

/* ---------- níveis: um bloco dentro do outro ---------- */
export const level = (b: Block) => b.depth ?? 0
/** Recolhíveis e itens de lista podem ter blocos dentro. */
export const holds = (b: Block) => !!b.fold || b.type === 'lista' || b.type === 'num' || b.type === 'tarefa'
const at = (b: Block, depth: number): Block => { const { depth: _, ...rest } = b; return depth > 0 ? { ...rest, depth } : rest }
/** Quantos blocos fazem parte deste, contando ele e tudo o que está dentro. */
export function span(blocks: Block[], i: number): number {
  let n = 1
  while (i + n < blocks.length && level(blocks[i + n]) > level(blocks[i])) n++
  return n
}
/** Corrige recuos sem dono: ninguém fica mais fundo do que o bloco de cima permite. */
export function settle(blocks: Block[]): Block[] {
  let max = 0
  return blocks.map((b) => { const x = level(b) > max ? at(b, max) : b; max = level(x) + (holds(x) ? 1 : 0); return x })
}
/** Os que aparecem: o que está dentro de um recolhível fechado fica de fora. */
export function visible(blocks: Block[]): Block[] {
  let shut = Infinity
  return blocks.filter((b) => { if (level(b) > shut) return false; shut = b.fold === 'fechado' ? level(b) : Infinity; return true })
}
/** Muda o bloco; se ele deixa de poder ter algo dentro, o que estava dentro sobe um nível. */
export function turn(blocks: Block[], i: number, patch: Partial<Block>): Block[] {
  const next = { ...blocks[i], ...patch }
  const n = span(blocks, i)
  return blocks.map((b, j) => (j === i ? next : j > i && j < i + n && !holds(next) ? at(b, level(b) - 1) : b))
}
const parentOf = (blocks: Block[], i: number) => { let j = i - 1; while (j >= 0 && level(blocks[j]) >= level(blocks[i])) j--; return j }
/** Leva o bloco, com o que tem dentro, para dentro do que vem antes no mesmo nível. Nulo se não dá. */
export function indent(blocks: Block[], i: number): Block[] | null {
  let j = i - 1
  while (j >= 0 && level(blocks[j]) > level(blocks[i])) j--
  if (j < 0 || level(blocks[j]) !== level(blocks[i]) || !holds(blocks[j])) return null
  const n = span(blocks, i)
  return blocks.map((b, k) => (k === j && b.fold ? { ...b, fold: 'aberto' } : k >= i && k < i + n ? at(b, level(b) + 1) : b))
}
/** Tira o bloco de dentro do que o contém; ele vai para logo depois, sem levar os vizinhos. */
export function outdent(blocks: Block[], i: number): Block[] | null {
  const p = parentOf(blocks, i)
  if (p < 0) return null
  const n = span(blocks, i)
  const end = p + span(blocks, p)
  return [...blocks.slice(0, i), ...blocks.slice(i + n, end), ...blocks.slice(i, i + n).map((b) => at(b, level(b) - 1)), ...blocks.slice(end)]
}
/** Número de cada item de lista numerada (0 nos outros), contado dentro do seu nível. */
export function numbering(blocks: Block[]): number[] {
  const count: number[] = []
  return blocks.map((b) => { const d = level(b); count.length = Math.min(count.length, d + 1); return (count[d] = b.type === 'num' ? (count[d] ?? 0) + 1 : 0) })
}

/* ---------- texto <-> blocos ---------- */
type Line = Omit<Block, 'id'>
const PREFIX: [RegExp, BlockType][] = [[/^### (.*)$/, 'h3'], [/^## (.*)$/, 'h2'], [/^# (.*)$/, 'h1'], [/^[-*] (.*)$/, 'lista'], [/^\d{1,3}\. (.*)$/, 'num'], [/^> (.*)$/, 'citacao'], [/^! (.*)$/, 'destaque']]
const FENCE = /^(`{3,})\s*([\w+#-]*)\s*$/
const same = (raw: string) => { const l = line(raw); return l.type === 'texto' && !l.fold && l.text === raw && !FENCE.test(raw) && !raw.startsWith('  ') }
function line(raw: string): Line {
  const fold = /^([▸▾]) (.*)$/.exec(raw)
  if (fold) {
    const inner = line(fold[2])
    const title = inner.type === 'h1' || inner.type === 'h2' || inner.type === 'h3' || (inner.type === 'texto' && !inner.fold)
    return { ...(title ? inner : { type: 'texto' as const, text: fold[2] }), fold: fold[1] === '▾' ? 'aberto' : 'fechado' }
  }
  const task = /^[-*] \[([ xX])\] ?(.*)$/.exec(raw)
  if (task) return { type: 'tarefa', text: task[2], done: task[1] !== ' ' }
  if (raw === '---') return { type: 'divisor', text: '' }
  for (const [re, type] of PREFIX) { const m = re.exec(raw); if (m) return { type, text: type === 'lista' && /^\\+\[[ xX]\]/.test(m[1]) ? m[1].slice(1) : m[1] } }
  // "\# isto" é texto que por acaso começa com um sinal
  if (raw[0] === '\\') { const rest = raw.slice(1); if (rest[0] === '\\' || !same(rest)) return { type: 'texto', text: rest } }
  return { type: 'texto', text: raw }
}
export function parse(body: string): Block[] {
  const out: Block[] = []
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const up = out.at(-1)
    const max = up ? level(up) + (holds(up) ? 1 : 0) : 0
    const depth = Math.min(max, Math.floor(/^ */.exec(lines[i])![0].length / 2))
    const pad = '  '.repeat(depth)
    const raw = lines[i].slice(pad.length)
    const open = FENCE.exec(raw)
    if (!open) { const { type, text, ...more } = line(raw); out.push(at(block(type, text, more), depth)); continue }
    const end = lines.indexOf(pad + open[1], i + 1)
    const stop = end < 0 ? lines.length : end
    out.push(at(block('codigo', lines.slice(i + 1, stop).map((l) => (l.startsWith(pad) ? l.slice(pad.length) : l)).join('\n'), { lang: open[2] }), depth))
    i = stop
  }
  return out.length ? out : [block()]
}
const SIGN: Partial<Record<BlockType, string>> = { h1: '# ', h2: '## ', h3: '### ', lista: '- ', citacao: '> ', destaque: '! ' }
export function serialize(blocks: Block[]): string {
  const all = settle(blocks)
  const numbers = numbering(all)
  return all.map((b, i) => {
    const pad = '  '.repeat(level(b))
    return pad + (b.fold ? (b.fold === 'aberto' ? '▾ ' : '▸ ') : '') + sign(b, numbers[i]).split('\n').join(`\n${pad}`)
  }).join('\n')
}
function sign(b: Block, n: number): string {
  if (b.type === 'num') return `${n}. ${b.text}`
  if (b.type === 'tarefa') return `- [${b.done ? 'x' : ' '}] ${b.text}`
  if (b.type === 'divisor') return '---'
  if (b.type === 'codigo') {
    const longest = Math.max(2, ...[...b.text.matchAll(/^`{3,}/gm)].map((m) => m[0].length))
    const fence = '`'.repeat(longest + 1)
    return `${fence}${b.lang ?? ''}\n${b.text}\n${fence}`
  }
  if (b.type === 'lista' && /^\\*\[[ xX]\]/.test(b.text)) return `- \\${b.text}`
  if (b.type !== 'texto') return SIGN[b.type] + b.text
  return same(b.text) ? b.text : `\\${b.text}`
}
/** Linhas com conteúdo, sem os sinais do Markdown (título automático, prévia e busca). */
export const noteLines = (body: string) => parse(body).flatMap((b) => b.text.split('\n')).map((t) => t.trim()).filter(Boolean)

/* ---------- enquanto digita ---------- */
const SHORTCUT: [RegExp, BlockType][] = [[/^### /, 'h3'], [/^## /, 'h2'], [/^# /, 'h1'], [/^[-*] /, 'lista'], [/^1\. /, 'num'], [/^\[ ?\] /, 'tarefa'], [/^> /, 'citacao'], [/^! /, 'destaque'], [/^```/, 'codigo']]
/** "# " no começo de um texto vira título, e assim por diante. */
export function shortcut(text: string): { type: BlockType; text: string; fold?: 'aberto' } | null {
  if (text.startsWith('>> ')) return { type: 'texto', text: text.slice(3), fold: 'aberto' }
  if (text === '---') return { type: 'divisor', text: '' }
  for (const [re, type] of SHORTCUT) if (re.test(text)) return { type, text: text.replace(re, '') }
  return null
}

/* ---------- cores do código ---------- */
export const LANGS: [string, string][] = [['ts', 'TypeScript'], ['js', 'JavaScript'], ['sql', 'SQL'], ['bash', 'Terminal'], ['python', 'Python'], ['css', 'CSS'], ['html', 'HTML'], ['json', 'JSON'], ['', 'Texto']]
const JS = 'const let var function return if else for while of in import from export default new await async class extends type interface switch case break continue throw try catch finally typeof null undefined true false this'
const WORDS: Record<string, Set<string>> = Object.fromEntries(Object.entries({
  ts: JS, js: JS, json: 'true false null',
  sql: 'select insert update delete into values where join left right inner on order by group having limit create alter drop table view index policy grant to set from as and or not null is in exists distinct union begin commit default references primary key true false',
  bash: 'git npm npx node cd ls rm mkdir cp mv cat echo sudo pip python export if then else fi for do done',
  python: 'def return if elif else for while in import from as class with try except finally raise lambda and or not is None True False pass yield async await',
}).map(([k, v]) => [k, new Set(v.split(' '))]))
const COMMENT: Record<string, string> = { ts: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', js: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', css: '\\/\\*[\\s\\S]*?\\*\\/', sql: '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', bash: '#[^\\n]*', python: '#[^\\n]*', html: '<!--[\\s\\S]*?-->' }
export interface Token { text: string; kind: '' | 'com' | 'str' | 'num' | 'key' | 'opt' }
export function paint(code: string, lang = ''): Token[] {
  if (!LANGS.some(([k]) => k && k === lang)) return [{ text: code, kind: '' }]
  const out: Token[] = []
  const re = new RegExp(`(${COMMENT[lang] ?? '(?!)'})|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?|\`[^\`]*\`?)|(${lang === 'bash' ? '(?<=\\s)--?[a-zA-Z][\\w-]*' : '(?!)'})|(${lang === 'bash' ? '\\$\\{?\\w+\\}?|' : ''}\\b\\d+(?:\\.\\d+)?\\b)|([\\p{L}_$][\\p{L}\\p{N}_$]*)|([\\s\\S])`, 'gu')
  for (const m of code.matchAll(re)) {
    const word = m[5] && WORDS[lang]?.has(lang === 'sql' ? m[5].toLowerCase() : m[5])
    const kind: Token['kind'] = m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'opt' : m[4] ? 'num' : word ? 'key' : ''
    const last = out.at(-1)
    if (last?.kind === kind) last.text += m[0]; else out.push({ text: m[0], kind })
  }
  return out
}
