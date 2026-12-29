import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { AppError } from '../../lib/errors'
import type {
  Account,
  AccountBalance,
  AccountInput,
  AccountUsage,
  Card,
  CardInput,
  CardUsage,
  ExpenseByBank,
  Invoice,
  InvestmentPosition,
  PiggyBalance,
  ProjectionItem,
  ProjectionMonth,
  Purchase,
  Recurrence,
  RecurrenceOverride,
  Transaction,
  TxKind,
  TxStatus,
} from './domain/types'

/** Erro com mensagem pronta para a tela. */
export class FinanceError extends AppError {
  constructor(message: string) {
    super(message)
    this.name = 'FinanceError'
  }
}

/**
 * Mensagem de falha sem causa conhecida (ex.: a conexão caiu). Nesse caso não
 * dá para saber se o banco gravou: quem grava confere antes de tentar de novo.
 */
export const UNKNOWN_FAILURE = 'Não foi possível concluir. Tente novamente.'

const MESSAGES: Record<string, string> = {
  pagamento_maior_que_fatura: 'O pagamento é maior que o valor em aberto da fatura.',
  resgate_maior_que_saldo: 'O resgate é maior que o saldo do cofrinho.',
  cofrinho_de_outra_conta: 'Este cofrinho é uma reserva de outra conta. Use a conta dele.',
  informe_mes_da_fatura: 'Informe o mês da fatura da próxima parcela.',
  informe_total_ou_parcela: 'Informe o valor total (compra nova) ou o valor da parcela (parcelas restantes).',
  parcelas_invalidas: 'Use de 1 a 48 parcelas.',
  parcela_inicial_invalida: 'A próxima parcela precisa estar entre 1 e o total de parcelas.',
  valor_total_invalido: 'Valor total inválido para esse número de parcelas.',
  valor_parcela_invalido: 'Informe um valor de parcela maior que zero.',
  recorrencia_tipo: 'O lançamento precisa ser do mesmo tipo da recorrência.',
  recorrencia_de_outro_cartao: 'Esta recorrência é de outro cartão.',
  cartao_nao_encontrado: 'Cartão não encontrado.',
  conta_com_historico: 'Esta conta tem lançamentos, cofrinhos ou recorrências e não pode ser excluída.',
  conta_nao_encontrada: 'Conta não encontrada.',
  cartao_sem_credito: 'Este cartão é somente débito: não recebe compras no crédito, faturas nem assinaturas.',
  cartao_com_historico_credito: 'Este cartão tem compras, faturas, pagamentos ou recorrências no crédito e precisa manter a função crédito.',
  fin_cards_um_credito_por_conta: 'Esta conta já tem um cartão de crédito. Cada conta tem um cartão: edite o atual.',
  edicao_restrita: 'Este lançamento não pode ter valor, data ou tipo alterados. Exclua e lance de novo.',
  exclusao_deixa_fatura_paga_a_mais:
    'A fatura desta compra já tem pagamento maior que o total que sobraria sem ela. Exclua ou reduza o pagamento da fatura antes de excluir a compra.',
  escolha_a_conta: 'Escolha para qual conta o dinheiro volta.',
  reserva_nao_encontrada: 'Esta reserva já foi excluída.',
  reserva_excluida: 'Este lançamento é de uma reserva excluída. Ele fica no histórico para o saldo continuar certo.',
  exclusao_deixa_cofrinho_negativo: 'O cofrinho ficaria negativo: esse valor já foi resgatado. Exclua o resgate antes.',
}

