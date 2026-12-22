import { describe, expect, it } from 'vitest'
import { accountFlows, cardLimitEstimate, purchaseState, splitInstallments } from './cards'
import type { Invoice, Purchase, Transaction } from './types'

const CARD = { id: 'c1', limitCents: 100000 }

function inv(month: string, totalCents: number, paidCents = 0, cardId = 'c1'): Invoice {
  return {
    cardId,
    cardName: 'Nubank roxinho',
    bank: 'Nubank',
    month,
    closingDate: month.replace(/-01$/, '-03'),
    dueDate: month.replace(/-01$/, '-10'),
    totalCents,
    paidCents,
    openCents: Math.max(totalCents - paidCents, 0),
    installmentsCount: 1,
  }
}

const NOTEBOOK: Purchase = {
  id: 'p1',
  cardId: 'c1',
  description: 'Notebook',
  purchaseDate: '2026-12-05',
  installmentsTotal: 3,
  installments: [
    { number: 1, amountCents: 10000, invoiceMonth: '2027-01-01' },
    { number: 2, amountCents: 10000, invoiceMonth: '2027-02-01' },
    { number: 3, amountCents: 10000, invoiceMonth: '2027-03-01' },
  ],
}

function tx(partial: Partial<Transaction>): Transaction {
  return {
    id: Math.random().toString(36),
    kind: 'despesa',
    accountId: 'a1',
    toAccountId: null,
    cardId: null,
    invoiceMonth: null,
    piggyBankId: null,
    investmentId: null,
    amountCents: 0,
    occurredOn: '2026-12-01',
    status: 'efetivado',
    description: null,
    category: null,
    recurrenceId: null,
    recurrenceMonth: null,
    source: 'manual',
    ...partial,
  }
}

describe('limite estimado e compras (cenário 1: R$ 1.000, compra de R$ 300 em 3×)', () => {
  it('a compra compromete R$ 300 (inclui parcelas futuras): disponível R$ 700', () => {
    const invoices = [inv('2027-01-01', 10000), inv('2027-02-01', 10000), inv('2027-03-01', 10000)]
    expect(cardLimitEstimate(CARD, invoices)).toMatchObject({ limitCents: 100000, committedCents: 30000, availableCents: 70000, ratio: 0.7 })
    expect(purchaseState(NOTEBOOK, invoices)).toMatchObject({ totalCents: 30000, paidCount: 0, pendingCents: 30000, settled: false })
  })

  it('pagar R$ 100 libera só o valor pago: R$ 800; a 1ª fatura fica quitada e as futuras seguem comprometendo R$ 200', () => {
    const invoices = [inv('2027-01-01', 10000, 10000), inv('2027-02-01', 10000), inv('2027-03-01', 10000)]
    expect(invoices[0].openCents).toBe(0)
    expect(cardLimitEstimate(CARD, invoices)).toMatchObject({ committedCents: 20000, availableCents: 80000 })
    const state = purchaseState(NOTEBOOK, invoices)
    expect(state).toMatchObject({ paidCount: 1, pendingCents: 20000, partialInvoice: false, settled: false })
  })

  it('compra quitada quando todas as faturas dela estão pagas', () => {
    const invoices = [inv('2027-01-01', 10000, 10000), inv('2027-02-01', 10000, 10000), inv('2027-03-01', 10000, 10000)]
    expect(purchaseState(NOTEBOOK, invoices).settled).toBe(true)
    expect(cardLimitEstimate(CARD, invoices).availableCents).toBe(100000)
  })

  it('sem limite informado: mostra o comprometido e nenhum disponível', () => {
    expect(cardLimitEstimate({ id: 'c1', limitCents: null }, [inv('2027-01-01', 5000)])).toEqual({
      limitCents: null,
      committedCents: 5000,
      availableCents: null,
      ratio: null,
    })
  })

  it('faturas de outro cartão não entram', () => {
    expect(cardLimitEstimate(CARD, [inv('2027-01-01', 5000, 0, 'outro')]).committedCents).toBe(0)
  })
})

