import type { SupabaseClient } from '@supabase/supabase-js'
import { addMonths, lastDayOfMonth, monthKey, monthStart } from '../raiz/financeiro/domain/dates'
import { overdueInvoices } from '../raiz/financeiro/domain/invoices'
import { type Account, type AccountBalance, type Card, type Invoice, type InvestmentPosition, type PiggyBalance, type ProjectionItem, type Purchase, type Recurrence, type Transaction } from './moneyTypes'
import { FinanceError, type FinanceService, type NewPurchase, type NewTransaction } from '../raiz/financeiro/service'

/** Categorias sugeridas nos lançamentos. No banco a categoria é texto livre, como no Raiz. */
export const CATEGORIES = ['Mercado', 'Transporte', 'Casa', 'Estudos', 'Saúde', 'Lazer', 'Outros'] as const
export const CATEGORY_COLOR: Record<string, string> = {
  Mercado: 'var(--verde)', Transporte: 'var(--sol)', Casa: 'var(--mar)', Estudos: 'var(--lilas)', Saúde: 'var(--agua)', Lazer: 'var(--rosa)',
}

export interface BilledPart {
  cents: number; category: string; purchaseId: string; title: string; cardId: string; boughtOn: string | null; number: number; total: number
  monthly: { recurrenceId: string; month: string } | null
}

export interface MonthData {
  month: string
  balances: AccountBalance[]
  accounts: Account[]
  cards: Card[]
  /** Todas as faturas: o limite usado inclui parcelas futuras. */
  invoices: Invoice[]
  piggies: PiggyBalance[]
  investments: InvestmentPosition[]
  transactions: Transaction[]
  purchases: Purchase[]
  /** O que cai na fatura deste mês, mesmo comprado em outro. */
  installments: BilledPart[]
  /** O que saiu para pagar faturas neste mês, dividido pelas categorias das compras delas. */
  paid: { cents: number; category: string }[]
  /** Previsão do Raiz para o mês (e, no mês atual, também o anterior). */
  planned: ProjectionItem[]
  /** Receitas e despesas em aberto dos meses de `planned`. */
  openTx: Transaction[]
  /** Categorias que a pessoa criou, na ordem alfabética. */
  ownCategories: string[]
  /** Todas, inclusive encerradas. */
  recurrences: Recurrence[]
  /** Compras do mês que vieram de uma compra mensal. */
  monthly: Map<string, { recurrenceId: string; month: string }>
  /** Categoria de cada compra feita no mês. */
  purchaseCategory: Map<string, string>
}

/** Parcelas da fatura do mês com os dados da compra de cada uma. */
async function monthInstallments(db: SupabaseClient, month: string): Promise<MonthData['installments']> {
  const fail = () => { throw new FinanceError('Não foi possível carregar as parcelas do mês.') }
  const parts = await db.from('fin_installments').select('amount_cents, purchase_id, number, installments_total').eq('invoice_month', monthStart(month))
  if (parts.error) return fail()
  const rows = parts.data as { amount_cents: number; purchase_id: string; number: number; installments_total: number }[]
  const ids = [...new Set(rows.map((r) => r.purchase_id))]
  type Bought = { id: string; category: string | null; description: string; purchase_date: string | null; card_id: string; recurrence_id: string | null; recurrence_month: string | null }
  const bought = new Map<string, Bought>()
  for (let i = 0; i < ids.length; i += 100) {
    const r = await db.from('fin_card_purchases').select('id, category, description, purchase_date, card_id, recurrence_id, recurrence_month').in('id', ids.slice(i, i + 100))
    if (r.error) return fail()
    for (const p of r.data as Bought[]) bought.set(p.id, p)
  }
  return rows.map((r) => {
    const p = bought.get(r.purchase_id)
    return {
      cents: Number(r.amount_cents), category: p?.category || 'Outros', purchaseId: r.purchase_id, title: p?.description ?? 'Compra no crédito', cardId: p?.card_id ?? '',
      boughtOn: p?.purchase_date ? String(p.purchase_date).slice(0, 10) : null, number: Number(r.number), total: Number(r.installments_total),
      monthly: p?.recurrence_id ? { recurrenceId: p.recurrence_id, month: monthStart(String(p.recurrence_month)) } : null,
    }
  })
}

/**
 * Faturas pagas no mês. O dinheiro sai quando a fatura é paga, não quando a compra é
 * feita; o pagamento se divide pelas categorias da fatura, sem perder centavo.
 */
