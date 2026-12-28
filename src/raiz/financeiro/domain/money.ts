/** Valores sempre em centavos (inteiros). Só a exibição usa reais. */

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

export function formatCents(cents: number): string {
  return brl.format(cents / 100)
}

/**
 * Lê o que a pessoa digitou ("1.234,56", "1234,5", "1234.56", "R$ 12") e
 * devolve centavos. Retorna null se não for um valor válido.
 */
export function parseMoney(input: string): number | null {
  let text = input.replace(/R\$|\s/g, '').trim()
  if (!text) return null
  const negative = text.startsWith('-')
  if (negative) text = text.slice(1)
  if (!/^[\d.,]+$/.test(text)) return null

  const lastComma = text.lastIndexOf(',')
  const lastDot = text.lastIndexOf('.')
  let integer = text
  let decimals = ''
  // O último separador seguido de 1 ou 2 dígitos é o decimal; os demais são milhar.
  const sep = Math.max(lastComma, lastDot)
  if (sep >= 0 && text.length - sep - 1 <= 2 && text.length - sep - 1 >= 1) {
    integer = text.slice(0, sep)
    decimals = text.slice(sep + 1)
  } else if (sep >= 0 && text.length - sep - 1 === 0) {
    return null
  }
  integer = integer.replace(/[.,]/g, '')
  if (!/^\d*$/.test(integer) || (!integer && !decimals)) return null
  const cents = Number(integer || '0') * 100 + Number(decimals.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

/** Centavos -> texto editável ("1.234,56"). */
export function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