export function mapFinanceError(error: Pick<PostgrestError, 'code' | 'message'>, context = ''): FinanceError {
  for (const [code, message] of Object.entries(MESSAGES)) {
    if (error.message.includes(code)) return new FinanceError(message)
  }
  // função ou coluna que ainda não existe no Supabase: falta aplicar migração
  if (error.code === 'PGRST202' || error.code === 'PGRST204' || error.code === '42883' || error.code === '42703') {
    return new FinanceError('O banco ainda não tem esta função. Aplique as migrações pendentes (npx supabase db push --remote) e tente de novo.')
  }
  if (error.code === '23505') {
    return new FinanceError(context === 'ocorrencia' ? 'Esta ocorrência já foi registrada.' : 'Já existe um registro com esse nome.')
  }
  if (error.code === '23503') {
    return new FinanceError(
      context === 'excluir-cartao'
        ? 'Este cartão tem compras, faturas, pagamentos ou recorrências e não pode ser excluído: o histórico depende dele.'
        : context === 'excluir'
        ? 'Este registro está em uso por lançamentos. Arquive em vez de excluir.'
        : 'Conta, cartão ou cofrinho não encontrado.',
    )
  }
  if (error.code === '23514' || error.code === '22023') return new FinanceError('Valor ou dado inválido.')
  return new FinanceError(UNKNOWN_FAILURE)
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>

const num = (v: unknown) => Number(v ?? 0)
const iso = (v: unknown) => (v == null ? null : String(v).slice(0, 10))

const toAccount = (r: Row): Account => ({
  id: r.id,
  name: r.name,
  bank: r.bank,
  initialBalanceCents: num(r.initial_balance_cents),
  referenceDate: iso(r.reference_date)!,
  archived: r.archived,
})

const ALL_FROM = '2000-01-01'
const ALL_TO = '2100-12-01'
const PURCHASE_COLUMNS = 'id, card_id, description, purchase_date, installments_total, fin_installments(number, amount_cents, invoice_month)'

const toPurchase = (r: Row): Purchase => ({
  id: r.id,
  cardId: r.card_id,
  description: r.description,
  purchaseDate: iso(r.purchase_date),
  installmentsTotal: r.installments_total,
  installments: ((r.fin_installments ?? []) as Row[])
    .map((i) => ({ number: i.number, amountCents: num(i.amount_cents), invoiceMonth: iso(i.invoice_month)! }))
    .sort((a, b) => a.number - b.number),
})

const toCard = (r: Row): Card => ({
  id: r.id,
  name: r.name,
  bank: r.bank,
  // antes da migração financeiro_cartoes_debito todo cartão era de crédito
  hasCredit: r.has_credit !== false,
  closingDay: r.closing_day ?? null,
  dueDay: r.due_day ?? null,
  limitCents: r.limit_cents == null ? null : num(r.limit_cents),
  accountId: r.account_id ?? null,
  paymentAccountId: r.payment_account_id,
  archived: r.archived,
})

const accountRow = (input: AccountInput) => ({
  name: input.name.trim(),
  bank: input.bank.trim(),
  initial_balance_cents: input.initialBalanceCents,
  reference_date: input.referenceDate,
})

/** Cartão somente débito não guarda limite, fechamento nem vencimento. */
const cardRow = (input: CardInput) => ({
  name: input.name.trim(),
  bank: input.bank.trim(),
  account_id: input.accountId,
  has_credit: input.hasCredit,
  closing_day: input.hasCredit ? input.closingDay : null,
  due_day: input.hasCredit ? input.dueDay : null,
  limit_cents: input.hasCredit ? input.limitCents : null,
  payment_account_id: input.hasCredit ? input.paymentAccountId : null,
})

const toTx = (r: Row): Transaction => ({
  id: r.id,
  kind: r.kind,
  accountId: r.account_id,
  toAccountId: r.to_account_id,
  cardId: r.card_id,
  invoiceMonth: iso(r.invoice_month),
  piggyBankId: r.piggy_bank_id,
  investmentId: r.investment_id,
  amountCents: num(r.amount_cents),
  occurredOn: iso(r.occurred_on)!,
  status: r.status,
  description: r.description,
  category: r.category,
  recurrenceId: r.recurrence_id,
  recurrenceMonth: iso(r.recurrence_month),
  source: r.source ?? 'manual',
})

const toRecurrence = (r: Row): Recurrence => ({
  id: r.id,
  kind: r.kind,
  description: r.description,
  category: r.category,
  amountCents: num(r.amount_cents),
  dayOfMonth: r.day_of_month,
  startMonth: iso(r.start_month)!,
  endMonth: iso(r.end_month),
  accountId: r.account_id,
  cardId: r.card_id,
  isEstimate: r.is_estimate,
  archived: r.archived,
})

export interface NewTransaction {
  /**
   * Id escolhido por quem grava (opcional). O terminal usa para conferir, depois
   * de uma falha de conexão, se o lançamento chegou ao banco — e um reenvio com
   * o mesmo id é recusado pela chave primária (nunca duplica).
   */
  id?: string
  kind: TxKind
  accountId: string
  amountCents: number
  occurredOn: string
  status?: TxStatus
  description?: string | null
  category?: string | null
  toAccountId?: string
  cardId?: string
  invoiceMonth?: string
  piggyBankId?: string
  investmentId?: string
  recurrenceId?: string
  recurrenceMonth?: string
}

export interface NewPurchase {
  /** Id escolhido por quem grava (opcional): conferência depois de falha e sem duplicar. */
  id?: string
  cardId: string
  description: string
  installmentsTotal: number
  category?: string | null
  /** Compra nova */
  totalCents?: number
  purchaseDate?: string
  /** Parcelas restantes de compra em andamento */
  installmentCents?: number
  firstNumber?: number
  firstInvoiceMonth?: string
  recurrenceId?: string
  recurrenceMonth?: string
}

/**
 * Acesso ao Financeiro. Os cálculos (saldos, faturas, despesas por banco,
 * projeção) são funções SQL da migração; aqui só há leitura, gravação e
 * tradução de erros.
 */
export class FinanceService {
  private readonly client: SupabaseClient
  private listeners = new Set<() => void>()

  constructor(client: SupabaseClient) {
    this.client = client
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit() {
    for (const l of this.listeners) l()
  }

  private async rows(promise: PromiseLike<{ data: unknown; error: PostgrestError | null }>, context = ''): Promise<Row[]> {
    const { data, error } = await promise
    if (error) throw mapFinanceError(error, context)
    return (data ?? []) as Row[]
  }

  private async write<T>(promise: PromiseLike<{ data: unknown; error: PostgrestError | null }>, context = ''): Promise<T> {
    const { data, error } = await promise
    if (error) throw mapFinanceError(error, context)
    this.emit()
    return data as T
  }

  // ------------------------------------------------------------ cálculos

  async balances(today: string): Promise<AccountBalance[]> {
    const rows = await this.rows(this.client.rpc('fin_account_balances', { p_today: today }))
    return rows
      .map((r) => ({
        accountId: r.account_id,
        name: r.name,
        bank: r.bank,
        archived: r.archived,
        referenceDate: iso(r.reference_date)!,
        grossCents: num(r.saldo_bruto_cents),
        reservedCents: num(r.reservado_cents),
        availableCents: num(r.disponivel_cents),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }

  async expensesByBank(month: string, today: string): Promise<ExpenseByBank[]> {
    const rows = await this.rows(this.client.rpc('fin_expenses_by_bank', { p_month: month, p_today: today }))
    return rows.map((r) => ({
      bank: r.bank,
      count: num(r.expense_count),
      totalCents: num(r.total_cents),
      scheduledCount: num(r.scheduled_count),
      scheduledCents: num(r.scheduled_cents),
    }))
  }

  async invoices(from: string, to: string): Promise<Invoice[]> {
    const rows = await this.rows(this.client.rpc('fin_invoices', { p_from: from, p_to: to }))
    return rows.map((r) => ({
      cardId: r.card_id,
      cardName: r.card_name,
      bank: r.bank,
      month: iso(r.invoice_month)!,
      closingDate: iso(r.closing_date)!,
      dueDate: iso(r.due_date)!,
      totalCents: num(r.total_cents),
      paidCents: num(r.paid_cents),
      openCents: num(r.open_cents),
      installmentsCount: num(r.installments_count),
    }))
  }

  async piggies(today: string): Promise<PiggyBalance[]> {
    const [rows, gone] = await Promise.all([
      this.rows(this.client.rpc('fin_piggy_balances', { p_today: today })),
      this.rows(this.client.from('fin_piggy_banks').select('id').not('deleted_at', 'is', null)),
    ])
    const deleted = new Set(gone.map((r) => r.id))
    return rows
      .map((r) => ({
        id: r.piggy_bank_id,
        name: r.name,
        accountId: r.account_id,
        goalCents: r.goal_cents == null ? null : num(r.goal_cents),
        goalDate: iso(r.goal_date),
        monthlyPlanCents: num(r.monthly_plan_cents),
        archived: r.archived,
        deleted: deleted.has(r.piggy_bank_id),
        balanceCents: num(r.balance_cents),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }

  async investments(today: string): Promise<InvestmentPosition[]> {
    const rows = await this.rows(this.client.rpc('fin_investment_positions', { p_today: today }))
    return rows
      .map((r) => ({
        id: r.investment_id,
        name: r.name,
        institution: r.institution,
        archived: r.archived,
        lastValueDate: iso(r.last_value_date),
        lastValueCents: r.last_value_cents == null ? null : num(r.last_value_cents),
        currentValueCents: num(r.current_value_cents),
        netContributedCents: num(r.net_contributed_cents),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }

  async projection(from: string, months: number, today: string): Promise<{ months: ProjectionMonth[]; items: ProjectionItem[] }> {
    const args = { p_from: from, p_months: months, p_today: today }
    const [summary, items] = await Promise.all([
      this.rows(this.client.rpc('fin_projection_summary', args)),
      this.rows(this.client.rpc('fin_projection_items', args)),
    ])
    return {
      months: summary.map((r) => ({
        month: iso(r.month)!,
        incomeCents: num(r.income_cents),
        commitmentsCents: num(r.commitments_cents),
        paidCents: num(r.paid_cents),
        openCents: num(r.open_cents),
        surplusBeforeCents: num(r.surplus_before_cents),
        plannedSavingCents: num(r.planned_saving_cents),
        surplusAfterCents: num(r.surplus_after_cents),
        estimatedCents: num(r.estimated_cents),
        scheduledCents: num(r.scheduled_cents),
        ending: r.ending,
      })),
      items: items.map((r) => ({
        month: iso(r.month)!,
        kind: r.kind,
        source: r.source,
        sourceId: r.source_id,
        description: r.description,
        amountCents: num(r.amount_cents),
        paidCents: r.paid_cents == null ? null : num(r.paid_cents),
        openCents: r.open_cents == null ? null : num(r.open_cents),
        status: r.status,
        isLast: r.is_last,
        detail: r.detail,
        invoiceKey: r.invoice_key,
        counts: r.counts,
        occurrenceMonth: iso(r.occurrence_month),
      })),
    }
  }

  // ----------------------------------------------------------- cadastros

  async accounts(): Promise<Account[]> {
    const rows = await this.rows(this.client.from('fin_accounts').select('*').order('name'))
    return rows.map(toAccount)
  }

  /** Cria a conta e devolve o id (para já cadastrar o cartão dela). */
  async createAccount(input: AccountInput): Promise<string> {
    const row = await this.write<{ id: string }>(this.client.from('fin_accounts').insert(accountRow(input)).select('id').single())
    return row.id
  }

  /** Edita nome, banco, saldo inicial e data de referência (o saldo de hoje é recalculado pelas funções). */
  updateAccount(id: string, input: AccountInput) {
    return this.write(this.client.from('fin_accounts').update(accountRow(input)).eq('id', id))
  }

  /** Lançamentos (origem ou destino), cofrinhos, recorrências e cartões ligados à conta. */
  async accountUsage(id: string): Promise<AccountUsage> {
    const count = async (table: string, filter: (q: any) => any) => {
      const { count: n, error } = await filter(this.client.from(table).select('id', { count: 'exact', head: true }))
      if (error) throw mapFinanceError(error)
      return (n as number | null) ?? 0
    }
    const [transactions, piggies, recurrences, cards, ownedCards] = await Promise.all([
      count('fin_transactions', (q) => q.or(`account_id.eq.${id},to_account_id.eq.${id}`)),
      count('fin_piggy_banks', (q) => q.eq('account_id', id)),
      count('fin_recurrences', (q) => q.eq('account_id', id)),
      count('fin_cards', (q) => q.eq('payment_account_id', id)),
      count('fin_cards', (q) => q.eq('account_id', id)),
    ])
    return { transactions, piggies, recurrences, cards, ownedCards }
  }

  /** Exclui uma conta sem histórico. Os cartões dela continuam (sem conta) e os que a tinham como pagadora ficam sem sugestão — uma operação no banco. */
  deleteAccount(id: string) {
    return this.write(this.client.rpc('fin_delete_account', { p_account_id: id }), 'excluir')
  }

  setAccountArchived(id: string, archived: boolean) {
    return this.write(this.client.from('fin_accounts').update({ archived }).eq('id', id))
  }

  async cards(): Promise<Card[]> {
    const rows = await this.rows(this.client.from('fin_cards').select('*').order('name'))
    return rows.map(toCard)
  }

  createCard(input: CardInput) {
    return this.write(this.client.from('fin_cards').insert(cardRow(input)))
  }

  /**
   * Edita os dados do cartão. Fechamento e vencimento valem para as próximas
   * compras; parcelas já lançadas ficam nas faturas em que estão. O banco não
   * deixa um cartão com histórico de crédito virar "somente débito".
   */
  updateCard(id: string, input: CardInput) {
    return this.write(this.client.from('fin_cards').update(cardRow(input)).eq('id', id))
  }

  /** Compras, pagamentos de fatura e recorrências ligados ao cartão. */
  async cardUsage(id: string): Promise<CardUsage> {
    const count = async (table: string) => {
      const { count: n, error } = await this.client.from(table).select('id', { count: 'exact', head: true }).eq('card_id', id)
      if (error) throw mapFinanceError(error)
      return n ?? 0
    }
    const [purchases, payments, recurrences] = await Promise.all([count('fin_card_purchases'), count('fin_transactions'), count('fin_recurrences')])
    return { purchases, payments, recurrences }
  }

  /** Exclui um cartão sem histórico. Com registros dependentes o banco recusa (o histórico fica preservado). */
  deleteCard(id: string) {
    return this.write(this.client.from('fin_cards').delete().eq('id', id), 'excluir-cartao')
  }

  /** Associa um cartão (por exemplo, um antigo ainda sem conta) à conta dona; o banco do cartão passa a ser o da conta. */
  assignCardAccount(cardId: string, account: { id: string; bank: string }) {
    return this.write(this.client.from('fin_cards').update({ account_id: account.id, bank: account.bank }).eq('id', cardId))
  }

  /** Vincula (ou desvincula, com null) a conta pagadora padrão do cartão. */
  linkCard(cardId: string, accountId: string | null) {
    return this.write(this.client.from('fin_cards').update({ payment_account_id: accountId }).eq('id', cardId))
  }

  async transactions(fromDate: string, toDate: string): Promise<Transaction[]> {
    const rows = await this.rows(
      this.client
        .from('fin_transactions')
        .select('*')
        .gte('occurred_on', fromDate)
        .lte('occurred_on', toDate)
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false }),
    )
    return rows.map(toTx)
  }

  /** Um lançamento pelo id (null se não existe ou não é desta conta). */
  async transactionById(id: string): Promise<Transaction | null> {
    const rows = await this.rows(this.client.from('fin_transactions').select('*').eq('id', id).limit(1))
    return rows.length ? toTx(rows[0]) : null
  }

  createTransaction(t: NewTransaction) {
    return this.write(
      this.client.from('fin_transactions').insert({
        ...(t.id ? { id: t.id } : {}),
        kind: t.kind,
        account_id: t.accountId,
        amount_cents: t.amountCents,
        occurred_on: t.occurredOn,
        status: t.status ?? 'efetivado',
        description: t.description?.trim() || null,
        category: t.category?.trim() || null,
        to_account_id: t.toAccountId ?? null,
        card_id: t.cardId ?? null,
        invoice_month: t.invoiceMonth ?? null,
        piggy_bank_id: t.piggyBankId ?? null,
        investment_id: t.investmentId ?? null,
        recurrence_id: t.recurrenceId ?? null,
        recurrence_month: t.recurrenceMonth ?? null,
      }),
      t.recurrenceId ? 'ocorrencia' : '',
    )
  }

  /** Edição de receita/despesa manual: descrição, valor e data. O banco recusa os demais casos. */
  updateTransaction(id: string, patch: { description: string | null; amountCents: number; occurredOn: string }) {
    return this.write(
      this.client
        .from('fin_transactions')
        .update({ description: patch.description?.trim() || null, amount_cents: patch.amountCents, occurred_on: patch.occurredOn })
        .eq('id', id),
    )
  }

  setTransactionStatus(id: string, status: TxStatus) {
    return this.write(this.client.from('fin_transactions').update({ status }).eq('id', id))
  }

  deleteTransaction(id: string) {
    return this.write(this.client.from('fin_transactions').delete().eq('id', id), 'excluir')
  }

  registerPurchase(p: NewPurchase) {
    return this.write<string>(
      this.client.rpc('fin_register_card_purchase', {
        p_card_id: p.cardId,
        p_description: p.description.trim(),
        p_installments_total: p.installmentsTotal,
        p_total_cents: p.totalCents ?? null,
        p_installment_cents: p.installmentCents ?? null,
        p_purchase_date: p.purchaseDate ?? null,
        p_first_number: p.firstNumber ?? 1,
        p_first_invoice_month: p.firstInvoiceMonth ?? null,
        p_category: p.category ?? null,
        p_recurrence_id: p.recurrenceId ?? null,
        p_recurrence_month: p.recurrenceMonth ?? null,
        // só quando pedido: a tela continua funcionando antes da migração que criou p_id
        ...(p.id ? { p_id: p.id } : {}),
      }),
      p.recurrenceId ? 'ocorrencia' : '',
    )
  }

  /** Todas as faturas (com ou sem parcelas) — base do limite estimado. */
  allInvoices(): Promise<Invoice[]> {
    return this.invoices(ALL_FROM, ALL_TO)
  }

  async purchases(cardId: string): Promise<Purchase[]> {
    const rows = await this.rows(
      this.client
        .from('fin_card_purchases')
        .select(PURCHASE_COLUMNS)
        .eq('card_id', cardId)
        .order('purchase_date', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false }),
    )
    return rows.map(toPurchase)
  }

  /** Compras no crédito pela data da compra (aparecem uma vez em Lançamentos). */
  async purchasesBetween(fromDate: string, toDate: string): Promise<Purchase[]> {
    const rows = await this.rows(
      this.client
        .from('fin_card_purchases')
        .select(PURCHASE_COLUMNS)
        .gte('purchase_date', fromDate)
        .lte('purchase_date', toDate)
        .order('purchase_date', { ascending: false })
        .order('created_at', { ascending: false }),
    )
    return rows.map(toPurchase)
  }

  /** Uma compra no crédito pelo id, com as parcelas (null se não existe ou não é desta conta). */
  async purchaseById(id: string): Promise<Purchase | null> {
    const rows = await this.rows(this.client.from('fin_card_purchases').select(PURCHASE_COLUMNS).eq('id', id).limit(1))
    return rows.length ? toPurchase(rows[0]) : null
  }

  deletePurchase(id: string) {
    return this.write(this.client.from('fin_card_purchases').delete().eq('id', id), 'excluir')
  }

  async recurrences(): Promise<Recurrence[]> {
    const rows = await this.rows(this.client.from('fin_recurrences').select('*').order('description'))
    return rows.map(toRecurrence)
  }

  createRecurrence(r: Omit<Recurrence, 'id' | 'archived'>) {
    return this.write(
      this.client.from('fin_recurrences').insert({
        kind: r.kind,
        description: r.description.trim(),
        category: r.category,
        amount_cents: r.amountCents,
        day_of_month: r.dayOfMonth,
        start_month: r.startMonth,
        end_month: r.endMonth,
        account_id: r.accountId,
        card_id: r.cardId,
        is_estimate: r.isEstimate,
      }),
    )
  }

  setRecurrenceArchived(id: string, archived: boolean) {
    return this.write(this.client.from('fin_recurrences').update({ archived }).eq('id', id))
  }

  async overrides(): Promise<RecurrenceOverride[]> {
    const rows = await this.rows(this.client.from('fin_recurrence_overrides').select('*').order('month'))
    return rows.map((r) => ({
      id: r.id,
      recurrenceId: r.recurrence_id,
      month: iso(r.month)!,
      amountCents: r.amount_cents == null ? null : num(r.amount_cents),
      skip: r.skip,
    }))
  }

  /** Ajusta UMA ocorrência (valor ou pular), sem mudar as outras. */
  setOverride(recurrenceId: string, month: string, change: { amountCents: number } | { skip: true }) {
    return this.write(
      this.client.from('fin_recurrence_overrides').upsert(
        {
          recurrence_id: recurrenceId,
          month,
          amount_cents: 'skip' in change ? null : change.amountCents,
          skip: 'skip' in change,
        },
        { onConflict: 'recurrence_id,month' },
      ),
    )
  }

  clearOverride(recurrenceId: string, month: string) {
    return this.write(
      this.client.from('fin_recurrence_overrides').delete().eq('recurrence_id', recurrenceId).eq('month', month),
    )
  }

  /**
   * Registra a ocorrência de uma recorrência (mês da COBRANÇA = `month`):
   * lançamento na conta, ou compra 1x no cartão com a data real da cobrança
   * na fatura escolhida (`invoiceMonth`). Substitui a ocorrência projetada.
   */
  registerOccurrence(
    rec: Recurrence,
    month: string,
    amountCents: number,
    occurredOn: string,
    opts: { accountId?: string; invoiceMonth?: string; id?: string } = {},
  ) {
    if (rec.cardId) {
      if (!opts.invoiceMonth) return Promise.reject(new FinanceError('Escolha a fatura da cobrança.'))
      return this.registerPurchase({
        id: opts.id,
        cardId: rec.cardId,
        description: rec.description,
        installmentsTotal: 1,
        installmentCents: amountCents,
        firstInvoiceMonth: opts.invoiceMonth,
        purchaseDate: occurredOn,
        recurrenceId: rec.id,
        recurrenceMonth: month,
      })
    }
    const accountId = opts.accountId
    const account = accountId ?? rec.accountId
    if (!account) return Promise.reject(new FinanceError('Escolha a conta do lançamento.'))
    return this.createTransaction({
      id: opts.id,
      kind: rec.kind,
      accountId: account,
      amountCents,
      occurredOn,
      description: rec.description,
      category: rec.category,
      recurrenceId: rec.id,
      recurrenceMonth: month,
    })
  }

  createPiggy(p: { name: string; accountId: string | null; goalCents: number | null; goalDate: string | null; monthlyPlanCents: number; initialBalanceCents: number; referenceDate: string }) {
    return this.write(
      this.client.from('fin_piggy_banks').insert({
        name: p.name.trim(),
        account_id: p.accountId,
        goal_cents: p.goalCents,
        goal_date: p.goalDate,
        monthly_plan_cents: p.monthlyPlanCents,
        initial_balance_cents: p.initialBalanceCents,
        reference_date: p.referenceDate,
      }),
    )
  }

  updatePiggyPlan(id: string, patch: { goalCents: number | null; goalDate: string | null; monthlyPlanCents: number }) {
    return this.write(
      this.client
        .from('fin_piggy_banks')
        .update({ goal_cents: patch.goalCents, goal_date: patch.goalDate, monthly_plan_cents: patch.monthlyPlanCents })
        .eq('id', id),
    )
  }

  setPiggyArchived(id: string, archived: boolean) {
    return this.write(this.client.from('fin_piggy_banks').update({ archived }).eq('id', id))
  }

  /** Conta de onde saiu o último valor guardado: a sugestão para devolver o dinheiro. */
  async piggyOrigin(id: string): Promise<string | null> {
    const rows = await this.rows(this.client.from('fin_transactions').select('account_id').eq('piggy_bank_id', id).eq('kind', 'guardar').order('occurred_on', { ascending: false }).limit(1))
    return rows[0]?.account_id ?? null
  }

  /** Exclui a reserva e devolve o que há nela: para a conta em que ela fica ou, se fica fora das contas, para `accountId`. */
  deletePiggy(id: string, accountId: string | null, today: string) {
    return this.write(this.client.rpc('fin_delete_piggy', { p_piggy_id: id, p_account_id: accountId, p_today: today }), 'excluir')
  }

  async createInvestment(i: { name: string; institution: string | null; valueCents: number | null; valueDate: string }) {
    const { data, error } = await this.client
      .from('fin_investments')
      .insert({ name: i.name.trim(), institution: i.institution?.trim() || null })
      .select('id')
      .single()
    if (error) throw mapFinanceError(error)
    if (i.valueCents != null) {
      const { error: e2 } = await this.client
        .from('fin_investment_values')
        .insert({ investment_id: (data as Row).id, value_date: i.valueDate, value_cents: i.valueCents })
      if (e2) throw mapFinanceError(e2)
    }
    this.emit()
  }

  setInvestmentValue(investmentId: string, valueDate: string, valueCents: number) {
    return this.write(
      this.client
        .from('fin_investment_values')
        .upsert({ investment_id: investmentId, value_date: valueDate, value_cents: valueCents }, { onConflict: 'investment_id,value_date' }),
    )
  }

  setInvestmentArchived(id: string, archived: boolean) {
    return this.write(this.client.from('fin_investments').update({ archived }).eq('id', id))
  }
}
