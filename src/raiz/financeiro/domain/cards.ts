/**
 * Regras de limite, compras e movimento de conta — calculadas a partir das
 * faturas (`fin_invoices`) e dos lançamentos, sem regra nova no banco.
 *
 * - Limite disponível estimado = limite − soma do "em aberto" de todas as
 *   faturas do cartão (inclui parcelas futuras). Pagamento libera só o valor
 *   pago, porque reduz o "em aberto" da fatura em que foi lançado.
 * - Pagamento parcial pertence à fatura, não a uma compra: uma parcela só
 *   conta como paga quando a fatura dela está quitada (em aberto = 0).
 * - Movimento do mês de uma conta segue o mesmo critério do saldo
 *   (`fin_account_balances`): só efetivados, e guardar/resgatar em cofrinho
 *   da própria conta não entram (o dinheiro não sai da conta).
 */
import { formatMonth } from './dates'
import { formatCents } from './money'
import type { Card, Invoice, PiggyBalance, Purchase, Transaction } from './types'

export interface CardLimit {
  limitCents: number | null
  /** Soma do em aberto das faturas do cartão (parcelas futuras incluídas) */
  committedCents: number
  /** null quando o limite não foi informado */
  availableCents: number | null
  /** Fração disponível (0–1) para a barra; null sem limite */
  ratio: number | null
}

export function cardLimitEstimate(card: Pick<Card, 'id' | 'limitCents'>, invoices: Invoice[]): CardLimit {
  const committedCents = invoices.filter((i) => i.cardId === card.id).reduce((sum, i) => sum + i.openCents, 0)
  if (card.limitCents == null) return { limitCents: null, committedCents, availableCents: null, ratio: null }
  const availableCents = card.limitCents - committedCents
  const ratio = card.limitCents > 0 ? Math.min(Math.max(availableCents / card.limitCents, 0), 1) : 0
  return { limitCents: card.limitCents, committedCents, availableCents, ratio }
}

/** Mesma divisão de `fin_register_card_purchase`: o resto dos centavos vai na 1ª parcela. */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 1 || totalCents < count) return []
  const base = Math.floor(totalCents / count)
  const rest = totalCents - base * count
  return Array.from({ length: count }, (_, k) => base + (k === 0 ? rest : 0))
}

export interface PurchaseState {
  totalCents: number
  /** Parcelas cujas faturas estão quitadas */
  paidCount: number
  /** Soma das parcelas em faturas ainda não quitadas */
  pendingCents: number
  /** Alguma fatura desta compra tem pagamento parcial (o valor fica na fatura) */
  partialInvoice: boolean
  /** Todas as faturas desta compra estão quitadas */
  settled: boolean
  /** Meses de fatura das parcelas cadastradas */
  months: string[]
}

export function purchaseState(purchase: Purchase, invoices: Invoice[]): PurchaseState {
  const byMonth = new Map(invoices.filter((i) => i.cardId === purchase.cardId).map((i) => [i.month, i]))
  let totalCents = 0
  let paidCount = 0
  let pendingCents = 0
  let partialInvoice = false
  for (const inst of purchase.installments) {
    totalCents += inst.amountCents
    const invoice = byMonth.get(inst.invoiceMonth)
    if (invoice && invoice.openCents === 0 && invoice.totalCents > 0) {
      paidCount += 1
    } else {
      pendingCents += inst.amountCents
      if (invoice && invoice.paidCents > 0) partialInvoice = true
    }
  }
  return {
    totalCents,
    paidCount,
    pendingCents,
    partialInvoice,
    settled: purchase.installments.length > 0 && paidCount === purchase.installments.length,
    months: purchase.installments.map((i) => i.invoiceMonth),
  }
}

export interface AccountFlows {
  inCents: number
  inCount: number
  outCents: number
  outCount: number
  /** Parte das saídas que é pagamento de fatura */
  invoicePaymentCents: number
  /** Lançamentos do mês ainda não efetivados ou com data futura */
  scheduledCount: number
  /** Lançamentos até o dia de referência da conta: já estão no saldo inicial */
  beforeReferenceCount: number
}

/**
 * Entradas e saídas de uma conta nos lançamentos informados (já filtrados
 * pelo mês). Mesmo critério do saldo (`fin_account_balances`): só efetivados
 * DEPOIS do dia de referência e até `today` entram nos totais — assim
 * saldo ao fim do dia de referência + entradas − saídas = saldo de hoje.
 * Lançamentos até o dia de referência já estão no saldo inicial (contados à parte).
 */
export function accountFlows(
  accountId: string,
  txs: Transaction[],
  piggies: Pick<PiggyBalance, 'id' | 'accountId'>[],
  today: string,
  referenceDate?: string,
): AccountFlows {
  const piggyAccount = new Map(piggies.map((p) => [p.id, p.accountId]))
  const flows: AccountFlows = { inCents: 0, inCount: 0, outCents: 0, outCount: 0, invoicePaymentCents: 0, scheduledCount: 0, beforeReferenceCount: 0 }
  for (const t of txs) {
    const touches = t.accountId === accountId || (t.kind === 'transferencia' && t.toAccountId === accountId)
    if (!touches) continue
    if ((t.kind === 'guardar' || t.kind === 'resgatar') && t.piggyBankId && piggyAccount.get(t.piggyBankId) === t.accountId) continue
    if (referenceDate && t.occurredOn <= referenceDate) {
      flows.beforeReferenceCount += 1
      continue
    }
    if (t.status !== 'efetivado' || t.occurredOn > today) {
      flows.scheduledCount += 1
      continue
    }
    const incoming =
      t.kind === 'transferencia' ? t.toAccountId === accountId : t.kind === 'receita' || t.kind === 'resgatar' || t.kind === 'resgatar_investimento'
    if (incoming) {
      flows.inCents += t.amountCents
      flows.inCount += 1
    } else {
      flows.outCents += t.amountCents
      flows.outCount += 1
      if (t.kind === 'pagamento_fatura') flows.invoicePaymentCents += t.amountCents
    }
  }
  return flows
}

/** Faixa de meses das faturas de uma compra: "jan · fev · mar/2027". */
export function monthsLabel(months: string[]): string {
  if (!months.length) return '—'
  if (months.length > 4) return `${formatMonth(months[0])} a ${formatMonth(months[months.length - 1])}`
  return months
    .map((m, k) => {
      const [label, year] = formatMonth(m).split('/')
      const nextYear = months[k + 1] ? formatMonth(months[k + 1]).split('/')[1] : null
      return nextYear === year ? label : `${label}/${year}`
    })
    .join(' · ')
}

export function parcelsLabel(purchase: Purchase): string {
  const first = purchase.installments[0]
  const last = purchase.installments[purchase.installments.length - 1]
  if (purchase.installmentsTotal === 1) return 'à vista'
  if (purchase.installments.length === purchase.installmentsTotal) return `${purchase.installmentsTotal}× ${formatCents(first?.amountCents ?? 0)}`
  return `parcelas ${first?.number}–${last?.number} de ${purchase.installmentsTotal}`
}