describe('cenário 2: fatura de R$ 300 com várias compras e pagamento de R$ 100', () => {
  const january = inv('2027-01-01', 30000, 10000)
  const compras: Purchase[] = [
    { id: 'a', cardId: 'c1', description: 'Mercado', purchaseDate: '2026-12-10', installmentsTotal: 1, installments: [{ number: 1, amountCents: 10000, invoiceMonth: '2027-01-01' }] },
    { id: 'b', cardId: 'c1', description: 'Farmácia', purchaseDate: '2026-12-11', installmentsTotal: 1, installments: [{ number: 1, amountCents: 10000, invoiceMonth: '2027-01-01' }] },
    { id: 'c', cardId: 'c1', description: 'Livros', purchaseDate: '2026-12-12', installmentsTotal: 1, installments: [{ number: 1, amountCents: 10000, invoiceMonth: '2027-01-01' }] },
  ]

  it('a fatura mostra R$ 200 em aberto e o limite libera só R$ 100', () => {
    expect(january.openCents).toBe(20000)
    expect(cardLimitEstimate(CARD, [january])).toMatchObject({ committedCents: 20000, availableCents: 80000 })
  })

  it('nenhuma compra fica quitada por suposição: o pagamento parcial fica na fatura', () => {
    for (const p of compras) {
      expect(purchaseState(p, [january])).toMatchObject({ paidCount: 0, settled: false, partialInvoice: true, pendingCents: 10000 })
    }
  })
})

describe('divisão das parcelas (igual ao banco)', () => {
  it('resto dos centavos na 1ª parcela', () => {
    expect(splitInstallments(30000, 3)).toEqual([10000, 10000, 10000])
    expect(splitInstallments(10001, 3)).toEqual([3335, 3333, 3333])
    expect(splitInstallments(2, 3)).toEqual([])
  })
})

describe('movimento do mês da conta', () => {
  const today = '2026-12-05'
  it('pagamento de fatura é saída; transferência conta nos dois lados; agendado fica fora', () => {
    const txs = [
      tx({ kind: 'receita', amountCents: 500000 }),
      tx({ kind: 'despesa', amountCents: 12000, occurredOn: '2026-12-04' }),
      tx({ kind: 'pagamento_fatura', amountCents: 10000, cardId: 'c1', invoiceMonth: '2027-01-01', occurredOn: '2026-12-05' }),
      tx({ kind: 'despesa', amountCents: 20000, occurredOn: '2026-12-15' }),
      tx({ kind: 'transferencia', accountId: 'a2', toAccountId: 'a1', amountCents: 3000 }),
      tx({ kind: 'transferencia', accountId: 'a1', toAccountId: 'a2', amountCents: 1000 }),
      tx({ kind: 'despesa', accountId: 'a2', amountCents: 999 }),
    ]
    expect(accountFlows('a1', txs, [], today)).toEqual({
      inCents: 503000,
      inCount: 2,
      outCents: 23000,
      outCount: 3,
      invoicePaymentCents: 10000,
      scheduledCount: 1,
      beforeReferenceCount: 0,
    })
    expect(accountFlows('a2', txs, [], today)).toMatchObject({ inCents: 1000, outCents: 3999 })
  })

  it('guardar em cofrinho da própria conta não é saída; em cofrinho separado é', () => {
    const txs = [
      tx({ kind: 'guardar', piggyBankId: 'proprio', amountCents: 5000 }),
      tx({ kind: 'guardar', piggyBankId: 'separado', amountCents: 7000 }),
      tx({ kind: 'resgatar', piggyBankId: 'proprio', amountCents: 1000 }),
    ]
    const piggies = [
      { id: 'proprio', accountId: 'a1' },
      { id: 'separado', accountId: null },
    ]
    expect(accountFlows('a1', txs, piggies, today)).toMatchObject({ inCents: 0, outCents: 7000, outCount: 1 })
  })

  it('lançamento até o dia de referência já está no saldo inicial: fica fora de entradas e saídas', () => {
    // conta com R$ 100 ao fim de 05/12; despesa de R$ 100 em 08/12 (entra) e outra em 05/12 (já no saldo)
    const tx = (id: string, occurredOn: string): Transaction => ({
      id, kind: 'despesa', accountId: 'san', toAccountId: null, cardId: null, invoiceMonth: null, piggyBankId: null, investmentId: null,
      amountCents: 10000, occurredOn, status: 'efetivado', description: null, category: null, recurrenceId: null, recurrenceMonth: null, source: 'manual',
    })
    const flows = accountFlows('san', [tx('a', '2026-12-08'), tx('b', '2026-12-05')], [], '2026-12-08', '2026-12-05')
    expect(flows).toMatchObject({ outCents: 10000, outCount: 1, beforeReferenceCount: 1 })
    // saldo de hoje = 100 (fim de 05/12) − 100 = 0, igual ao banco
    expect(10000 + flows.inCents - flows.outCents).toBe(0)
  })
})
