/**
 * Sugestão de fatura para uma compra — espelho de `public.fin_invoice_month_for`
 * (migração do Financeiro). A sugestão aparece no formulário e pode ser
 * corrigida; a fatura escolhida é a que vale nos cálculos.
 *
 * Compra antes do dia de fechamento entra na fatura que fecha no mês; no dia
 * do fechamento ou depois, na seguinte. O mês da fatura é o do VENCIMENTO.
 */
import { addMonths, lastDayOfMonth, monthKey, monthStart } from './dates'
import type { Card, CardUsage, CreditCard } from './types'

/** Cartão com função crédito (fechamento e vencimento definidos). */
export function isCreditCard(card: Card): card is CreditCard {
  return card.hasCredit && card.closingDay != null && card.dueDay != null
}

/** Cartões que podem receber compras no crédito e assinaturas: ativos e com crédito. */
export function activeCreditCards(cards: Card[]): CreditCard[] {
  return cards.filter((c): c is CreditCard => !c.archived && isCreditCard(c))
}

/**
 * O cartão de crédito da conta: cada conta tem no máximo um ativo (índice
 * `fin_cards_um_credito_por_conta`). Somente débito e arquivados ficam de fora.
 */
export function accountCreditCard(cards: Card[], accountId: string): CreditCard | null {
  return activeCreditCards(cards).find((c) => c.accountId === accountId) ?? null
}

/** Cartões de crédito antigos (arquivados) da conta: só consulta e pagamento do que ficou em aberto. */
export function accountOldCreditCards(cards: Card[], accountId: string): CreditCard[] {
  return cards.filter((c): c is CreditCard => c.accountId === accountId && c.archived && isCreditCard(c))
}

/** Sem compras, pagamentos de fatura nem recorrências: pode ser excluído. */
export function cardHasHistory(usage: CardUsage): boolean {
  return usage.purchases + usage.payments + usage.recurrences > 0
}

function clampDay(key: string, day: number): number {
  return Math.min(day, Number(lastDayOfMonth(key).slice(8)))
}

/** Retorna o mês da fatura como "AAAA-MM". */
export function suggestInvoiceMonth(card: { closingDay: number; dueDay: number }, dateISO: string): string {
  const key = monthKey(dateISO)
  const day = Number(dateISO.slice(8, 10))
  const closingMonth = day >= clampDay(key, card.closingDay) ? addMonths(key, 1) : key
  return card.dueDay > card.closingDay ? closingMonth : addMonths(closingMonth, 1)
}

/** Fatura que recebe as compras de hoje ("AAAA-MM-01"). */
export function currentInvoiceMonth(card: { closingDay: number; dueDay: number }, today: string): string {
  return monthStart(suggestInvoiceMonth(card, today))
}

export function isClosingDay(card: { closingDay: number }, dateISO: string): boolean {
  return Number(dateISO.slice(8, 10)) === clampDay(monthKey(dateISO), card.closingDay)
}
