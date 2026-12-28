/** Texto de um valor em reais enquanto a pessoa digita: ponto nos milhares, vírgula nos centavos. */

const group = (digits: string) => (digits.replace(/^0+(?=\d)/, '') || '').replace(/\B(?=(\d{3})+$)/g, '.')
const only = (t: string) => t.replace(/\D/g, '')

/** "2." ou "45.9": ainda não dá para saber se o ponto é de milhar ou de centavos. */
const isWaiting = (t: string) => /\.\d{0,2}$/.test(t)

/**
 * Formata o que foi digitado. `before` é o texto que estava no campo: sem ele não dá
 * para saber se o ponto de "1.23" veio da pessoa ou sobrou ao apagar um dígito de "1.234".
 */
export function typeMoney(raw: string, before = ''): string {
  let text = raw.replace(/[^\d.,-]/g, '')
  const minus = text.startsWith('-') ? '-' : ''
  text = text.replace(/-/g, '')
  const pasted = Math.abs(raw.length - before.length) > 1
  // colado no formato de fora ("1,234.56") ou só com ponto nos centavos ("1234.56")
  if ((pasted && /^\d+\.\d{1,2}$/.test(text)) || /^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(text)) text = text.replace(/,/g, '').replace('.', ',')
  // ponto digitado pela pessoa: pode ser milhar (2.328) ou centavos (45.90), e só o que vem depois diz qual
  const dot = text.includes(',') ? null : /^(.*)\.(\d{0,2})$/.exec(text)
  if (dot && only(dot[1]) && (raw.length > before.length ? dot[2] === '' || isWaiting(before) : isWaiting(before) && dot[2].length < 3)) return `${minus}${group(only(dot[1]).slice(0, 10))}.${dot[2]}`
  // apagar só a vírgula juntaria os centavos aos reais: 12,50 viraria 1.250
  if (!text.includes(',') && /,\d/.test(before) && only(text) === only(before)) return before
  const [whole, ...rest] = text.split(',')
  const reais = group(only(whole).slice(0, 10))
  if (!rest.length) return minus + reais
  return `${minus}${reais || '0'},${only(rest.join('')).slice(0, 2)}`
}

/** Ao sair do campo, completa os centavos: 1.500 vira 1.500,00. */
export function finishMoney(text: string): string {
  if (!/\d/.test(text)) return ''
  const [whole, cents = ''] = (isWaiting(text) ? text.replace(/\.(\d{0,2})$/, ',$1') : text).split(',')
  return `${whole},${cents.padEnd(2, '0')}`
}
