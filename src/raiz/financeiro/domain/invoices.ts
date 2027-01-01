import { addMonths, monthKey, monthStart } from './dates'
import type { Invoice } from './types'

/** Fatura vencida (vencimento antes de hoje) com valor em aberto. Quitada sai. */
export function isOverdue(invoice: Pick<Invoice, 'dueDate' | 'openCents'>, today: string): boolean {
  return invoice.openCents > 0 && invoice.dueDate < today
}

/**
 * Período usado para procurar faturas atrasadas: dos 12 meses anteriores até o
 * mês atual (mesmo alcance de um ano que a Agenda usa para atrasados).
 */
export function overdueRange(today: string): { from: string; to: string } {
  const current = monthKey(today)
  return { from: monthStart(addMonths(current, -12)), to: monthStart(current) }
}

/** Atrasadas, da mais antiga para a mais recente. */
export function overdueInvoices(invoices: Invoice[], today: string): Invoice[] {
  return invoices
    .filter((i) => isOverdue(i, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.cardName.localeCompare(b.cardName, 'pt-BR'))
}

export type InvoiceTone = 'paga' | 'aberta' | 'futura' | 'fechada' | 'atrasada' | 'vazia'

export interface InvoiceSituation {
  tone: InvoiceTone
  /** Texto curto: "Paga", "Aberta · fecha 08/12", "Atrasada · paga em parte"… */
  label: string
}

const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/**
 * Situação da fatura em relação a hoje. A fatura recebe compras até a véspera
 * do fechamento (compra no dia do fechamento vai para a seguinte), por isso
 * "fechada" vale a partir do dia de fechamento.
 * - paga: nada em aberto (e houve compras);
 * - atrasada: venceu com valor em aberto;
 * - fechada: já fechou e ainda não venceu;
 * - aberta: a fatura que está recebendo compras agora (`currentMonth`);
 * - futura: fatura seguinte, só com parcelas já lançadas.
 * Pagamento parcial acrescenta "paga em parte".
 */
export function invoiceSituation(
  invoice: Pick<Invoice, 'month' | 'closingDate' | 'dueDate' | 'totalCents' | 'paidCents' | 'openCents'>,
  today: string,
  currentMonth: string | null,
): InvoiceSituation {
  const partial = invoice.paidCents > 0 && invoice.openCents > 0 ? ' · paga em parte' : ''
  if (invoice.totalCents === 0 && invoice.openCents === 0) return { tone: 'vazia', label: 'Sem compras' }
  if (invoice.openCents === 0) return { tone: 'paga', label: 'Paga' }
  if (invoice.dueDate < today) return { tone: 'atrasada', label: `Atrasada${partial}` }
  if (invoice.closingDate <= today) return { tone: 'fechada', label: `Fechada · vence ${dayMonth(invoice.dueDate)}${partial}` }
  if (currentMonth && invoice.month === currentMonth) return { tone: 'aberta', label: `Aberta · fecha ${dayMonth(invoice.closingDate)}${partial}` }
  return { tone: 'futura', label: `Futura${partial}` }
}
