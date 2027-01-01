export type TxKind =
  | 'receita'
  | 'despesa'
  | 'transferencia'
  | 'pagamento_fatura'
  | 'guardar'
  | 'resgatar'
  | 'aportar'
  | 'resgatar_investimento'

export type TxStatus = 'efetivado' | 'pendente'

export const TX_LABEL: Record<TxKind, string> = {
  receita: 'Receita',
  despesa: 'Despesa',
  transferencia: 'Transferência',
  pagamento_fatura: 'Pagamento de fatura',
  guardar: 'Guardar no cofrinho',
  resgatar: 'Resgate do cofrinho',
  aportar: 'Aporte em investimento',
  resgatar_investimento: 'Resgate de investimento',
}

/** Sinal do valor para a conta movimentada (account_id). */
export function txSign(kind: TxKind): 1 | -1 {
  return kind === 'receita' || kind === 'resgatar' || kind === 'resgatar_investimento' ? 1 : -1
}

export interface Account {
  id: string
  name: string
  bank: string
  initialBalanceCents: number
  referenceDate: string
  archived: boolean
}

/** Dados do cadastro e da edição de conta. */
export interface AccountInput {
  name: string
  bank: string
  initialBalanceCents: number
  referenceDate: string
}

/** O que depende da conta: com lançamentos, cofrinhos ou recorrências ela não é excluída. */
export interface AccountUsage {
  transactions: number
  piggies: number
  recurrences: number
  /** Cartões que a têm como conta pagadora sugerida (ficam sem sugestão) */
  cards: number
  /** Cartões que pertencem à conta (continuam, sem conta, com compras e faturas) */
  ownedCards: number
}

export interface AccountBalance {
  accountId: string
  name: string
  bank: string
  archived: boolean
  referenceDate: string
  grossCents: number
  reservedCents: number
  availableCents: number
}

export interface Card {
  id: string
  name: string
  bank: string
  /** Tem função crédito? false = somente débito (sem limite, fechamento e vencimento) */
  hasCredit: boolean
  /** Dia de fechamento (null no cartão somente débito) */
  closingDay: number | null
  /** Dia de vencimento (null no cartão somente débito) */
  dueDay: number | null
  limitCents: number | null
  /** Conta à qual o cartão pertence (null = ainda sem conta; associar em Contas) */
  accountId: string | null
  /** Conta pagadora sugerida da fatura (pode ser outra) */
  paymentAccountId: string | null
  archived: boolean
}

/** Cartão com função crédito: tem fechamento e vencimento. */
export type CreditCard = Card & { hasCredit: true; closingDay: number; dueDay: number }

/** Dados do cadastro e da edição de cartão. */
export interface CardInput {
  name: string
  bank: string
  /** Conta à qual o cartão pertence */
  accountId: string | null
  hasCredit: boolean
  closingDay: number | null
  dueDay: number | null
  paymentAccountId: string | null
  limitCents: number | null
}

/** Registros que dependem do cartão (decidem entre Excluir e Arquivar). */
export interface CardUsage {
  purchases: number
  payments: number
  recurrences: number
}

export interface Transaction {
  id: string
  kind: TxKind
  accountId: string
  toAccountId: string | null
  cardId: string | null
  invoiceMonth: string | null
  piggyBankId: string | null
  investmentId: string | null
  amountCents: number
  occurredOn: string
  status: TxStatus
  description: string | null
  category: string | null
  recurrenceId: string | null
  recurrenceMonth: string | null
  source: 'manual' | 'open_finance'
}

export interface Invoice {
  cardId: string
  cardName: string
  bank: string
  month: string
  closingDate: string
  dueDate: string
  totalCents: number
  paidCents: number
  openCents: number
  installmentsCount: number
}

export interface Installment {
  number: number
  amountCents: number
  invoiceMonth: string
}

export interface Purchase {
  id: string
  cardId: string
  description: string
  purchaseDate: string | null
  installmentsTotal: number
  installments: Installment[]
}

export interface ExpenseByBank {
  bank: string
  count: number
  totalCents: number
  /** Despesas com data futura no mês (agendadas) */
  scheduledCount: number
  scheduledCents: number
}

export interface PiggyBalance {
  id: string
  name: string
  accountId: string | null
  goalCents: number | null
  goalDate: string | null
  monthlyPlanCents: number
  archived: boolean
  /** Excluída: sempre arquivada, existe só pelo histórico. */
  deleted: boolean
  balanceCents: number
}

export interface InvestmentPosition {
  id: string
  name: string
  institution: string | null
  archived: boolean
  lastValueDate: string | null
  lastValueCents: number | null
  currentValueCents: number
  netContributedCents: number
}

export interface Recurrence {
  id: string
  kind: 'receita' | 'despesa'
  description: string
  category: string | null
  amountCents: number
  dayOfMonth: number
  startMonth: string
  endMonth: string | null
  accountId: string | null
  cardId: string | null
  isEstimate: boolean
  archived: boolean
}

export interface RecurrenceOverride {
  id: string
  recurrenceId: string
  month: string
  amountCents: number | null
  skip: boolean
}

export type ProjectionStatus = 'confirmado' | 'agendado' | 'parcial' | 'pendente' | 'estimado'

export interface ProjectionItem {
  month: string
  kind: 'receita' | 'despesa' | 'aporte'
  source: 'recorrencia' | 'parcela' | 'lancamento' | 'cofrinho' | 'fatura'
  sourceId: string
  description: string
  /** Previsto */
  amountCents: number
  /** Pago (ou recebido); null nas linhas dentro de uma fatura */
  paidCents: number | null
  /** Em aberto; null nas linhas dentro de uma fatura */
  openCents: number | null
  status: ProjectionStatus
  isLast: boolean
  detail: string | null
  /** "cartão:mês" da fatura a que a linha pertence */
  invoiceKey: string | null
  /** Entra nos totais (parcelas e assinaturas entram pela linha da fatura) */
  counts: boolean
  /** Mês da cobrança da recorrência (para ajustar ou registrar) */
  occurrenceMonth: string | null
}

export interface ProjectionMonth {
  month: string
  incomeCents: number
  /** Compromissos previstos */
  commitmentsCents: number
  /** Parte dos compromissos já paga */
  paidCents: number
  /** Parte dos compromissos ainda a pagar */
  openCents: number
  surplusBeforeCents: number
  plannedSavingCents: number
  surplusAfterCents: number
  estimatedCents: number
  scheduledCents: number
  ending: string | null
}
