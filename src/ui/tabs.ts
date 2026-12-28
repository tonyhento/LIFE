/** Barra de baixo do celular: quem fica de cada lado do botão +. */
export const NAV = [
  { to: '/', icon: 'inicio', label: 'Início' }, { to: '/hoje', icon: 'hoje', label: 'Hoje' },
  { to: '/metas', icon: 'metas', label: 'Metas' }, { to: '/financeiro', icon: 'dinheiro', label: 'Financeiro' },
  { to: '/habitos', icon: 'habitos', label: 'Hábitos' }, { to: '/saude', icon: 'saude', label: 'Saúde' },
  { to: '/leituras', icon: 'leituras', label: 'Leituras' }, { to: '/notas', icon: 'notas', label: 'Notas' },
] as const
export const PERFIL = { to: '/perfil', icon: 'perfil', label: 'Ajustes' } as const
const LANCAMENTOS = { to: '/financeiro/lancamentos', icon: 'lista', label: 'Lançamentos' } as const
export type Item = (typeof NAV)[number] | typeof PERFIL | typeof LANCAMENTOS
/** Quando não cabe tudo, estas vêm primeiro. */
const FIRST: readonly string[] = ['/', '/hoje', '/habitos']

/**
 * Cabem quatro itens, dois de cada lado. Se as áreas ligadas e Ajustes couberem, tudo fica
 * à mão e não existe Mais. `rest` vazio quer dizer isso.
 */
export function layoutTabs(hidden: readonly string[]): { nav: readonly Item[]; left: Item[]; right: Item[]; rest: Item[] } {
  const nav = NAV.filter((n) => !hidden.includes(n.to.slice(1)))
  if (nav.length > 3) {
    const tabs = [...nav.filter((n) => FIRST.includes(n.to)), ...nav.filter((n) => !FIRST.includes(n.to))].slice(0, 3)
    return { nav, left: tabs.slice(0, 2), right: tabs.slice(2), rest: [...nav.filter((n) => !tabs.includes(n)), PERFIL] }
  }
  // só Início e Financeiro: o quarto lugar vai para a parte mais usada dele, em vez de ficar um buraco
  const items: Item[] = nav.length === 2 && nav[1].to === '/financeiro' ? [...nav, LANCAMENTOS, PERFIL] : [...nav, PERFIL]
  const half = Math.ceil(items.length / 2)
  return { nav, left: items.slice(0, half), right: items.slice(half), rest: [] }
}
/** O item aceso: o de endereço mais específico, para Lançamentos não acender também Financeiro. */
export function currentTab(items: readonly Item[], pathname: string): string | null {
  return items.filter((n) => pathname === n.to || (n.to !== '/' && pathname.startsWith(`${n.to}/`))).sort((a, b) => b.to.length - a.to.length)[0]?.to ?? null
}
