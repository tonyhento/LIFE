import { monthKey, monthStart } from '../raiz/financeiro/domain/dates'
import { FinanceError, type FinanceService } from '../raiz/financeiro/service'
import { settle, invoiceDue, type MonthData } from './money'
import { chargeDate } from './monthly'
import type { Recurrence } from './moneyTypes'

/** Algo do mês que ainda não saiu nem entrou: espera a pessoa dizer "Já paguei" ou "Já recebi". */
export interface Expected {
  key: string
  title: string
  income: boolean
  /** Falta pagar ou receber, já com o que é só previsto. */
  cents: number
  /** Parte que ainda nem foi cobrada (assinatura de um mês que não chegou). */
  forecast: number
  date: string
  account: string
  late: boolean
  /** Compras dentro da fatura. */
  parts: { key: string; title: string; cents: number; forecast: boolean }[]
  how: { kind: 'fatura'; cardId: string; accountId?: string; month: string; openCents: number } | { kind: 'tx'; id: string } | { kind: 'mensal'; rec: Recurrence; month: string }
}

/**
 * A lista vem da projeção do Raiz, que já junta faturas, contas que se repetem e
 * lançamentos em aberto sem contar nada duas vezes. No mês atual entram também as
 * contas de antes que ficaram para trás (fatura vencida já aparece em Atenção).
 */
export function expected(d: MonthData, today: string): Expected[] {
  const month = monthStart(d.month)
  const name = (id: string | null | undefined) => d.accounts.find((a) => a.id === id)?.name ?? ''
  const out: Expected[] = []
  for (const i of d.planned) {
    if (!i.counts || !i.openCents || i.kind === 'aporte' || (i.month !== month && i.source === 'fatura')) continue
    const base = { title: i.description, income: i.kind === 'receita', cents: i.openCents, forecast: 0, parts: [] }
    if (i.source === 'fatura') {
      const card = d.cards.find((c) => c.id === i.sourceId)
      const openCents = d.invoices.find((x) => x.cardId === i.sourceId && x.month === i.month)?.openCents ?? 0
      const accountId = card?.paymentAccountId ?? card?.accountId ?? undefined
      const date = card?.dueDay ? invoiceDue(card.dueDay, i.month) : i.month
      out.push({
        ...base, key: `fatura${i.sourceId}${i.month}`, forecast: Math.max(0, i.openCents - openCents), date, account: name(accountId), late: date < today,
        parts: d.planned.filter((x) => !x.counts && x.invoiceKey === i.invoiceKey).map((x) => ({ key: `${x.source}${x.sourceId}${x.detail ?? ''}`, title: x.description, cents: x.amountCents, forecast: x.source === 'recorrencia' })),
        how: { kind: 'fatura', cardId: i.sourceId, accountId, month: i.month, openCents },
      })
    } else if (i.source === 'recorrencia') {
      const rec = d.recurrences.find((r) => r.id === i.sourceId)
      if (!rec) continue
      const date = chargeDate(rec, i.occurrenceMonth ?? i.month)
      out.push({ ...base, key: `mensal${rec.id}${i.month}`, date, account: name(rec.accountId), late: date < today, how: { kind: 'mensal', rec, month: i.occurrenceMonth ?? i.month } })
    } else {
      const tx = d.openTx.find((t) => t.id === i.sourceId)
      if (!tx) continue
      out.push({ ...base, key: tx.id, date: tx.occurredOn, account: name(tx.accountId), late: tx.occurredOn < today, how: { kind: 'tx', id: tx.id } })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'pt-BR'))
}

/** "Já paguei" ou "Já recebi". Antes do vencimento, vale a data de hoje. Fatura passa pelo formulário. */
export async function confirmExpected(s: FinanceService, e: Expected, today: string) {
  if (e.how.kind === 'fatura') throw new FinanceError('Escolha de qual conta sai o pagamento da fatura.')
  if (e.how.kind === 'tx') {
    const tx = await s.transactionById(e.how.id)
    if (!tx) throw new FinanceError('Este lançamento não existe mais.')
    return settle(s, tx, today)
  }
  const { rec, month } = e.how
  // já registrada como pendente pelo Raiz: só confirma
  const from = monthKey(month)
  const tx = (await s.transactions(`${from}-01`, chargeDate({ dayOfMonth: 31 }, from))).find((t) => t.recurrenceId === rec.id && t.recurrenceMonth && monthKey(t.recurrenceMonth) === from)
  if (tx) return settle(s, tx, today)
  await s.registerOccurrence(rec, monthStart(month), e.cents, e.date > today ? today : e.date)
}