async function paidParts(db: SupabaseClient, transactions: Transaction[], known: { month: string; parts: BilledPart[] }, today: string): Promise<MonthData['paid']> {
  const pays = transactions.filter((t) => t.kind === 'pagamento_fatura' && t.status === 'efetivado' && t.occurredOn <= today && t.invoiceMonth)
  const byMonth = new Map([[monthKey(known.month), known.parts]])
  await Promise.all([...new Set(pays.map((t) => monthKey(t.invoiceMonth!)))].filter((m) => !byMonth.has(m)).map(async (m) => { byMonth.set(m, await monthInstallments(db, m)) }))
  return pays.flatMap((t) => {
    const parts = byMonth.get(monthKey(t.invoiceMonth!))!.filter((p) => p.cardId === t.cardId)
    const total = parts.reduce((x, p) => x + p.cents, 0)
    if (!total) return [{ cents: t.amountCents, category: 'Outros' }]
    let [seen, given] = [0, 0]
    return parts.map((p) => {
      seen += p.cents
      const cents = Math.round((t.amountCents * seen) / total) - given
      given += cents
      return { cents, category: p.category }
    })
  })
}

const norm = (c: string) => c.trim().replace(/\s+/g, ' ')
const sameName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0
/** Nome digitado -> a categoria que já existe com esse nome, ou a nova. Vazio vira Outros. */
export const categoryNamed = (text: string, own: string[]) => { const n = norm(text); return n ? [...CATEGORIES, ...own].find((c) => sameName(c, n)) ?? n : 'Outros' }

/** Não há lista à parte: a categoria existe enquanto algum lançamento a usa, aqui ou no Raiz. */
async function ownCategories(db: SupabaseClient): Promise<string[]> {
  const parts = await Promise.all(['fin_transactions', 'fin_card_purchases', 'fin_recurrences'].map((t) => db.from(t).select('category').order('created_at', { ascending: false }).limit(1000)))
  const found: string[] = []
  for (const p of parts) {
    if (p.error) throw new FinanceError('Não foi possível carregar as categorias.')
    for (const { category } of p.data as { category: string | null }[]) {
      const c = norm(category ?? '')
      if (c && ![...CATEGORIES, ...found].some((x) => sameName(x, c))) found.push(c)
    }
  }
  return found.sort((a, b) => a.localeCompare(b, 'pt-BR'))
}

/** O que a lista de compras do Raiz não traz: a categoria e a recorrência de cada uma. */
async function purchaseExtras(db: SupabaseClient, from: string, to: string): Promise<Pick<MonthData, 'monthly' | 'purchaseCategory'>> {
  const r = await db.from('fin_card_purchases').select('id, category, recurrence_id, recurrence_month').gte('purchase_date', from).lte('purchase_date', to)
  if (r.error) throw new FinanceError('Não foi possível carregar as compras mensais.')
  const rows = r.data as { id: string; category: string | null; recurrence_id: string | null; recurrence_month: string | null }[]
  return {
    monthly: new Map(rows.filter((x) => x.recurrence_id).map((x) => [x.id, { recurrenceId: x.recurrence_id!, month: monthStart(String(x.recurrence_month)) }])),
    purchaseCategory: new Map(rows.map((x) => [x.id, x.category?.trim() || 'Outros'])),
  }
}

export async function loadMonth(s: FinanceService, db: SupabaseClient, month: string, today: string): Promise<MonthData> {
  const from = monthStart(month)
  const to = lastDayOfMonth(month)
  // no mês atual, o que ficou para trás no mês passado também espera confirmação
  const first = month === monthKey(today) ? monthStart(addMonths(month, -1)) : from
  const [balances, accounts, cards, invoices, piggies, investments, transactions, purchases, installments, recurrences, extras, own, projection, nearby] = await Promise.all([
    s.balances(today), s.accounts(), s.cards(), s.allInvoices(), s.piggies(today), s.investments(today),
    s.transactions(from, to), s.purchasesBetween(from, to), monthInstallments(db, month),
    s.recurrences(), purchaseExtras(db, from, to), ownCategories(db),
    s.projection(first, first === from ? 1 : 2, today), s.transactions(first, to),
  ])
  const paid = await paidParts(db, transactions, { month, parts: installments }, today)
  return { paid, planned: projection.items, openTx: nearby.filter((t) => (t.kind === 'receita' || t.kind === 'despesa') && isOpen(t, today)), recurrences, ...extras, ownCategories: own, month, balances, accounts, cards, invoices, piggies, investments, transactions, purchases, installments }
}

/**
 * Entrou, saiu e para onde foi, só com o que já aconteceu: despesas realizadas e
 * faturas pagas no mês. Compra no crédito conta quando a fatura é paga.
 * Transferência e cofrinho não são despesa.
 */
