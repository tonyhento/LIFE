import { describe, expect, it } from 'vitest'
import { block, findCommands, noteLines, paint, parse, serialize, shortcut } from './blocks'

const bare = (body: string) => parse(body).map(({ id: _id, ...b }) => b)
describe('nota em blocos', () => {
  it('Markdown vira blocos e volta igual', () => {
    const body = '# Grande\n## Médio\n### Pequeno\ntexto\n\n- um\n- [ ] fazer\n- [x] feito\n1. a\n2. b\n> frase\n! aviso\n---\n```ts\nconst a = 1\n\n# não é título\n```\nfim'
    expect(serialize(parse(body))).toBe(body)
    expect(bare(body).map((b) => b.type)).toEqual(['h1', 'h2', 'h3', 'texto', 'texto', 'lista', 'tarefa', 'tarefa', 'num', 'num', 'citacao', 'destaque', 'divisor', 'codigo', 'texto'])
  })
  it('texto que começa com sinal, barras e crases dentro do código não mudam de tipo', () => {
    for (const text of ['# x', '- x', '\\', '\\# x', '\\\\- x', '\\n', '---', '```', '```ts', '1. x', '2026. x', '> x', '']) expect(bare(serialize([block('texto', text)]))).toEqual([{ type: 'texto', text }])
    for (const text of ['```\na\n```', '````', 'a\n', '', '\\']) expect(bare(serialize([block('codigo', text, { lang: 'bash' }), block('texto', 'z')]))).toEqual([{ type: 'codigo', text, lang: 'bash' }, { type: 'texto', text: 'z' }])
    for (const type of ['h1', 'lista', 'num', 'citacao', 'destaque'] as const) for (const text of ['', '# x', '[ ] x', '- [ ] x']) {
      const back = bare(serialize([block(type, text)]))[0]; expect(back.text, `${type} ${text}`).toBe(text); expect(back.type).toBe(type)
    }
  })
  it('atalhos, busca de comandos e prévia', () => {
    expect(shortcut('## ')).toEqual({ type: 'h2', text: '' }); expect(shortcut('[] pão')).toEqual({ type: 'tarefa', text: 'pão' }); expect(shortcut('#tag')).toBeNull()
    expect(findCommands('códi').map((c) => c.type)).toEqual(['codigo']); expect(findCommands('zzz')).toEqual([])
    expect(noteLines('\n## Título\n- [x] item\n---\n```\ncod\n```')).toEqual(['Título', 'item', 'cod'])
  })
  it('cores não mudam o código', () => {
    const code = "git log --oneline -5 # vê\n'aberta \\' x\n`a`\n/* b */ select 1.5 é 😀"
    for (const l of ['ts', 'sql', 'bash', 'python', 'css', 'html', 'json', '', 'outra']) expect(paint(code, l).map((t) => t.text).join('')).toBe(code)
    expect(paint('git log --all', 'bash').map((t) => t.kind)).toEqual(['key', '', 'opt']); expect(paint('#fff', 'css').every((t) => t.kind !== 'com')).toBe(true)
  })
})
