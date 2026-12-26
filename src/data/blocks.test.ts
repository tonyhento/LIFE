import { describe, expect, it } from 'vitest'
import { block, findCommands, indent, noteLines, numbering, outdent, paint, parse, serialize, settle, shortcut, turn, visible, type Block, type BlockType } from './blocks'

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
  it('recolhíveis: títulos, texto e código um dentro do outro, em texto legível', () => {
    const body = '▾ # Enumeration\n  ▾ ## Port Scanning\n    ▸ Nmap\n      ```bash\n      ## Scan TCP FULL\n      nmap -sCV -p- -T5 $IP -vv\n      \n      fim\n      ```\n    depois\nfora'
    const b = parse(body); expect(serialize(b)).toBe(body)
    expect(b.map((x) => [x.type, x.depth ?? 0, x.fold ?? ''])).toEqual([['h1', 0, 'aberto'], ['h2', 1, 'aberto'], ['texto', 2, 'fechado'], ['codigo', 3, ''], ['texto', 2, ''], ['texto', 0, '']])
    expect(b[3].text).toBe('## Scan TCP FULL\nnmap -sCV -p- -T5 $IP -vv\n\nfim')
    expect(visible(b).map((x) => x.text)).toEqual(['Enumeration', 'Port Scanning', 'Nmap', 'depois', 'fora'])
    expect(paint('nmap $IP', 'bash').at(-1)).toEqual({ text: '$IP', kind: 'num' })
  })
  it('recuar leva o que está dentro; trazer para fora não solta os vizinhos; deixar de recolher sobe o conteúdo', () => {
    const show = (x: Block[] | null) => x && serialize(x).split('\n')
    const b = parse('▸ a\n  b\n▾ c\n  d')
    expect(show(indent(b, 2))).toEqual(['▾ a', '  b', '  ▾ c', '    d']); expect(indent(b, 0)).toBeNull(); expect(indent(b, 1)).toBeNull()
    const c = parse('▾ a\n  x\n  y\nz'); expect(show(outdent(c, 1))).toEqual(['▾ a', '  y', 'x', 'z']); expect(outdent(c, 3)).toBeNull()
    expect(show(turn(parse('▾ a\n  ▾ b\n    c\n  d'), 0, { fold: undefined }))).toEqual(['a', '▾ b', '  c', 'd'])
    expect(numbering(parse('1. a\n  1. b\n  2. c\n2. d\nx\n1. e'))).toEqual([1, 1, 2, 2, 0, 1])
  })
  it('qualquer combinação de blocos volta igual do texto', () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n) }
    const bits = ['', ' ', '  ', '#', '# ', '- ', '[ ] ', '▾ ', '▸ ', '\\', '```', '---', '1. ', '> ', '! ', 'a', 'é']; const types: BlockType[] = ['texto', 'texto', 'h1', 'h2', 'lista', 'num', 'tarefa', 'citacao', 'destaque', 'codigo', 'divisor']
    for (let k = 0; k < 4000; k++) {
      const all = settle(Array.from({ length: 1 + rnd(6) }, () => {
        const type = types[rnd(types.length)]; const text = type === 'divisor' ? '' : bits[rnd(bits.length)] + bits[rnd(bits.length)] + (type === 'codigo' && rnd(2) ? '\n' + bits[rnd(bits.length)] : '')
        return block(type, text, { depth: rnd(4), ...(type === 'tarefa' ? { done: !!rnd(2) } : type === 'codigo' ? { lang: 'sql' } : {}), ...(['texto', 'h1', 'h2'].includes(type) && rnd(2) ? { fold: rnd(2) ? 'aberto' as const : 'fechado' as const } : {}) })
      }))
      const flat = (x: Block[]) => x.map((b) => [b.type, b.text, b.depth ?? 0, b.fold, b.done, b.lang])
      const body = serialize(all); expect(flat(parse(body)), body).toEqual(flat(all))
    }
  })
})
