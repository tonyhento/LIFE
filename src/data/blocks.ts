/** Nota em blocos. No banco continua texto: Markdown, no mesmo campo `body` de sempre. */
export type BlockType = 'texto' | 'h1' | 'h2' | 'h3' | 'lista' | 'num' | 'tarefa' | 'citacao' | 'destaque' | 'codigo' | 'divisor'
export interface Block { id: string; type: BlockType; text: string; done?: boolean; lang?: string }
export const MAX_BODY = 100_000

export const block = (type: BlockType = 'texto', text = '', more: Partial<Block> = {}): Block => ({ id: crypto.randomUUID(), type, text, ...more })

export interface Command { type: BlockType | 'nota' | 'excluir'; name: string; sign: string; hint: string; group: string; words: string }
export const COMMANDS: Command[] = [
  { type: 'texto', name: 'Texto', sign: 'T', hint: '', group: 'Texto', words: 'texto paragrafo normal' },
  { type: 'h1', name: 'Título grande', sign: 'H1', hint: '#', group: 'Texto', words: 'titulo grande h1' },
  { type: 'h2', name: 'Título médio', sign: 'H2', hint: '##', group: 'Texto', words: 'titulo medio h2' },
  { type: 'h3', name: 'Título pequeno', sign: 'H3', hint: '###', group: 'Texto', words: 'titulo pequeno h3' },
  { type: 'lista', name: 'Lista', sign: '•', hint: '-', group: 'Listas', words: 'lista marcadores topicos' },
  { type: 'num', name: 'Lista numerada', sign: '1.', hint: '1.', group: 'Listas', words: 'lista numerada numeros' },
  { type: 'tarefa', name: 'Tarefas', sign: '☐', hint: '[]', group: 'Listas', words: 'tarefas checklist fazer caixa' },
  { type: 'codigo', name: 'Código', sign: '</>', hint: '```', group: 'Blocos', words: 'codigo code programar sql' },
  { type: 'citacao', name: 'Citação', sign: '”', hint: '>', group: 'Blocos', words: 'citacao frase trecho' },
  { type: 'destaque', name: 'Destaque', sign: '!', hint: '!', group: 'Blocos', words: 'destaque aviso importante' },
  { type: 'divisor', name: 'Divisor', sign: '—', hint: '---', group: 'Blocos', words: 'divisor linha separar' },
  { type: 'nota', name: 'Nota aqui dentro', sign: '↳', hint: '', group: 'Esta nota', words: 'nota dentro pasta subpasta subnota pagina' },
  { type: 'excluir', name: 'Excluir bloco', sign: '×', hint: '', group: 'Esta nota', words: 'excluir apagar remover bloco' },
]
export const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export const findCommands = (q: string) => COMMANDS.filter((c) => !q || c.words.split(' ').some((w) => w.startsWith(plain(q))))

/* ---------- texto <-> blocos ---------- */
type Line = Omit<Block, 'id'>
const PREFIX: [RegExp, BlockType][] = [[/^### (.*)$/, 'h3'], [/^## (.*)$/, 'h2'], [/^# (.*)$/, 'h1'], [/^[-*] (.*)$/, 'lista'], [/^\d{1,3}\. (.*)$/, 'num'], [/^> (.*)$/, 'citacao'], [/^! (.*)$/, 'destaque']]
const FENCE = /^(`{3,})\s*([\w+#-]*)\s*$/
function line(raw: string): Line {
  const task = /^[-*] \[([ xX])\] ?(.*)$/.exec(raw)
  if (task) return { type: 'tarefa', text: task[2], done: task[1] !== ' ' }
  if (raw === '---') return { type: 'divisor', text: '' }
  for (const [re, type] of PREFIX) { const m = re.exec(raw); if (m) return { type, text: type === 'lista' && /^\\+\[[ xX]\]/.test(m[1]) ? m[1].slice(1) : m[1] } }
  // "\# isto" é texto que por acaso começa com um sinal
  if (raw[0] === '\\') { const rest = raw.slice(1); if (rest[0] === '\\' || FENCE.test(rest) || line(rest).type !== 'texto') return { type: 'texto', text: rest } }
  return { type: 'texto', text: raw }
}
export function parse(body: string): Block[] {
  const out: Block[] = []
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i])
    if (!open) { const l = line(lines[i]); out.push(block(l.type, l.text, l.type === 'tarefa' ? { done: l.done } : {})); continue }
    const end = lines.indexOf(open[1], i + 1)
    const stop = end < 0 ? lines.length : end
    out.push(block('codigo', lines.slice(i + 1, stop).join('\n'), { lang: open[2] }))
    i = stop
  }
  return out.length ? out : [block()]
}
const SIGN: Partial<Record<BlockType, string>> = { h1: '# ', h2: '## ', h3: '### ', lista: '- ', citacao: '> ', destaque: '! ' }
export function serialize(blocks: Block[]): string {
  let n = 0
  return blocks.map((b) => {
    n = b.type === 'num' ? n + 1 : 0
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
    const back = line(b.text)
    return FENCE.test(b.text) || back.type !== 'texto' || back.text !== b.text ? `\\${b.text}` : b.text
  }).join('\n')
}
/** Linhas com conteúdo, sem os sinais do Markdown (título automático, prévia e busca). */
export const noteLines = (body: string) => parse(body).flatMap((b) => b.text.split('\n')).map((t) => t.trim()).filter(Boolean)

/* ---------- enquanto digita ---------- */
const SHORTCUT: [RegExp, BlockType][] = [[/^### /, 'h3'], [/^## /, 'h2'], [/^# /, 'h1'], [/^[-*] /, 'lista'], [/^1\. /, 'num'], [/^\[ ?\] /, 'tarefa'], [/^> /, 'citacao'], [/^! /, 'destaque'], [/^```/, 'codigo']]
/** "# " no começo de um texto vira título, e assim por diante. */
export function shortcut(text: string): { type: BlockType; text: string } | null {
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
  const re = new RegExp(`(${COMMENT[lang] ?? '(?!)'})|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?|\`[^\`]*\`?)|(${lang === 'bash' ? '(?<=\\s)--?[a-zA-Z][\\w-]*' : '(?!)'})|(\\b\\d+(?:\\.\\d+)?\\b)|([\\p{L}_$][\\p{L}\\p{N}_$]*)|([\\s\\S])`, 'gu')
  for (const m of code.matchAll(re)) {
    const word = m[5] && WORDS[lang]?.has(lang === 'sql' ? m[5].toLowerCase() : m[5])
    const kind: Token['kind'] = m[1] ? 'com' : m[2] ? 'str' : m[3] ? 'opt' : m[4] ? 'num' : word ? 'key' : ''
    const last = out.at(-1)
    if (last?.kind === kind) last.text += m[0]; else out.push({ text: m[0], kind })
  }
  return out
}
