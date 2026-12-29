/// <reference types="node" />
import type { PGlite } from '@electric-sql/pglite'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from './App'
import { AuthProvider } from './auth/AuthProvider'
import { categoryNamed, invoiceDue, loadMonth, loadTotals, moneyAlerts, monthTotals, nextMonths, saveOnce, settle } from './data/money'
import { expected } from './data/confirm'
import { createMonthly, postDue } from './data/monthly'
import { addDays, monthTitle, shortDate, today as deviceToday } from './lib/dates'
import { formatCents } from './raiz/financeiro/domain/money'
import { addMonths, lastDayOfMonth } from './raiz/financeiro/domain/dates'
import { suggestInvoiceMonth } from './raiz/financeiro/domain/card'
import { FinanceService } from './raiz/financeiro/service'
import { addUser, createTestDb, TestClient } from './test/pgSupabase'

/**
 * Dinheiro sobre as migrações reais, num Postgres em memória com RLS.
 */
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
const today = deviceToday()
const month = today.slice(0, 7)
const text = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ')

describe('Dinheiro com o banco de verdade', () => {
  let db: PGlite; let a: TestClient; let s: FinanceService
  let bb = ''; let pic = ''; let card = ''
  beforeAll(async () => {
    db = await createTestDb()
    await addUser(db, A, 'ana@exemplo.com'); await addUser(db, B, 'b@exemplo.com')
    a = new TestClient(db, A); await a.asSupabase().from('life_settings').upsert({ display_name: 'Ana' }, { onConflict: 'owner_id' }); s = new FinanceService(a.asSupabase())
    const ref = addDays(`${month}-01`, -1)
    bb = await s.createAccount({ name: 'Banco do Brasil', bank: 'BB', initialBalanceCents: 100000, referenceDate: ref })
    pic = await s.createAccount({ name: 'PicPay', bank: 'PicPay', initialBalanceCents: 0, referenceDate: ref })
    await s.createCard({ name: 'BB Visa', bank: 'BB', accountId: bb, hasCredit: true, closingDay: 8, dueDay: 16, paymentAccountId: bb, limitCents: 250000 })
    card = (await s.cards())[0].id
    await s.createPiggy({ name: 'Emergência', accountId: null, goalCents: 100000, goalDate: null, monthlyPlanCents: 0, initialBalanceCents: 0, referenceDate: ref })
  }, 120_000)
  beforeEach(() => {
    window.scrollTo = vi.fn() as never
    window.matchMedia = vi.fn(() => ({ matches: false })) as never
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
    HTMLDialogElement.prototype.close = function () { this.open = false }
  })
  const open = (path: string, client = a) => {
    render(<MemoryRouter initialEntries={[path]}><AuthProvider client={client.asSupabase()}><AppRoutes /></AuthProvider></MemoryRouter>)
    return userEvent.setup()
  }
  const launch = async (u: ReturnType<typeof userEvent.setup>, kind: string) => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Novo lançamento' })).toBeEnabled())
    await u.click(screen.getByRole('button', { name: 'Novo lançamento' }))
    const d = within(screen.getByRole('dialog', { name: 'Novo lançamento' }))
    await u.click(d.getByRole('radio', { name: kind }))
    return d
  }

  it('primeiro login pergunta o nome, guarda no banco e deixa trocar em Ajustes', async () => {
    const b = new TestClient(db, B); const u = open('/', b)
    const q = within(await screen.findByRole('dialog', { name: 'Como você quer ser chamado?' }))
    expect(q.getByLabelText('Nome')).toHaveFocus()
    await u.click(q.getByRole('button', { name: 'Salvar' })); expect(q.getByRole('alert')).toHaveTextContent('Digite um nome.')
    await u.type(q.getByLabelText('Nome'), '  Beto   Lima '); await u.click(q.getByRole('button', { name: 'Salvar' })); expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: /, Beto$/ })).toBeInTheDocument()
    const saved = async () => (await db.query<{ n: string }>(`select display_name n from public.life_settings where owner_id = '${B}'`)).rows[0]?.n
    await waitFor(async () => expect(await saved()).toBe('Beto Lima'))
    await u.click(screen.getByRole('link', { name: 'Ajustes e conta' })); await u.click(screen.getByRole('button', { name: 'Trocar o nome: Beto Lima' }))
    const d = within(screen.getByRole('dialog', { name: 'Seu nome' })); await u.clear(d.getByLabelText('Nome')); await u.type(d.getByLabelText('Nome'), 'Beto'); await u.click(d.getByRole('button', { name: 'Salvar' }))
    await waitFor(async () => expect(await saved()).toBe('Beto')); expect(screen.getByRole('button', { name: 'Trocar o nome: Beto' })).toBeInTheDocument()
  })
  it('só o Financeiro ligado: o + do Início abre um lançamento e a anotação só dá exemplos de dinheiro', async () => {
    await db.query(`update public.life_settings set hidden = '{hoje,metas,habitos,saude,leituras,notas}' where owner_id = '${A}'`)
    const u = open('/'); await screen.findByText('Sincronizado'); const bar = () => within(screen.getAllByRole('navigation', { name: 'Principal' })[1])
    await waitFor(() => expect(bar().getAllByRole('link').map((l) => l.textContent)).toEqual(['Início', 'Financeiro', 'Lançamentos', 'Ajustes'])); expect(bar().queryByRole('button', { name: 'Mais' })).toBeNull()
    const plus = async () => { await u.click(bar().getByRole('button', { name: 'Adicionar nesta página' })); return within(screen.getByRole('dialog', { name: 'Financeiro' })) }
    await u.click((await plus()).getByRole('button', { name: 'Anotação rápida' })); expect(screen.getByRole('button', { name: 'uber 23,50' })).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'água' })).toBeNull(); await u.click(screen.getByRole('button', { name: 'Fechar' }))
    await u.click((await plus()).getByRole('button', { name: 'Receita' })); expect(await screen.findByRole('radio', { name: 'Receita' })).toBeChecked(); await u.click(screen.getByRole('button', { name: 'Cancelar' }))
    await db.query(`update public.life_settings set hidden = '{}' where owner_id = '${A}'`)
  }, 30_000)
  it('com nome, não pergunta de novo', async () => {
    open('/', new TestClient(db, B)); expect(await screen.findByRole('heading', { name: /, Beto$/ })).toBeInTheDocument(); await screen.findByText('Sincronizado'); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lança pela tela os sete tipos, com conferência nos que movem dinheiro', async () => {
    const u = open('/financeiro')
    let d = await launch(u, 'Receita')
    await u.type(d.getByLabelText('Valor'), '2000'); expect(d.getByLabelText('Valor')).toHaveValue('2.000'); await u.tab(); expect(d.getByLabelText('Valor')).toHaveValue('2.000,00')
    await u.clear(d.getByLabelText('Valor'));await u.type(d.getByLabelText('Valor'), '2.000,00'); await u.type(d.getByLabelText('Descrição'), 'Salário')
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Despesa')
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' }))
    expect(d.getByRole('alert')).toHaveTextContent('Digite o valor')
    await u.type(d.getByLabelText('Valor'), '45,90'); await u.type(d.getByLabelText('Descrição'), 'Feira')
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Transferência')
    await u.type(d.getByLabelText('Valor'), '600'); await u.click(within(d.getByRole('radiogroup', { name: 'Para' })).getByRole('radio', { name: 'PicPay' }))
    await u.click(d.getByRole('button', { name: 'Conferir' }))
    expect(d.getByText(/^Confira: /)).toHaveTextContent('de Banco do Brasil para PicPay')
    expect((await s.transactions(today, today)).filter((t) => t.kind === 'transferencia')).toHaveLength(0)
    await u.click(d.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Compra no crédito')
    await u.type(d.getByLabelText('Valor'), '100'); await u.type(d.getByLabelText('Descrição'), 'Fone')
    await u.click(d.getByRole('radio', { name: 'Parcelada' })); await u.clear(d.getByLabelText('Parcelas')); await u.type(d.getByLabelText('Parcelas'), '3')
    await u.click(d.getByRole('radio', { name: 'Lazer' }))
    await u.click(d.getByRole('button', { name: 'Conferir' }))
    expect(text(d.getByText(/^Confira: /).textContent)).toContain('em 3 parcelas, a 1ª de R$ 33,34'); expect(text(d.getByText(/^Confira: /).textContent)).toContain('Sobra R$ 2.400,00 de limite')
    await u.click(d.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Pagar fatura')
    await waitFor(() => expect(d.getByLabelText('Valor')).toHaveValue('33,34'))
    await u.click(d.getByRole('button', { name: 'Conferir' })); await u.click(d.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Guardar')
    await u.type(d.getByLabelText('Valor'), '250'); await u.click(d.getByRole('button', { name: 'Conferir' })); await u.click(d.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    d = await launch(u, 'Resgatar')
    await u.type(d.getByLabelText('Valor'), '300'); await u.click(d.getByRole('button', { name: 'Conferir' }))
    expect(text(d.getByRole('alert').textContent)).toBe('Emergência tem R$ 250,00.')
    await u.clear(d.getByLabelText('Valor')); await u.type(d.getByLabelText('Valor'), '50')
    await u.click(d.getByRole('button', { name: 'Conferir' })); await u.click(d.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // BB: 1000 + 2000 − 45,90 − 600 − 33,34 − 250 + 50
    const b = await s.balances(today)
    expect(b.find((x) => x.accountId === bb)!.grossCents).toBe(212076); expect(b.find((x) => x.accountId === pic)!.grossCents).toBe(60000)
    expect((await s.piggies(today))[0].balanceCents).toBe(20000)
    const [fone] = await s.purchases(card)
    expect(fone.installments.map((i) => i.amountCents)).toEqual([3334, 3333, 3333]); expect(fone.installments[0].invoiceMonth.slice(0, 7)).toBe(suggestInvoiceMonth({ closingDay: 8, dueDay: 16 }, today))
  }, 60_000)

  it('compra no crédito só sai quando a fatura é paga, e já conta na categoria dela', async () => {
    const [fone] = await s.purchases(card)
    const at = fone.installments[1].invoiceMonth
    const load = async (m: string) => loadMonth(s, a.asSupabase(), m.slice(0, 7), today)
    expect(monthTotals(await load(at), today)).toMatchObject({ outCents: 0, leftCents: 0, categories: [{ name: 'Lazer', cents: 3333 }] })
    const [wait] = expected(await load(at), today); expect(wait).toMatchObject({ title: 'Fatura BB Visa', cents: 3333, forecast: 0, account: 'Banco do Brasil', parts: [{ title: 'Fone', cents: 3333 }] })
    // outra compra na mesma fatura e pagamento parcial: a categoria mostra a compra inteira; Saiu, só o que foi pago
    const start = monthTotals(await load(month), today)
    const buy = crypto.randomUUID(); await s.registerPurchase({ id: buy, cardId: card, description: 'Curso', category: 'Estudos', installmentsTotal: 1, totalCents: 6667, purchaseDate: today, firstInvoiceMonth: at })
    const before = monthTotals(await load(month), today); const id = crypto.randomUUID()
    await s.createTransaction({ id, kind: 'pagamento_fatura', accountId: bb, cardId: card, invoiceMonth: at, amountCents: 5001, occurredOn: today })
    const after = monthTotals(await load(month), today); const of = (t: typeof after, n: string) => t.categories.find((c) => c.name === n)?.cents ?? 0
    expect(after.outCents - before.outCents).toBe(5001); expect(before.outCents).toBe(start.outCents); expect(of(before, 'Estudos') - of(start, 'Estudos')).toBe(6667); expect(after.categories).toEqual(before.categories)
    // Resumo, Início e o filtro de Lançamentos mostram o mesmo valor em toda categoria
    expect((await loadTotals(s, a.asSupabase(), today)).categories).toEqual(after.categories)
    const u = open('/financeiro/lancamentos'); await screen.findByRole('radio', { name: 'Todas' }); expect(screen.getAllByRole('radio').length - 1).toBe(after.categories.length)
    for (const c of after.categories) { await u.click(screen.getByRole('radio', { name: c.name })); expect(text(screen.getByText(new RegExp(`^${c.name}: `)).textContent)).toContain(text(formatCents(c.cents))) }
    expect(expected(await load(at), today)[0].cents).toBe(4999)
    await s.deleteTransaction(id); await s.deletePurchase(buy)
  })

  it('conta fixa e renda de todo mês esperam a confirmação em Falta confirmar', async () => {
    const u = open('/financeiro/lancamentos'); const next = addMonths(month, 1)
    let d = await launch(u, 'Receita'); await u.click(d.getByRole('radio', { name: 'Todo mês' })); expect(d.queryByRole('radio', { name: 'Pendente' })).toBeNull()
    await u.type(d.getByLabelText('Valor por mês'), '2.328,54'); await u.type(d.getByLabelText('Descrição'), 'Salário fixo'); await u.click(d.getByRole('button', { name: 'Salvar lançamento' })); await gone()
    d = await launch(u, 'Despesa'); await u.click(d.getByRole('radio', { name: 'Todo mês' })); await u.type(d.getByLabelText('Valor por mês'), '953,86'); await u.type(d.getByLabelText('Descrição'), 'Moto'); await u.type(d.getByLabelText(/^Quantos meses/), '2')
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' })); await gone()
    const gross = async () => (await s.balances(today)).find((x) => x.accountId === bb)!.grossCents
    const start = await gross(); const load = (m: string) => loadMonth(s, a.asSupabase(), m, today)
    const names = async (m: string) => expected(await load(m), today).map((e) => e.title)
    expect(await names(next)).toEqual(expect.arrayContaining(['Moto', 'Salário fixo'])); expect(await names(addMonths(month, 2))).not.toContain('Moto')
    expect(monthTotals(await load(next), today)).toMatchObject({ inCents: 0, outCents: 0 })
    // confirma a do mês que vem antes da hora: vale hoje, uma vez só, e a deste mês continua esperando
    await u.click(screen.getByRole('link', { name: 'Resumo' })); await u.click(screen.getByRole('button', { name: 'Próximo mês' })); await u.click(await screen.findByRole('button', { name: 'Já paguei: Moto' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Já paguei: Moto' })).toBeNull()); expect(await gross()).toBe(start - 95386)
    await u.click(await screen.findByRole('button', { name: 'Já recebi: Salário fixo' })); await waitFor(async () => expect(await gross()).toBe(start - 95386 + 232854))
    expect(await names(month)).toEqual(expect.arrayContaining(['Moto', 'Salário fixo']))
    // no mês seguinte, a que ficou para trás aparece junto
    expect(expected(await loadMonth(s, a.asSupabase(), next, `${next}-28`), `${next}-28`).filter((e) => e.title === 'Moto')).toMatchObject([{ late: true, cents: 95386 }])
    await u.click(screen.getByRole('link', { name: 'Contas' })); expect((await screen.findAllByText('Todo mês nesta conta')).length).toBe(1)
    for (const r of (await s.recurrences()).filter((x) => ['Moto', 'Salário fixo'].includes(x.description))) await s.setRecurrenceArchived(r.id, true)
    for (const t of (await s.transactions(today, today)).filter((x) => x.recurrenceId)) await s.deleteTransaction(t.id)
  }, 60_000)

  it('resposta perdida não duplica nem mostra erro à toa', async () => {
    const id = crypto.randomUUID(); const tx = { kind: 'despesa' as const, accountId: pic, amountCents: 1000, occurredOn: today, description: 'Lanche' }
    a.failNextWrite('after'); await saveOnce(s, id, { tx })
    await saveOnce(s, id, { tx })
    expect((await s.transactions(today, today)).filter((t) => t.description === 'Lanche')).toHaveLength(1)
    a.failNextWrite('before'); await expect(saveOnce(s, crypto.randomUUID(), { tx })).rejects.toThrow()
    await s.deleteTransaction(id)
  })

  it('Lançamentos: editar e excluir pedem o que a regra pede', async () => {
    const u = open('/financeiro/lancamentos')
    await u.click(await screen.findByRole('button', { name: 'Editar Feira' }))
    const v = screen.getByLabelText('Valor'); await u.clear(v); await u.type(v, '50'); await u.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(async () => expect((await s.transactions(today, today)).find((t) => t.description === 'Feira')?.amountCents).toBe(5000))
    // a compra tem fatura paga: o banco recusa e a tela explica
    await u.click(await screen.findByRole('button', { name: 'Excluir: Fone' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão: Fone' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Exclua ou reduza o pagamento da fatura')
    await u.click(screen.getByRole('button', { name: 'Excluir: Feira' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão: Feira' }))
    await waitFor(() => expect(screen.queryByText('Feira')).toBeNull())
  }, 30_000)

  it('Contas, Reservas e Projeção mostram os mesmos números; anotar abre o lançamento pronto', async () => {
    const u = open('/financeiro/contas')
    expect(await screen.findByText(/^Limite usado/)).toBeInTheDocument(); expect(text(document.body.textContent)).toContain('R$ 66,66 de R$ 2.500,00')
    await u.click(screen.getByRole('link', { name: 'Reservas' })); expect(await screen.findByRole('heading', { name: 'Emergência' })).toBeInTheDocument(); expect(screen.getByText('20%')).toBeInTheDocument()
    await u.click(screen.getByRole('link', { name: 'Projeção' })); expect(await screen.findByRole('table')).toBeInTheDocument(); expect(screen.getAllByRole('row')).toHaveLength(7)
    // o Dinheiro não tem o campo Anotar; ele continua no botão + do celular
    expect(screen.queryByRole('textbox', { name: 'Anotar' })).toBeNull(); await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' }))
    // ali também estão as seções e os tipos de lançamento
    let plus = within(screen.getByRole('dialog', { name: 'Financeiro' })); expect(plus.getByRole('link', { name: 'Projeção' })).toHaveAttribute('aria-current', 'page'); expect(plus.queryByRole('button', { name: 'Receita' })).toBeNull(); await u.click(plus.getByRole('link', { name: 'Lançamentos' }))
    await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' })); plus = within(screen.getByRole('dialog', { name: 'Financeiro' })); await u.click(plus.getByRole('button', { name: 'Receita' }))
    expect(await screen.findByRole('radio', { name: 'Receita' })).toBeChecked(); await u.click(screen.getByRole('button', { name: 'Cancelar' }))
    await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' })); plus = within(screen.getByRole('dialog', { name: 'Financeiro' })); await u.click(plus.getByRole('link', { name: 'Resumo' })); expect(within(screen.getByRole('group', { name: 'Mês' })).getByText(monthTitle(month))).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Adicionar nesta página' })); await u.click(screen.getByRole('button', { name: 'Anotação rápida' }))
    await u.type(screen.getByRole('textbox', { name: 'Anotar' }), 'uber 23,50{Enter}')
    const d = within(await screen.findByRole('dialog', { name: 'Novo lançamento' }))
    expect(d.getByLabelText('Valor')).toHaveValue('23,50'); expect(d.getByLabelText('Descrição')).toHaveValue('Uber'); expect(d.getByRole('radio', { name: 'Transporte' })).toBeChecked()
    await u.click(d.getByRole('button', { name: 'Cancelar' })); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // meta ligada ao dinheiro guardado
    await u.click(screen.getAllByRole('link', { name: 'Metas' })[0]); await u.click(screen.getByRole('button', { name: 'Nova meta' }))
    const g = within(screen.getByRole('dialog', { name: 'Nova meta' }))
    await u.type(g.getByLabelText('Meta'), 'Reserva'); await u.click(g.getByRole('radio', { name: 'Dinheiro guardado' })); await u.type(g.getByLabelText(/Quero chegar em/), '1.000'); await u.click(g.getByRole('button', { name: 'Salvar' }))
    await u.click(await screen.findByRole('button', { name: 'Reserva, Dinheiro, 20%' })); expect(text(document.body.textContent)).toContain('R$ 200,00 de R$ 1.000,00')
  }, 30_000)

  const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

  it('Contas: cria com cartão, edita, arquiva e só exclui sem histórico', async () => {
    const u = open('/dinheiro/contas') // o endereço antigo leva ao novo
    await u.click(await screen.findByRole('link', { name: 'Contas' }))
    expect(screen.queryByRole('button', { name: 'Novo lançamento' })).toBeNull()
    await waitFor(() => expect(screen.getByRole('button', { name: /Nova conta/ })).toBeEnabled())
    await u.click(screen.getByRole('button', { name: /Nova conta/ }))
    let d = within(screen.getByRole('dialog', { name: 'Nova conta' }))
    await u.type(d.getByLabelText('Nome da conta'), 'Renner'); await u.type(d.getByLabelText('Saldo'), '-10,50'); await u.click(d.getByRole('radio', { name: 'Com cartão' }))
    await u.click(d.getByRole('button', { name: 'Criar conta' })); expect(d.getByRole('alert')).toHaveTextContent('fechamento e de vencimento')
    expect((await s.accounts()).some((x) => x.name === 'Renner')).toBe(false)
    await u.type(d.getByLabelText('Dia que fecha'), '5'); await u.type(d.getByLabelText('Dia que vence'), '12'); await u.click(d.getByRole('button', { name: 'Criar conta' })); await gone()
    const made = (await s.accounts()).find((x) => x.name === 'Renner')!
    expect(made.initialBalanceCents).toBe(-1050)
    expect((await s.cards()).find((c) => c.accountId === made.id)).toMatchObject({ name: 'Renner', closingDay: 5, dueDay: 12, limitCents: null, paymentAccountId: made.id })
    await u.click(await screen.findByRole('button', { name: 'Editar Renner' })); d = within(screen.getByRole('dialog', { name: 'Editar conta' }))
    await u.clear(d.getByLabelText('Nome da conta')); await u.type(d.getByLabelText('Nome da conta'), 'Cartão Renner'); await u.type(d.getByLabelText(/^Limite/), '900'); await u.click(d.getByRole('button', { name: 'Salvar' })); await gone()
    expect((await s.cards()).find((c) => c.accountId === made.id)).toMatchObject({ name: 'Cartão Renner', limitCents: 90000, closingDay: 5 })
    await u.click(await screen.findByRole('button', { name: 'Editar Cartão Renner' })); await u.click(screen.getByRole('button', { name: 'Arquivar' })); await gone()
    await u.click(await screen.findByRole('button', { name: 'Reativar' }))
    // com histórico, não exclui nada (nem o cartão)
    await u.click(await screen.findByRole('button', { name: 'Editar Banco do Brasil' })); await u.click(screen.getByRole('button', { name: 'Excluir' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão' }))
    expect(await screen.findByText(/^Esta conta tem histórico/)).toBeInTheDocument(); expect((await s.cards()).some((c) => c.id === card)).toBe(true)
    await u.click(screen.getByRole('button', { name: 'Cancelar' }))
    await u.click(await screen.findByRole('button', { name: 'Editar Cartão Renner' })); await u.click(screen.getByRole('button', { name: 'Excluir' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão' })); await gone()
    expect((await s.accounts()).some((x) => x.id === made.id)).toBe(false); expect((await s.cards())).toHaveLength(1)
  }, 60_000)

  it('Reservas: cria e edita', async () => {
    const u = open('/financeiro/reservas')
    await waitFor(() => expect(screen.getByRole('button', { name: /Nova reserva/ })).toBeEnabled()); await u.click(screen.getByRole('button', { name: /Nova reserva/ }))
    let d = within(screen.getByRole('dialog', { name: 'Nova reserva' }))
    await u.type(d.getByLabelText('Nome da reserva'), 'Apartamento'); await u.type(d.getByLabelText('Quanto já tem guardado'), '100'); await u.type(d.getByLabelText(/^Quero guardar por mês/), '50'); await u.click(d.getByRole('button', { name: 'Criar reserva' })); await gone()
    await u.click(await screen.findByRole('button', { name: 'Editar Apartamento' })); d = within(screen.getByRole('dialog', { name: 'Editar Apartamento' }))
    await u.type(d.getByLabelText(/^Meta/), '5.000'); await u.click(d.getByRole('button', { name: 'Salvar' })); await gone()
    expect((await s.piggies(today)).find((p) => p.name === 'Apartamento')).toMatchObject({ balanceCents: 10000, goalCents: 500000, monthlyPlanCents: 5000 })
  }, 30_000)

  it('Reservas: excluir devolve o dinheiro para a conta, e a arquivada também pode ser excluída', async () => {
    const free = async (id: string) => (await s.balances(today)).find((b) => b.accountId === id)!.availableCents
    const start = { bb: await free(bb), pic: await free(pic) }; const base = { goalCents: null, goalDate: null, monthlyPlanCents: 0, initialBalanceCents: 0, referenceDate: addDays(today, -365) }
    await s.createPiggy({ ...base, name: 'Caixinha', accountId: null }); await s.createPiggy({ ...base, name: 'No BB', accountId: bb, initialBalanceCents: 4000 })
    const id = async (n: string) => (await s.piggies(today)).find((p) => p.name === n && !p.deleted)!.id
    await s.createTransaction({ id: crypto.randomUUID(), kind: 'guardar', accountId: bb, amountCents: 15000, occurredOn: today, piggyBankId: await id('Caixinha'), description: 'Guardado em Caixinha' })
    expect(await free(bb)).toBe(start.bb - 19000); const income = monthTotals(await loadMonth(s, a.asSupabase(), month, today), today).inCents
    const u = open('/financeiro/reservas')
    // fora das contas: sugere de onde saiu e deixa escolher outra
    await u.click(await screen.findByRole('button', { name: 'Editar Caixinha' })); await u.click(screen.getByRole('button', { name: 'Excluir' }))
    let d = within(screen.getByRole('dialog', { name: 'Excluir Caixinha' })); await waitFor(() => expect(d.getByRole('radio', { name: 'Banco do Brasil' })).toBeChecked())
    await u.click(d.getByRole('radio', { name: 'PicPay' })); await u.click(d.getByRole('button', { name: 'Excluir e devolver' })); await gone()
    expect(text(screen.getByText(/voltou para PicPay/).textContent)).toContain('R$ 150,00'); await waitFor(() => expect(screen.queryByRole('heading', { name: 'Caixinha' })).toBeNull())
    expect([await free(bb), await free(pic)]).toEqual([start.bb - 19000, start.pic + 15000]); expect(monthTotals(await loadMonth(s, a.asSupabase(), month, today), today).inCents).toBe(income)
    // dentro da conta: arquiva, abre pela lista de arquivadas e exclui
    await u.click(screen.getByRole('button', { name: 'Editar No BB' })); await u.click(screen.getByRole('button', { name: 'Arquivar' })); await gone()
    await u.click(await screen.findByRole('button', { name: 'Abrir No BB' })); expect(screen.getByRole('button', { name: 'Desarquivar' })).toBeInTheDocument(); await u.click(screen.getByRole('button', { name: 'Excluir' }))
    d = within(screen.getByRole('dialog', { name: 'Excluir No BB' })); expect(d.queryByRole('radio')).toBeNull(); await u.click(d.getByRole('button', { name: 'Excluir e devolver' })); await gone()
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Arquivadas' })).toBeNull()); expect(await free(bb)).toBe(start.bb - 15000)
    // no histórico, os lançamentos dela não têm Excluir
    await u.click(screen.getByRole('link', { name: 'Lançamentos' })); expect(await screen.findByText('Reserva excluída: Caixinha')).toBeInTheDocument(); expect(screen.queryByRole('button', { name: /Excluir: (Guardado em|Reserva excluída: )Caixinha/ })).toBeNull()
    // volta ao que era para os outros testes
    await s.createTransaction({ id: crypto.randomUUID(), kind: 'transferencia', accountId: pic, toAccountId: bb, amountCents: 15000, occurredOn: today }); expect([await free(bb), await free(pic)]).toEqual([start.bb, start.pic])
  }, 40_000)

  it('guardar no mesmo dia em que a reserva foi criada entra no saldo dela', async () => {
    const u = open('/financeiro/reservas')
    for (const [n, start] of [['Do zero', ''], ['Com valor', '100']]) {
      await waitFor(() => expect(screen.getByRole('button', { name: /Nova reserva/ })).toBeEnabled()); await u.click(screen.getByRole('button', { name: /Nova reserva/ }))
      const d = within(screen.getByRole('dialog', { name: 'Nova reserva' })); await u.type(d.getByLabelText('Nome da reserva'), n); if (start) await u.type(d.getByLabelText('Quanto já tem guardado'), start)
      await u.click(d.getByRole('button', { name: 'Criar reserva' })); await gone()
      const box = within((await screen.findByRole('heading', { name: n })).closest('section')!); await u.click(box.getByRole('button', { name: 'Guardar' }))
      const l = within(screen.getByRole('dialog', { name: 'Novo lançamento' })); await u.type(l.getByLabelText('Valor'), '20'); await u.click(l.getByRole('button', { name: 'Conferir' })); await u.click(l.getByRole('button', { name: 'Confirmar' })); await gone()
      await waitFor(() => expect(text(box.getByText(/^R\$/).textContent)).toBe(start ? 'R$ 120,00' : 'R$ 20,00'))
    }
    // desfaz, para não mudar as contas dos outros testes
    for (const t of await s.transactions(today, today)) if (/Guardado em (Do zero|Com valor)/.test(t.description ?? '')) await s.deleteTransaction(t.id)
  }, 30_000)

  it('paga fatura sem compras lançadas: conta uma vez e fecha a fatura', async () => {
    const id = await s.createAccount({ name: 'Nubank', bank: 'Nubank', initialBalanceCents: 100000, referenceDate: addDays(today, -40) })
    await s.createCard({ name: 'Nubank', bank: 'Nubank', accountId: id, hasCredit: true, closingDay: 8, dueDay: 16, paymentAccountId: id, limitCents: null })
    const nu = (await s.cards()).find((c) => c.accountId === id)!
    const before = monthTotals(await loadMonth(s, a.asSupabase(), month, today), today)
    const u = open('/financeiro/contas')
    const box = (await screen.findByRole('heading', { name: 'Nubank' })).closest('section')!
    await u.click(within(box).getByRole('button', { name: 'Pagar fatura' }))
    const d = within(screen.getByRole('dialog', { name: 'Novo lançamento' }))
    await u.type(d.getByLabelText('Valor'), '569,62'); await u.click(d.getByRole('button', { name: 'Conferir' }))
    expect(text(d.getByText(/^Confira: /).textContent)).toContain('R$ 569,62 em compras ainda não lançadas entram como uma compra só, em Outros')
    await u.click(d.getByRole('button', { name: 'Confirmar' })); await gone()
    const inv = (await s.allInvoices()).find((i) => i.cardId === nu.id)!
    expect(inv.month.slice(0, 7)).toBe(month); expect(inv.openCents).toBe(0)
    const after = monthTotals(await loadMonth(s, a.asSupabase(), month, today), today)
    expect(after.outCents - before.outCents).toBe(56962)
    expect((await s.balances(today)).find((x) => x.accountId === id)!.grossCents).toBe(100000 - 56962)
  }, 30_000)

  it('Projeção: a linha do mês mostra de onde vem cada valor', async () => {
    const { months, items } = await s.projection(`${addDays(`${month}-28`, 5).slice(0, 7)}-01`, 6, today)
    const target = months.find((m) => m.commitmentsCents > 0)!
    const u = open('/financeiro/projecao')
    const rows = await screen.findAllByRole('button', { name: /^Ver / })
    rows[months.indexOf(target)].focus(); await u.keyboard('{Enter}')
    const d = within(screen.getByRole('dialog'))
    expect(d.getByText('Fone')).toBeInTheDocument(); expect(d.getByText('Apartamento')).toBeInTheDocument()
    // as linhas que contam somam o total da tabela
    for (const m of months) expect(items.filter((i) => i.month === m.month && i.counts && i.kind === 'despesa').reduce((x, i) => x + i.amountCents, 0)).toBe(m.commitmentsCents)
  }, 30_000)

  it('Projeção: pagamento parcial da fatura desconta do que falta pagar', async () => {
    const next = `${addDays(`${month}-28`, 5).slice(0, 7)}-01`
    const c = (await s.cards()).find((x) => x.accountId === bb)!
    const read = async () => (await nextMonths(s, today)).months[0]
    const start = await read()
    const buy = crypto.randomUUID(); await s.registerPurchase({ id: buy, cardId: c.id, description: 'Pneus', category: 'Outros', installmentsTotal: 1, totalCents: 18627, purchaseDate: today, firstInvoiceMonth: next })
    const full = await read(); expect(full.commitmentsCents - start.commitmentsCents).toBe(18627)
    const pay = crypto.randomUUID(); await s.createTransaction({ id: pay, kind: 'pagamento_fatura', accountId: bb, cardId: c.id, invoiceMonth: next, amountCents: 3200, occurredOn: today })
    const part = await read()
    expect(part.commitmentsCents).toBe(full.commitmentsCents - 3200); expect(part.surplusAfterCents).toBe(full.surplusAfterCents + 3200)
    // o que falta é o mesmo que Contas mostra como próxima fatura
    const inv = (await s.allInvoices()).find((i) => i.cardId === c.id && i.month === next)!
    const line = (await nextMonths(s, today)).items.find((i) => i.source === 'fatura' && i.sourceId === c.id && i.month === next)!
    expect(line.openCents! - inv.openCents).toBe(line.amountCents - inv.totalCents)
    const u = open('/financeiro/projecao')
    await u.click((await screen.findAllByRole('button', { name: /^Ver / }))[0])
    const d = within(screen.getByRole('dialog'))
    expect(text(d.getByText(/já pagos de/).textContent)).toContain(text(`${formatCents(line.paidCents!)} já pagos de ${formatCents(line.amountCents)}`)); expect(text(d.getByText('Já pago').parentElement!.textContent)).toBe(text(`Já pago${formatCents(-line.paidCents!)}`))
    expect(text(d.getByRole('region', { name: 'A pagar' }).querySelector('.cardhead')!.textContent)).toBe(`A pagar${text(formatCents(part.commitmentsCents))}`)
    await s.deleteTransaction(pay); await s.deletePurchase(buy); expect(await read()).toEqual(start)
  }, 30_000)

  it('despesa pendente só sai do saldo quando é paga; compra mostra o vencimento da fatura', async () => {
    const gross = async () => (await s.balances(today)).find((x) => x.accountId === bb)!.grossCents
    const start = await gross()
    const u = open('/financeiro/lancamentos')
    let d = await launch(u, 'Despesa')
    expect(d.getByRole('radio', { name: 'Realizada' })).toBeChecked(); await u.click(d.getByRole('radio', { name: 'Pendente' }))
    await u.type(d.getByLabelText('Valor'), '143,10'); await u.type(d.getByLabelText('Descrição'), 'Faculdade'); expect(d.getByLabelText('Vence em')).toHaveValue(shortDate(today))
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' })); await gone()
    expect(await gross()).toBe(start); expect(text((await screen.findByText(/^Falta pagar/)).textContent)).toContain('R$ 143,10')
    await u.click(await screen.findByRole('button', { name: 'Já paguei: Faculdade' })); await waitFor(async () => expect(await gross()).toBe(start - 14310))
    // dá para voltar atrás na edição
    await u.click(await screen.findByRole('button', { name: 'Editar Faculdade' })); await u.click(screen.getByRole('radio', { name: 'Pendente' })); await u.click(screen.getByRole('button', { name: 'Salvar' })); await gone()
    expect(await gross()).toBe(start)
    d = await launch(u, 'Compra no crédito'); await u.click(d.getByRole('radio', { name: 'BB Visa' })); await u.type(d.getByLabelText('Valor'), '80')
    const due = `${suggestInvoiceMonth({ closingDay: 8, dueDay: 16 }, today)}-16`
    const fact = within(d.getByLabelText('Fatura desta compra'))
    expect(fact.getByText(shortDate(due))).toBeInTheDocument(); expect(text(fact.getByText('Total da fatura').parentElement!.textContent)).toContain('R$ 113,34')
  }, 30_000)

  it('as setas trocam o mês e a data é digitada em DD/MM/AA', async () => {
    const u = open('/financeiro/lancamentos')
    const m = within(await screen.findByRole('group', { name: 'Mês' }))
    await u.click(m.getByRole('button', { name: 'Próximo mês' })); expect(m.getByText(monthTitle(addMonths(month, 1)))).toBeInTheDocument()
    await u.click(m.getByRole('button', { name: 'Mês anterior' })); await u.click(m.getByRole('button', { name: 'Mês anterior' })); expect(m.getByText(monthTitle(addMonths(month, -1)))).toBeInTheDocument()
    const d = await launch(u, 'Despesa'); const f = d.getByLabelText('Data')
    await u.clear(f); await u.type(f, '050327'); expect(d.getByLabelText('Vence em')).toHaveValue('05/03/27')
    // dia que não existe: avisa e volta para a última data válida
    await u.clear(f); await u.type(f, '310227'); await u.tab(); expect(d.getByRole('alert')).toHaveTextContent('Data inválida')
    await u.clear(f); await u.type(f, '23/12/2026'); await u.tab(); expect(f).toHaveValue('23/12/26')
    await u.click(d.getByRole('button', { name: /^Abrir calendário/ }))
    const c = within(screen.getByRole('dialog', { name: /^Calendário/ })); expect(c.getByRole('heading')).toHaveTextContent('Dezembro de 2026')
    await u.keyboard('{ArrowRight}{ArrowDown}{Enter}'); expect(f).toHaveValue('31/12/26'); expect(screen.getAllByRole('dialog')).toHaveLength(1)
  }, 30_000)

  it('compra todo mês: aberta pelo cartão, lança sozinha uma vez por mês e dá para encerrar', async () => {
    const u = open('/financeiro/contas')
    const box = within((await screen.findByRole('heading', { name: 'Banco do Brasil' })).closest('section')!)
    await u.click(box.getByRole('button', { name: 'Nova compra' })); const d = within(screen.getByRole('dialog', { name: 'Novo lançamento' }))
    expect(d.queryByRole('radiogroup', { name: 'Cartão' })).toBeNull(); expect(d.getByText('BB Visa')).toBeInTheDocument()
    await u.click(d.getByRole('radio', { name: 'Todo mês' })); await u.type(d.getByLabelText('Valor por mês'), '39,90'); await u.type(d.getByLabelText('Descrição'), 'Streaming')
    await u.click(d.getByRole('button', { name: 'Conferir' })); expect(text(d.getByText(/^Confira: /).textContent)).toContain('R$ 39,90 todo mês')
    await u.click(d.getByRole('button', { name: 'Confirmar' })); await gone()
    const of = async () => (await s.purchases(card)).filter((p) => p.description === 'Streaming')
    expect(await of()).toHaveLength(1); expect(await postDue(s, a.asSupabase(), today)).toBe(0)
    // reenvio não cria outra; dois meses depois, faltam só as duas novas, mesmo com dois aparelhos ao mesmo tempo
    await createMonthly(s, a.asSupabase(), { cardId: card, description: 'Streaming', category: 'Lazer', amountCents: 3990, firstDate: today }, today)
    expect((await s.recurrences()).filter((r) => r.description === 'Streaming')).toHaveLength(1)
    const later = lastDayOfMonth(addMonths(month, 2))
    await Promise.all([postDue(s, a.asSupabase(), later), postDue(s, a.asSupabase(), later)]); expect(await of()).toHaveLength(3)
    // excluir a deste mês não deixa ela voltar
    await u.click(screen.getByRole('link', { name: 'Lançamentos' })); await u.click(await screen.findByRole('button', { name: 'Excluir: Streaming' })); await u.click(screen.getByRole('button', { name: 'Confirmar exclusão: Streaming' }))
    await waitFor(async () => expect(await of()).toHaveLength(2)); expect(await postDue(s, a.asSupabase(), later)).toBe(0)
    await u.click(screen.getByRole('link', { name: 'Contas' })); await u.click(await screen.findByRole('button', { name: 'Encerrar: Streaming' })); await u.click(screen.getByRole('button', { name: 'Confirmar encerramento: Streaming' }))
    await waitFor(() => expect(screen.queryByText('Todo mês neste cartão')).toBeNull())
    expect(await postDue(s, a.asSupabase(), lastDayOfMonth(addMonths(month, 4)))).toBe(0); expect(await of()).toHaveLength(2)
    for (const p of await of()) await s.deletePurchase(p.id)
  }, 60_000)

  it('Outros cria uma categoria, que aparece nos próximos lançamentos', async () => {
    const u = open('/financeiro/lancamentos')
    let d = await launch(u, 'Despesa'); expect(d.queryByLabelText(/^Nova categoria/)).toBeNull()
    await u.type(d.getByLabelText('Valor'), '20'); await u.type(d.getByLabelText('Descrição'), 'Ração'); await u.click(d.getByRole('radio', { name: 'Outros' })); await u.type(d.getByLabelText(/^Nova categoria/), ' Pets ')
    await u.click(d.getByRole('button', { name: 'Salvar lançamento' })); await gone()
    const tx = (await s.transactions(today, today)).find((t) => t.description === 'Ração')!; expect(tx.category).toBe('Pets')
    await screen.findByText('Ração')
    d = await launch(u, 'Despesa'); expect(d.getByRole('radio', { name: 'Pets' })).toBeInTheDocument()
    expect([categoryNamed('pets', ['Pets']), categoryNamed('saude', []), categoryNamed(' ', [])]).toEqual(['Pets', 'Saúde', 'Outros'])
    await s.deleteTransaction(tx.id)
    // compra mensal que ainda nem começou também conta
    await createMonthly(s, a.asSupabase(), { cardId: card, description: 'Plano', category: 'Assinaturas', amountCents: 11000, firstDate: addDays(today, 28) }, today)
    expect((await loadMonth(s, a.asSupabase(), month, today)).ownCategories).toEqual(['Assinaturas'])
    await s.setRecurrenceArchived((await s.recurrences()).find((r) => r.description === 'Plano')!.id, true)
  }, 30_000)

  it('compra de outro mês aparece no mês da fatura; saldo negativo e fatura vencida avisam', async () => {
    const id = await s.createAccount({ name: 'Santander', bank: 'Santander', initialBalanceCents: -10817, referenceDate: addDays(today, -60) })
    await s.createCard({ name: 'Santander', bank: 'Santander', accountId: id, hasCredit: true, closingDay: 1, dueDay: 2, paymentAccountId: id, limitCents: null })
    const c = (await s.cards()).find((x) => x.accountId === id)!
    const buy = crypto.randomUUID(); const before = addMonths(month, -1)
    await s.registerPurchase({ id: buy, cardId: c.id, description: 'Fatura antiga', category: 'Lazer', installmentsTotal: 1, totalCents: 26000, purchaseDate: `${before}-10`, firstInvoiceMonth: `${before}-01` })
    // em vez do relógio: a fatura do mês passado está sempre vencida
    const past = await loadMonth(s, a.asSupabase(), month, today)
    expect(moneyAlerts(past.balances, past.invoices, today)).toMatchObject({ negative: [{ name: 'Santander', availableCents: -10817 }], late: [{ cardName: 'Santander', openCents: 26000 }] })
    await s.deletePurchase(buy)
    await s.registerPurchase({ cardId: c.id, description: 'Fatura Santander', category: 'Lazer', installmentsTotal: 1, totalCents: 26000, purchaseDate: `${before}-10`, firstInvoiceMonth: `${month}-01` })
    const u = open('/financeiro')
    expect(await screen.findByText('Santander está negativo')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Minimizar avisos' })); expect(screen.queryByText('Santander está negativo')).toBeNull(); expect(screen.getByRole('heading', { name: /^Atenção/ })).toHaveTextContent('aviso')
    await u.click(screen.getByRole('button', { name: 'Mostrar avisos' })); expect(screen.getByText('Santander está negativo')).toBeInTheDocument()
    await u.click(screen.getByRole('link', { name: 'Lançamentos' }))
    const row = (await screen.findByText('Fatura Santander')).closest('li')!; expect(row).toHaveTextContent(`compra de ${shortDate(`${before}-10`)}`)
    // a lista e o Saiu falam do mesmo dinheiro
    const d = await loadMonth(s, a.asSupabase(), month, today); expect(d.installments.find((i) => i.title === 'Fatura Santander')?.cents).toBe(26000)
    await u.click(within(row).getByRole('button', { name: 'Excluir: Fatura Santander' })); await u.click(within(row).getByRole('button', { name: /^Confirmar/ }))
    await waitFor(() => expect(screen.queryByText('Fatura Santander')).toBeNull())
    await s.setAccountArchived(id, true)
  }, 30_000)

  it('Resumo: no mês atual mostra o saldo das contas; nos outros, o que sobrou', async () => {
    const u = open('/financeiro')
    const sum = (await s.balances(today)).filter((b) => !b.archived).reduce((x, b) => x + b.availableCents, 0)
    expect(text((await screen.findByText('Saldo hoje')).parentElement!.textContent)).toBe(`Saldo hoje${text(formatCents(sum))}`)
    await u.click(screen.getByRole('button', { name: 'Mês anterior' })); expect(await screen.findByText('Sobrou')).toBeInTheDocument(); expect(screen.queryByText('Saldo hoje')).toBeNull()
  })

  it('filtra os lançamentos pelas categorias do mês', async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()]
    await s.createTransaction({ id: ids[0], kind: 'despesa', accountId: bb, amountCents: 1500, occurredOn: today, description: 'Banho do cão', category: 'Pets' })
    await s.createTransaction({ id: ids[1], kind: 'despesa', accountId: bb, amountCents: 2500, occurredOn: today, description: 'Areia', category: 'Pets' })
    // compra no crédito entra pela categoria dela
    const buy = crypto.randomUUID(); await s.registerPurchase({ id: buy, cardId: card, description: 'Coleira', category: 'Acessórios', installmentsTotal: 1, totalCents: 900, purchaseDate: today, firstInvoiceMonth: `${addMonths(month, 1)}-01` })
    const u = open('/financeiro/lancamentos')
    const f = within(await screen.findByRole('radiogroup', { name: 'Filtrar por categoria' })); expect(f.getByRole('radio', { name: 'Todas' })).toBeChecked()
    await u.click(f.getByRole('radio', { name: 'Acessórios' })); expect(screen.getByText('Coleira')).toBeInTheDocument(); expect(screen.getAllByRole('button', { name: /^Excluir: / })).toHaveLength(1); await u.click(f.getByRole('radio', { name: 'Todas' }))
    const before = screen.getAllByRole('button', { name: /^Excluir: / }).length
    await u.click(f.getByRole('radio', { name: 'Pets' })); expect(screen.getAllByRole('button', { name: /^Excluir: / })).toHaveLength(2); expect(text(screen.getByText(/^Pets: /).textContent)).toBe('Pets: 2 lançamentos, R$ 40,00')
    // sem mais nada na categoria, volta para Todas
    for (const name of ['Areia', 'Banho do cão']) { await u.click(screen.getByRole('button', { name: `Excluir: ${name}` })); await u.click(screen.getByRole('button', { name: `Confirmar exclusão: ${name}` })); await waitFor(() => expect(screen.queryByText(name)).toBeNull()) }
    await waitFor(() => expect(screen.queryByRole('radio', { name: 'Pets' })).toBeNull()); expect(f.getByRole('radio', { name: 'Todas' })).toBeChecked()
    expect(screen.getAllByRole('button', { name: /^Excluir: / })).toHaveLength(before - 2); await s.deletePurchase(buy)
  }, 30_000)

  it('paga antes da data: passa a valer hoje', async () => {
    const id = crypto.randomUUID(); await s.createTransaction({ id, kind: 'despesa', accountId: bb, amountCents: 1000, occurredOn: addDays(today, 20), status: 'pendente', description: 'Adiantada' })
    await settle(s, (await s.transactionById(id))!, today)
    expect(await s.transactionById(id)).toMatchObject({ occurredOn: today, status: 'efetivado' }); await s.deleteTransaction(id)
    expect([invoiceDue(31, '2027-02-01'), invoiceDue(8, '2027-01-01')]).toEqual(['2027-02-28', '2027-01-08'])
  })

  it('outra conta não vê nada', async () => {
    cleanup(); localStorage.clear()
    open('/financeiro', new TestClient(db, B))
    expect(await screen.findByRole('heading', { name: 'Nenhuma conta cadastrada' })).toBeInTheDocument()
  })
})
