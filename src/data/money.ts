import type { SupabaseClient } from '@supabase/supabase-js'
import { addMonths, lastDayOfMonth, monthKey, monthStart } from '../raiz/financeiro/domain/dates'
import { byDueDate, type Account, type AccountBalance, type Card, type Invoice, type InvestmentPosition, type PiggyBalance, type ProjectionMonth, type Purchase, type Transaction } from './moneyTypes'
import { FinanceError, type FinanceService, type NewPurchase, type NewTransaction } from '../raiz/financeiro/service'

/** Categorias sugeridas nos lançamentos. No banco a categoria é texto livre, como no Raiz. */
export const CATEGORIES = ['Mercado', 'Transporte', 'Casa', 'Estudos', 'Saúde', 'Lazer', 'Outros'] as const
export const CATEGORY_COLOR: Record<string, string> = {
  Mercado: 'var(--verde)', Transporte: 'var(--sol)', Casa: 'var(--mar)', Estudos: 'var(--lilas)', Saúde: 'var(--agua)', Lazer: 'var(--rosa)',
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
  /** Categoria de cada parcela que cai na fatura deste mês. */
  installments: { cents: number; category: string }[]
}

/** Parcelas da fatura do mês com a categoria da compra. */
async function monthInstallments(db: SupabaseClient, month: string): Promise<MonthData['installments']> {
  const fail = () => { throw new FinanceError('Não foi possível carregar as parcelas do mês.') }
  const parts = await db.from('fin_installments').select('amount_cents, purchase_id').eq('invoice_month', monthStart(month))
  if (parts.error) return fail()
  const rows = parts.data as { amount_cents: number; purchase_id: string }[]
  const ids = [...new Set(rows.map((r) => r.purchase_id))]
  const categories = new Map<string, string | null>()
  for (let i = 0; i < ids.length; i += 100) {
    const r = await db.from('fin_card_purchases').select('id, category').in('id', ids.slice(i, i + 100))
    if (r.error) return fail()
    for (const p of r.data as { id: string; category: string | null }[]) categories.set(p.id, p.category)
  }
  return rows.map((r) => ({ cents: Number(r.amount_cents), category: categories.get(r.purchase_id) || 'Outros' }))
}

export async function loadMonth(s: FinanceService, db: SupabaseClient, month: string, today: string): Promise<MonthData> {
  const from = monthStart(month)
  const to = lastDayOfMonth(month)
  const [balances, accounts, cards, invoices, piggies, investments, transactions, purchases, installments] = await Promise.all([
    s.balances(today), s.accounts(), s.cards(), s.allInvoices(), s.piggies(today), s.investments(today),
    s.transactions(from, to), s.purchasesBetween(from, to), monthInstallments(db, month),
  ])
  return { month, balances, accounts, cards, invoices, piggies, investments, transactions, purchases, installments }
}

/**
 * Entrou, saiu e para onde foi. Mesma regra de "despesas por banco" do Raiz:
 * despesas efetivadas até hoje + parcelas da fatura do mês. Transferência,
 * pagamento de fatura e cofrinho não são despesa.
 */
export function monthTotals(d: Pick<MonthData, 'transactions' | 'installments'>, today: string) {
  const real = d.transactions.filter((t) => t.status === 'efetivado' && t.occurredOn <= today)
  const inCents = real.filter((t) => t.kind === 'receita').reduce((a, t) => a + t.amountCents, 0)
  const by = new Map<string, number>()
  const add = (c: string | null, cents: number) => { const k = c?.trim() || 'Outros'; by.set(k, (by.get(k) ?? 0) + cents) }
  for (const t of real) if (t.kind === 'despesa') add(t.category, t.amountCents)
  for (const i of d.installments) add(i.category, i.cents)
  const categories = [...by].map(([name, cents]) => ({ name, cents })).sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
  const outCents = categories.reduce((a, c) => a + c.cents, 0)
  return { inCents, outCents, leftCents: inCents - outCents, categories }
}

/** Só entrou, saiu e sobrou do mês atual, para o Início. */
export async function loadTotals(s: FinanceService, db: SupabaseClient, today: string) {
  const month = monthKey(today)
  const [transactions, installments] = await Promise.all([s.transactions(monthStart(month), lastDayOfMonth(month)), monthInstallments(db, month)])
  return monthTotals({ transactions, installments }, today)
}

/** O que falta pagar até o fim do mês escolhido: faturas em aberto e despesas agendadas ou pendentes. */
export function toPay(d: MonthData, today: string) {
  const invoices = d.invoices.filter((i) => i.openCents > 0 && i.month <= monthStart(d.month)).sort(byDueDate)
  const expenses = d.transactions.filter((t) => t.kind === 'despesa' && (t.status === 'pendente' || t.occurredOn > today))
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn))
  return { invoices, expenses }
}
export const savedCents = (p: PiggyBalance[]) => p.filter((x) => !x.archived).reduce((a, x) => a + x.balanceCents, 0)

/** Meses da projeção a partir do próximo. */
export const nextMonths = async (s: FinanceService, today: string): Promise<ProjectionMonth[]> =>
  (await s.projection(monthStart(addMonths(monthKey(today), 1)), 6, today)).months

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
