import type { SupabaseClient } from '@supabase/supabase-js'
import { suggestInvoiceMonth, isCreditCard } from '../raiz/financeiro/domain/card'
import { addMonths, lastDayOfMonth, monthKey, monthStart } from '../raiz/financeiro/domain/dates'
import { FinanceError, type FinanceService } from '../raiz/financeiro/service'
import type { Recurrence } from './moneyTypes'

/**
 * Compra que se repete todo mês no cartão. É a recorrência do Raiz: ele a prevê
 * na Projeção, e aqui a cobrança de cada mês vira compra quando o dia chega.
 */
export interface MonthlyPurchase { cardId: string; description: string; category: string; amountCents: number; firstDate: string }

/** Dia da cobrança no mês (dia 31 vira o último dia). */
export const chargeDate = (r: Pick<Recurrence, 'dayOfMonth'>, month: string) => {
  const last = lastDayOfMonth(monthKey(month))
  return `${monthKey(month)}-${String(Math.min(r.dayOfMonth, Number(last.slice(8)))).padStart(2, '0')}`
}
const repeats = (r: Recurrence) => !r.archived && !!r.cardId && r.kind === 'despesa' && !r.isEstimate

/** Cria uma vez só: se já existe uma igual ativa (reenvio depois de falha), usa a que está lá. */
export async function createMonthly(s: FinanceService, db: SupabaseClient, p: MonthlyPurchase, today: string) {
  const description = p.description.trim()
  const startMonth = monthStart(p.firstDate)
  const dayOfMonth = Number(p.firstDate.slice(8))
  const same = (r: Recurrence) => repeats(r) && r.cardId === p.cardId && r.description === description && r.amountCents === p.amountCents && r.startMonth === startMonth && r.dayOfMonth === dayOfMonth
  if (!(await s.recurrences()).some(same)) {
    await s.createRecurrence({ kind: 'despesa', description, category: p.category, amountCents: p.amountCents, dayOfMonth, startMonth, endMonth: null, accountId: null, cardId: p.cardId, isEstimate: false })
  }
  await postDue(s, db, today)
}

/** Conta fixa ou renda que se repete: não sai nem entra sozinha, espera a confirmação de cada mês. */
export interface MonthlyBill { kind: 'receita' | 'despesa'; accountId: string; description: string; category: string | null; amountCents: number; firstDate: string; times: number | null }
export async function createBill(s: FinanceService, b: MonthlyBill) {
  const description = b.description.trim()
  const startMonth = monthStart(b.firstDate)
  const dayOfMonth = Number(b.firstDate.slice(8))
  const endMonth = b.times ? monthStart(addMonths(startMonth, b.times - 1)) : null
  const same = (r: Recurrence) => !r.archived && r.kind === b.kind && r.accountId === b.accountId && r.description === description && r.amountCents === b.amountCents && r.startMonth === startMonth && r.dayOfMonth === dayOfMonth && r.endMonth === endMonth
  if ((await s.recurrences()).some(same)) return
  await s.createRecurrence({ kind: b.kind, description, category: b.category, amountCents: b.amountCents, dayOfMonth, startMonth, endMonth, accountId: b.accountId, cardId: null, isEstimate: false })
}

/**
 * Lança as cobranças mensais cujo dia já chegou. Pode rodar quantas vezes for,
 * em quantos aparelhos for: o banco só aceita uma compra por recorrência e mês.
 * Valor variável fica de fora, porque ninguém sabe quanto veio.
 */
export async function postDue(s: FinanceService, db: SupabaseClient, today: string): Promise<number> {
  const recs = (await s.recurrences()).filter(repeats)
  if (!recs.length) return 0
  const [cards, overrides, posted] = await Promise.all([
    s.cards(), s.overrides(), db.from('fin_card_purchases').select('recurrence_id, recurrence_month').in('recurrence_id', recs.map((r) => r.id)),
  ])
  if (posted.error) throw new FinanceError('Não foi possível conferir as compras mensais.')
  const done = new Set((posted.data as { recurrence_id: string; recurrence_month: string }[]).map((p) => `${p.recurrence_id}|${String(p.recurrence_month).slice(0, 7)}`))
  let n = 0
  for (const r of recs) {
    const card = cards.find((c) => c.id === r.cardId)
    if (!card || card.archived || !isCreditCard(card)) continue
    const until = r.endMonth && monthKey(r.endMonth) < monthKey(today) ? monthKey(r.endMonth) : monthKey(today)
    for (let m = monthKey(r.startMonth); m <= until; m = addMonths(m, 1)) {
      const day = chargeDate(r, m)
      const change = overrides.find((o) => o.recurrenceId === r.id && monthKey(o.month) === m)
      if (day > today || change?.skip || done.has(`${r.id}|${m}`)) continue
      try {
        await s.registerPurchase({ cardId: card.id, description: r.description, category: r.category, installmentsTotal: 1, totalCents: change?.amountCents ?? r.amountCents,
          purchaseDate: day, firstInvoiceMonth: monthStart(suggestInvoiceMonth(card, day)), recurrenceId: r.id, recurrenceMonth: monthStart(m) })
        n++
      } catch (e) {
        // outro aparelho lançou primeiro: está certo, segue
        if (!(e instanceof FinanceError && e.message === 'Esta ocorrência já foi registrada.')) throw e
      }
    }
  }
  return n
}

/** Exclui a compra de um mês só. O mês fica marcado como pulado, senão ela voltaria sozinha. */
export async function deleteMonthly(s: FinanceService, purchaseId: string, of: { recurrenceId: string; month: string }) {
  await s.setOverride(of.recurrenceId, of.month, { skip: true })
  try { await s.deletePurchase(purchaseId) } catch (e) {
    await s.clearOverride(of.recurrenceId, of.month).catch(() => undefined)
    throw e
  }
}