export function monthTotals(d: Pick<MonthData, 'transactions' | 'paid'>, today: string) {
  const real = d.transactions.filter((t) => t.status === 'efetivado' && t.occurredOn <= today)
  const inCents = real.filter((t) => t.kind === 'receita').reduce((a, t) => a + t.amountCents, 0)
  const by = new Map<string, number>()
  const add = (c: string | null, cents: number) => { const k = c?.trim() || 'Outros'; by.set(k, (by.get(k) ?? 0) + cents) }
  for (const t of real) if (t.kind === 'despesa') add(t.category, t.amountCents)
  for (const p of d.paid) add(p.category, p.cents)
  const categories = [...by].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
  const outCents = categories.reduce((a, c) => a + c.cents, 0)
  return { inCents, outCents, leftCents: inCents - outCents, categories }
}

/** O que não pode passar despercebido: conta no vermelho e fatura vencida em aberto. */
export function moneyAlerts(balances: AccountBalance[], invoices: Invoice[], today: string) {
  return { negative: balances.filter((b) => !b.archived && b.availableCents < 0), late: overdueInvoices(invoices, today) }
}
export type MoneyAlerts = ReturnType<typeof moneyAlerts>

/** Dinheiro que está nas contas, já sem o que as reservas guardam dentro delas. */
export const cashCents = (balances: AccountBalance[]) => balances.filter((b) => !b.archived).reduce((x, b) => x + b.availableCents, 0)

/** Entrou, saiu e saldo de hoje, para o Início. */
export async function loadTotals(s: FinanceService, db: SupabaseClient, today: string) {
  const month = monthKey(today)
  const [transactions, installments, balances, invoices] = await Promise.all([s.transactions(monthStart(month), lastDayOfMonth(month)), monthInstallments(db, month), s.balances(today), s.allInvoices()])
  const paid = await paidParts(db, transactions, { month, parts: installments }, today)
  return { ...monthTotals({ transactions, paid }, today), alerts: moneyAlerts(balances, invoices, today), cash: cashCents(balances) }
}

/** Dia em que vence a fatura do mês informado (dia 31 vira o último dia do mês). */
export const invoiceDue = (dueDay: number, month: string) => {
  const last = lastDayOfMonth(month.slice(0, 7))
  return `${month.slice(0, 7)}-${String(Math.min(dueDay, Number(last.slice(8)))).padStart(2, '0')}`
}

/** Ainda não aconteceu: marcado como pendente ou com data futura. */
export const isOpen = (t: Pick<Transaction, 'status' | 'occurredOn'>, today: string) => t.status === 'pendente' || t.occurredOn > today

/** Marca como paga ou recebida. Se a data ainda não chegou, passa a valer hoje. */
export async function settle(s: FinanceService, t: Transaction, today: string) {
  if (t.occurredOn > today) await s.updateTransaction(t.id, { description: t.description, amountCents: t.amountCents, occurredOn: today })
  if (t.status === 'pendente') await s.setTransactionStatus(t.id, 'efetivado')
}

export const savedCents = (p: PiggyBalance[]) => p.filter((x) => !x.archived).reduce((a, x) => a + x.balanceCents, 0)

/**
 * Meses da projeção a partir do próximo, com os itens que formam cada número. Conta só o que
 * falta: o que já foi pago ou recebido adiantado já mexeu no saldo de hoje.
 */
export async function nextMonths(s: FinanceService, today: string) {
  const { months, items } = await s.projection(monthStart(addMonths(monthKey(today), 1)), 6, today)
  return {
    items,
    months: months.map((m) => {
      const open = (kind: ProjectionItem['kind']) => items.filter((i) => i.month === m.month && i.counts && i.kind === kind).reduce((x, i) => x + (i.openCents ?? i.amountCents), 0)
      const [incomeCents, commitmentsCents, plannedSavingCents] = [open('receita'), open('despesa'), open('aporte')]
      return { ...m, incomeCents, commitmentsCents, plannedSavingCents, surplusBeforeCents: incomeCents - commitmentsCents, surplusAfterCents: incomeCents - commitmentsCents - plannedSavingCents }
    }),
  }
}

/**
 * Grava uma vez só. O id nasce antes do envio; se a resposta se perder, confere
 * no banco pelo id antes de dizer que falhou, e reenviar com o mesmo id não duplica.
 */
export async function saveOnce(s: FinanceService, id: string, entry: { tx: NewTransaction } | { purchase: NewPurchase }): Promise<void> {
  try {
    if ('tx' in entry) await s.createTransaction({ ...entry.tx, id })
    else await s.registerPurchase({ ...entry.purchase, id })
  } catch (e) {
    const found = await ('tx' in entry ? s.transactionById(id) : s.purchaseById(id)).catch(() => null)
    if (!found) throw e
  }
}
