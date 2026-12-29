import { useState, type FormEvent } from 'react'
import { NavLink, useLocation, useNavigate, useParams } from 'react-router'
import { useLife } from '../data/LifeProvider'
import { cashCents, CATEGORY_COLOR, invoiceDue, isOpen, loadMonth, moneyAlerts, monthTotals, nextMonths, settle, type MoneyAlerts, type MonthData } from '../data/money'
import { confirmExpected, expected, type Expected } from '../data/confirm'
import { deleteMonthly } from '../data/monthly'
import { moneyError, useMoney, useMoneyData } from '../data/MoneyProvider'
import { TX_LABEL, txSign, type Account, type PiggyBalance, type Purchase, type Recurrence, type Transaction } from '../data/moneyTypes'
import { addDays, monthName, monthTitle, shortDate } from '../lib/dates'
import { accountCreditCard } from '../raiz/financeiro/domain/card'
import { accountFlows, cardLimitEstimate, monthsLabel, parcelsLabel } from '../raiz/financeiro/domain/cards'
import { addMonths, formatMonth, monthKey } from '../raiz/financeiro/domain/dates'
import { isOverdue } from '../raiz/financeiro/domain/invoices'
import { centsToInput, formatCents, parseMoney } from '../raiz/financeiro/domain/money'
import { DateField } from '../ui/DateField'
import { MoneyInput } from '../ui/MoneyInput'
import { Bar, Dialog, Icon, Pills, Ring } from '../ui/kit'
import { LAUNCH, LaunchDialog, STATUS, type Status, type LaunchKind, type LaunchStart } from '../ui/LaunchDialog'
import { AccountDialog, MonthDialog, ReserveDialog } from '../ui/MoneyDialogs'
import { usePageMenu } from '../ui/PageMenu'
import { Header } from './Header'

const TABS = { '': 'Resumo', lancamentos: 'Lançamentos', contas: 'Contas', reservas: 'Reservas', projecao: 'Projeção' } as const
type Tab = keyof typeof TABS
const SECTIONS = Object.keys(TABS) as Tab[]
const plain = (cents: number) => (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })

export function Dinheiro() {
  const { aba = '' } = useParams()
  const tab: Tab = aba in TABS ? (aba as Tab) : ''
  const { today } = useLife()
  const money = useMoney()
  const navigate = useNavigate()
  const { state, pathname } = useLocation() as { state: { launch?: LaunchStart } | null; pathname: string }
  const [month, setMonth] = useState(monthKey(today))
  const { data, error, reload } = useMoneyData(`${month}|${today}`, ({ service, db }) => loadMonth(service, db, month, today))
  const [form, setForm] = useState<LaunchStart | null>(null)
  const [account, setAccount] = useState<{ a: Account | null } | null>(null)
  const [reserve, setReserve] = useState<{ p: PiggyBalance | null } | null>(null)
  // "mercado 45,90" no campo Anotar abre o formulário já preenchido
  const launch = form ?? state?.launch ?? null
  const close = () => { setForm(null); if (state?.launch) void navigate(pathname, { replace: true, state: null }) }

  usePageMenu(!money ? null : {
    title: 'Financeiro',
    actions: tab === 'contas' ? [{ label: 'Nova conta', run: () => setAccount({ a: null }) }] : tab === 'reservas' ? [{ label: 'Nova reserva', run: () => setReserve({ p: null }) }] : tab === 'projecao' ? []
      : (Object.keys(LAUNCH) as LaunchKind[]).map((kind) => ({ label: LAUNCH[kind], run: () => setForm({ kind }) })),
    sections: SECTIONS.map((t) => ({ label: TABS[t], to: t ? `/financeiro/${t}` : '/financeiro', current: t === tab })),
  })

  if (!money) {
    return (
      <><Header title="Financeiro" />
        <section className="card"><h2>O Financeiro precisa da sua conta</h2><p className="muted" style={{ marginTop: 6 }}>Entre com a sua conta para ver saldos e lançar. A demonstração não tem banco de dados.</p></section></>
    )
  }
  return (
    <>
      <Header title="Financeiro" sub={<>
        {tab && <span className="phone">{TABS[tab]}{(tab === 'reservas' || tab === 'projecao') && ' · '}</span>}
        {tab === 'reservas' ? 'Posição de hoje' : tab === 'projecao' ? 'Próximos seis meses' : <MonthPicker month={month} onChange={setMonth} />}
      </>} />
      {/* no celular, as seções e o Lançar ficam no botão + */}
      <div className="moneytabs">
        <nav aria-label="Seções do Financeiro">
          {SECTIONS.map((t) => <NavLink key={t} end to={t ? `/financeiro/${t}` : '/financeiro'}>{TABS[t]}</NavLink>)}
        </nav>
        {tab === 'contas' ? <button type="button" className="btn pri" disabled={!data} onClick={() => setAccount({ a: null })}><Icon name="mais" />&nbsp;Nova conta</button>
          : tab === 'reservas' ? <button type="button" className="btn pri" disabled={!data} onClick={() => setReserve({ p: null })}><Icon name="mais" />&nbsp;Nova reserva</button>
            : tab !== 'projecao' && <button type="button" className="btn pri" disabled={!data} aria-label="Novo lançamento" onClick={() => setForm({ kind: 'despesa' })}><Icon name="mais" />&nbsp;Lançar</button>}
      </div>
      {error && <div className="notice" role="alert"><p>{error}</p><button type="button" className="btn" onClick={reload}>Tentar de novo</button></div>}
      {!data ? !error && <p className="muted" role="status">Buscando seus dados…</p>
        : data.accounts.every((a) => a.archived) && tab !== 'contas'
          ? <section className="card"><h2>Nenhuma conta cadastrada</h2><p className="muted" style={{ margin: '6px 0 14px' }}>Comece pela conta em que você recebe. Se ela tiver cartão de crédito, ele entra junto.</p><button type="button" className="btn" onClick={() => setAccount({ a: null })}>Criar a primeira conta</button></section>
          : tab === '' ? <Resumo data={data} open={setForm} />
            : tab === 'lancamentos' ? <Lancamentos data={data} />
              : tab === 'contas' ? <Contas data={data} open={setForm} edit={(a) => setAccount({ a })} />
                : tab === 'reservas' ? <Reservas data={data} open={setForm} edit={(p) => setReserve({ p })} />
                  : <Projecao />}
      {account && data && <AccountDialog account={account.a} card={account.a && accountCreditCard(data.cards, account.a.id)} onClose={() => setAccount(null)} />}
      {reserve && data && <ReserveDialog piggy={reserve.p} accounts={data.accounts} onClose={() => setReserve(null)} />}
      {launch && data && <LaunchDialog start={launch} data={data} onClose={close} />}
    </>
  )
}

/** Mês com uma seta de cada lado. */
function MonthPicker({ month, onChange }: { month: string; onChange(m: string): void }) {
  return (
    <div className="monthpick" role="group" aria-label="Mês">
      <button type="button" className="iconbtn" aria-label="Mês anterior" onClick={() => onChange(addMonths(month, -1))}><Icon name="antes" size={18} /></button>
      <span aria-live="polite">{monthTitle(month)}</span>
      <button type="button" className="iconbtn" aria-label="Próximo mês" onClick={() => onChange(addMonths(month, 1))}><Icon name="depois" size={18} /></button>
    </div>
  )
}

/**
 * No mês atual, o terceiro número é o saldo das contas (`cash`), que é o que a
 * pessoa confere no banco. Nos outros meses, é entrou menos saiu.
 */
export function Totals({ t, cash }: { t: ReturnType<typeof monthTotals>; cash?: number }) {
  const last = cash ?? t.leftCents
  return (
    <>
    <div className="three" style={{ margin: '12px 0 4px' }}>
      <div><div className="muted">Entrou</div><div className="num" style={{ color: 'var(--verde)' }}>{formatCents(t.inCents)}</div></div>
      <div><div className="muted">Saiu</div><div className="num" style={{ color: 'var(--erro)' }}>{formatCents(t.outCents)}</div></div>
      <div><div className="muted">{cash === undefined ? 'Sobrou' : 'Saldo hoje'}</div><div className="num" style={{ color: last < 0 ? 'var(--erro)' : undefined }}>{formatCents(last)}</div></div>
    </div>
    {cash !== undefined && cash !== t.leftCents && <p className="muted" style={{ fontSize: 13 }}>Saldo hoje é a soma das contas. Conta também o que elas já tinham ou deviam antes.</p>}
    </>
  )
}

export function SpendList({ items }: { items: ReturnType<typeof monthTotals>['categories'] }) {
  if (!items.length) return <p className="muted" style={{ marginTop: 12 }}>Nenhum gasto lançado neste mês.</p>
  return (
    <div style={{ marginTop: 16 }}><h3 style={{ fontSize: 15 }}>Gastos por categoria</h3><p className="muted" style={{ fontSize: 13, margin: '2px 0 6px' }}>Tudo o que foi lançado no mês. Compra no crédito entra aqui, mas só conta em Saiu quando a fatura é paga.</p>{items.map((c) => (
      <div className="spend" key={c.name}><span>{c.name}</span><Bar ratio={c.cents / items[0].cents} color={CATEGORY_COLOR[c.name] ?? 'var(--muted)'} /><span className="num">{formatCents(c.cents)}</span></div>
    ))}</div>
  )
}

/** Conta no vermelho e fatura vencida. Sem nada disso, não ocupa lugar. */
export function Alerts({ alerts: { negative, late }, pay }: { alerts: MoneyAlerts; pay?(i: MoneyAlerts['late'][number]): void }) {
  if (!negative.length && !late.length) return null
  const line = (key: string, text: string, sub: string, cents: number, action?: () => void) => (
    <li className="row" key={key}><span className="grow">{text}<small>{sub}</small></span><span className="num" style={{ fontSize: 15, color: 'var(--erro)' }}>{formatCents(cents)}</span>
      {action && <button type="button" className="btn" aria-label={`Pagar: ${text}`} onClick={action}>Pagar</button>}</li>
  )
  return (
    <ul className="alerts" aria-label="Atenção">
      {negative.map((b) => line(b.accountId, `${b.name} está negativo`, 'saldo de hoje', b.availableCents))}
      {late.map((i) => line(`${i.cardId}${i.month}`, `Fatura ${i.cardName} vencida`, `venceu ${shortDate(i.dueDate)}, falta pagar`, i.openCents, pay && (() => pay(i))))}
    </ul>
  )
}

const FOLDED = 'life:atencao-minimizada'
/** O quadro Atenção, que dá para minimizar. A escolha fica neste aparelho. */
function AttentionCard({ alerts, pay }: { alerts: MoneyAlerts; pay(i: MoneyAlerts['late'][number]): void }) {
  const [folded, setFolded] = useState(() => { try { return localStorage.getItem(FOLDED) === '1' } catch { return false } })
  const toggle = () => { setFolded(!folded); try { localStorage.setItem(FOLDED, folded ? '0' : '1') } catch { /* sem armazenamento: vale só agora */ } }
  const n = alerts.negative.length + alerts.late.length
  return (
    <section className="card attention">
      <div className="cardhead">
        <h2 className="dothead">Atenção{folded && <small className="muted"> · {n === 1 ? '1 aviso' : `${n} avisos`}</small>}</h2>
        <button type="button" className="iconbtn" aria-expanded={!folded} aria-label={folded ? 'Mostrar avisos' : 'Minimizar avisos'} onClick={toggle}><Icon name="baixo" size={18} /></button>
      </div>
      {!folded && <Alerts alerts={alerts} pay={pay} />}
    </section>
  )
}

function Resumo({ data, open }: { data: MonthData; open(l: LaunchStart): void }) {
  const { today } = useLife()
  const t = monthTotals(data, today)
  // o que ainda não aconteceu fica em Falta confirmar
  const recent = useRows(data).filter((r) => r.date <= today && r.tx?.status !== 'pendente' && !r.unpaid).slice(0, 6)
  const waiting = expected(data, today)
  const alerts = moneyAlerts(data.balances, data.invoices, today)
  const pay = (i: MoneyAlerts['late'][number]) => { const c = data.cards.find((x) => x.id === i.cardId); open({ kind: 'fatura', cardId: i.cardId, accountId: c?.paymentAccountId ?? c?.accountId ?? undefined, invoiceMonth: i.month, value: centsToInput(i.openCents) }) }
  return (
    <>
      {(alerts.negative.length > 0 || alerts.late.length > 0) && <AttentionCard alerts={alerts} pay={pay} />}
      <div className="moneyhome">
        <section className="card">
          <h2 className="dothead">Para onde foi o dinheiro</h2>
          <Totals t={t} cash={data.month === today.slice(0, 7) ? cashCents(data.balances) : undefined} />
          <SpendList items={t.categories} />
        </section>
        <div className="stack">
        {waiting.length > 0 && <ConfirmCard items={waiting} open={open} />}
        {(recent.length > 0 || !waiting.length) && <section className="card">
          <div className="cardhead"><h2 className="dothead">Últimas movimentações</h2><NavLink className="btn quiet" to="/financeiro/lancamentos">Ver todas</NavLink></div>
          {recent.length === 0 ? <p className="muted">Nada lançado neste mês.</p>
            : <ul>{recent.map((r) => (
              <li className="row move" key={r.id}><span className="emoji" aria-hidden="true">{moveEmoji(r.title, r.label)}</span>
                <span className="grow">{r.title}<small>{r.date === today ? 'Hoje' : r.date === addDays(today, -1) ? 'Ontem' : shortDate(r.date)} · {r.label}</small></span>
                <span className="num" style={{ fontSize: 15, color: r.income ? 'var(--verde)' : undefined }}>{r.income ? r.value : r.value.replace('− ', '')}</span></li>
            ))}</ul>}
        </section>}
        </div>
      </div>
    </>
  )
}

/** O que está previsto para o mês e só conta depois do "Já paguei" ou "Já recebi". */
function ConfirmCard({ items, open }: { items: Expected[]; open(l: LaunchStart): void }) {
  const { today, say } = useLife()
  const { service } = useMoney()!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sum = (income: boolean) => items.filter((e) => e.income === income).reduce((x, e) => x + e.cents, 0)
  async function confirm(e: Expected) {
    if (e.how.kind === 'fatura') return open({ kind: 'fatura', cardId: e.how.cardId, accountId: e.how.accountId, invoiceMonth: e.how.month, value: centsToInput(e.how.openCents) })
    setBusy(true); setError('')
    try { await confirmExpected(service, e, today); say(e.income ? 'Marcada como recebida' : 'Marcada como paga') } catch (err) { setError(moneyError(err)) } finally { setBusy(false) }
  }
  return (
    <section className="card">
      <h2 className="dothead">Falta confirmar</h2>
      <p className="muted" style={{ marginTop: 6 }}>{[sum(false) > 0 && `A pagar ${formatCents(sum(false))}`, sum(true) > 0 && `A receber ${formatCents(sum(true))}`].filter(Boolean).join(' · ')}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <ul style={{ marginTop: 6 }}>{items.map((e) => (
        <li key={e.key}>
          <div className="row owed" style={{ flexWrap: 'wrap' }}>
            <span className="grow">{e.title}<small>{[`${e.late ? (e.income ? 'era para' : 'venceu') : e.income ? 'previsto para' : 'vence'} ${shortDate(e.date)}`, e.account].filter(Boolean).join(' · ')}</small></span>
            <span className="num" style={{ fontSize: 15, color: e.income ? 'var(--verde)' : undefined }}>{formatCents(e.cents)}</span>
            {/* fatura só com previsões ainda não tem o que pagar */}
            {(e.how.kind !== 'fatura' || e.how.openCents > 0) && <button type="button" className="btn" disabled={busy} aria-label={`${e.income ? 'Já recebi' : 'Já paguei'}: ${e.title}`} onClick={() => void confirm(e)}>{e.income ? 'Já recebi' : 'Já paguei'}</button>}
          </div>
          {e.parts.length > 0 && <ul className="inside">{e.parts.map((p) => <li key={p.key}><span>{p.title}{p.forecast && <small> · previsto</small>}</span><span>{formatCents(p.cents)}</span></li>)}</ul>}
        </li>
      ))}</ul>
    </section>
  )
}

/** Desenho da movimentação: primeiro pelo nome, depois pela categoria ou tipo. */
const EMOJI: [RegExp, string][] = [
  [/uber|t[aá]xi|ônibus|onibus/i, '🚕'], [/gasolina|combust|posto/i, '⛽'], [/moto/i, '🏍️'], [/academia|treino/i, '🏋️'], [/cinema|filme/i, '🍿'], [/lanche|lache|pizza|restaurante|ifood|almo[cç]o/i, '🍔'],
  [/netflix|spotify|streaming|assinatura/i, '📺'], [/sal[aá]rio/i, '💼'], [/farm[aá]cia|rem[eé]dio/i, '💊'], [/^luz|energia/i, '💡'], [/internet|celular/i, '📱'], [/curso|p[oó]s-|faculdade|livro/i, '📚'],
]
const LABEL_EMOJI: Record<string, string> = { Mercado: '🛒', Transporte: '🚗', Casa: '🏠', Estudos: '📚', Saúde: '🩺', Lazer: '🎉', Receita: '💰', [TX_LABEL.transferencia]: '🔁', [TX_LABEL.pagamento_fatura]: '💳', [TX_LABEL.guardar]: '🐷', [TX_LABEL.resgatar]: '🐷', Crédito: '💳' }
const moveEmoji = (title: string, label: string) => EMOJI.find(([re]) => re.test(title))?.[1] ?? LABEL_EMOJI[label] ?? '🧾'

interface Line { id: string; date: string; title: string; detail: string; /** Só a categoria ou o tipo. */ label: string; /** Categoria do gasto; vazio no que não é gasto (receita, transferência, fatura paga). */ group: string; cents: number; value: string; income: boolean; tx?: Transaction; purchase?: Purchase; /** Excluir apaga esta compra. */ /** Compra de outro mês cuja fatura ainda não foi paga. */ unpaid?: boolean; bought?: { id: string; monthly?: { recurrenceId: string; month: string } | null } }
/** Lançamentos e compras no crédito do mês, e o que foi comprado antes e cai na fatura deste mês. */
function useRows(data: MonthData): Line[] {
  const { today } = useLife()
  const account = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? ''
  const card = (id: string | null) => data.cards.find((c) => c.id === id)
  const due = (p: Purchase) => { const c = card(p.cardId); const m = p.installments[0]?.invoiceMonth; return c?.dueDay && m ? `, vence ${shortDate(invoiceDue(c.dueDay, m))}` : '' }
  const txs = data.transactions.map((t): Line => {
    const state = t.status === 'pendente' ? 'pendente' : t.occurredOn > today ? 'agendado' : ''
    const where = t.kind === 'transferencia' ? `${account(t.accountId)} para ${account(t.toAccountId)}` : account(t.accountId)
    const sign = t.kind === 'receita' ? '+ ' : t.kind === 'despesa' ? '− ' : ''
    return {
      id: t.id, date: t.occurredOn, title: t.description || TX_LABEL[t.kind], value: sign + formatCents(t.amountCents), income: txSign(t.kind) > 0, tx: t, cents: t.amountCents, group: t.kind === 'despesa' ? t.category?.trim() || 'Outros' : '',
      label: t.kind === 'despesa' ? t.category || 'Outros' : TX_LABEL[t.kind],
      detail: [t.kind === 'despesa' ? t.category || 'Despesa' : t.kind === 'pagamento_fatura' ? `Fatura de ${monthName(t.invoiceMonth!)}` : TX_LABEL[t.kind], where, state].filter(Boolean).join(' · '),
    }
  })
  const buys = data.purchases.map((p): Line => ({
    group: data.purchaseCategory.get(p.id) ?? 'Outros', cents: p.installments.reduce((a, i) => a + i.amountCents, 0),
    id: p.id, date: p.purchaseDate!, title: p.description, income: false, purchase: p, bought: { id: p.id, monthly: data.monthly.get(p.id) }, label: 'Crédito',
    value: formatCents(p.installments.reduce((a, i) => a + i.amountCents, 0)),
    detail: `${data.purchaseCategory.get(p.id) ?? 'Outros'} · Crédito, ${card(p.cardId)?.name ?? 'cartão'} · ${data.monthly.has(p.id) ? 'todo mês' : parcelsLabel(p)} · fatura ${monthsLabel(p.installments.map((i) => i.invoiceMonth))}${due(p)}`,
  }))
  const here = new Set(data.purchases.map((p) => p.id))
  // fica no dia do vencimento, que é quando pesa neste mês
  const billed = data.installments.filter((i) => !here.has(i.purchaseId)).map((i): Line => {
    const c = card(i.cardId)
    const day = c?.dueDay ? invoiceDue(c.dueDay, data.month) : `${data.month}-01`
    const unpaid = (data.invoices.find((x) => x.cardId === i.cardId && monthKey(x.month) === data.month)?.openCents ?? 0) > 0
    return {
      unpaid, id: `${i.purchaseId}#${i.number}`, date: day, title: i.title, income: false, label: 'Crédito', group: i.category, cents: i.cents, value: formatCents(i.cents), bought: i.total === 1 ? { id: i.purchaseId, monthly: i.monthly } : undefined,
      detail: [i.category, unpaid ? 'fatura vence nesse dia, falta pagar' : 'fatura paga', c?.name, i.total > 1 && `parcela ${i.number} de ${i.total}`, i.monthly && 'todo mês', i.boughtOn && `compra de ${shortDate(i.boughtOn)}`].filter(Boolean).join(' · '),
    }
  })
  return [...txs, ...buys, ...billed].sort((a, b) => b.date.localeCompare(a.date))
}

function Lancamentos({ data }: { data: MonthData }) {
  const all = useRows(data)
  // só as categorias usadas no mês
  const groups = [...new Set(all.map((r) => r.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const [picked, setPicked] = useState('')
  const group = groups.includes(picked) ? picked : ''
  const rows = group ? all.filter((r) => r.group === group) : all
  const { say, today } = useLife()
  const { service } = useMoney()!
  const waiting = (kind: Transaction['kind']) => data.transactions.filter((t) => t.kind === kind && isOpen(t, today)).reduce((x, t) => x + t.amountCents, 0)
  const [toPay, toGet] = [waiting('despesa'), waiting('receita')]
  const [ask, setAsk] = useState<string | null>(null)
  const [edit, setEdit] = useState<Transaction | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(done: string, op: () => Promise<unknown>) {
    setBusy(true); setError('')
    try { await op(); say(done) } catch (e) { setError(moneyError(e)) } finally { setBusy(false); setAsk(null) }
  }
  return (
    <section className="card">
      <div className="filterhead">
        <h2>Lançamentos</h2>
        {groups.length > 0 && <div className="pills" role="radiogroup" aria-label="Filtrar por categoria">
          {['', ...groups].map((g) => <button key={g} type="button" role="radio" aria-checked={g === group} className="pill" onClick={() => setPicked(g)}>{g || 'Todas'}</button>)}
        </div>}
      </div>
      {group && <p className="muted" role="status" style={{ marginTop: 10 }}>{group}: {rows.length === 1 ? '1 lançamento' : `${rows.length} lançamentos`}, {formatCents(rows.reduce((x, r) => x + r.cents, 0))}</p>}
      {!group && (toPay > 0 || toGet > 0) && <p className="muted" style={{ marginTop: 6 }}>{[toPay > 0 && `Falta pagar ${formatCents(toPay)}`, toGet > 0 && `Falta receber ${formatCents(toGet)}`].filter(Boolean).join(' · ')} neste mês, sem contar faturas.</p>}
      {error && <p className="error" role="alert" style={{ marginTop: 8 }}>{error}</p>}
      {rows.length === 0 && <p className="muted" style={{ marginTop: 6 }}>Nada lançado neste mês.</p>}
      <ul style={{ marginTop: 6 }}>
        {rows.map((r) => {
          const editable = r.tx && (r.tx.kind === 'receita' || r.tx.kind === 'despesa') && r.tx.source === 'manual' ? r.tx : null
          const body = <><span>{r.title}</span><small>{shortDate(r.date)} · {r.detail}</small></>
          return (
            <li className={editable && isOpen(editable, today) ? 'row owed' : 'row'} key={r.id} style={{ flexWrap: 'wrap' }}>
              {editable ? <button type="button" className="grow" aria-label={`Editar ${r.title}`} onClick={() => setEdit(editable)}>{body}</button> : <span className="grow">{body}</span>}
              <span className="num" style={{ fontSize: 15, color: r.income ? 'var(--verde)' : undefined }}>{r.value}</span>
              {editable && isOpen(editable, today) ? <button type="button" className="btn" disabled={busy} aria-label={`${editable.kind === 'despesa' ? 'Já paguei' : 'Já recebi'}: ${r.title}`} onClick={() => void run(editable.kind === 'despesa' ? 'Marcada como paga' : 'Marcada como recebida', () => settle(service, editable, today))}>{editable.kind === 'despesa' ? 'Já paguei' : 'Já recebi'}</button>
                : r.tx?.status === 'pendente' && r.date <= today && <button type="button" className="btn quiet" disabled={busy} onClick={() => void run('Efetivado', () => service.setTransactionStatus(r.id, 'efetivado'))}>Efetivar</button>}
              {(r.tx || r.bought) && !data.piggies.some((p) => p.deleted && p.id === r.tx?.piggyBankId) && <button type="button" className={ask === r.id ? 'btn danger' : 'btn quiet'} disabled={busy} aria-label={`${ask === r.id ? 'Confirmar exclusão' : 'Excluir'}: ${r.title}`} onBlur={() => setAsk((a) => (a === r.id ? null : a))}
                onClick={() => (ask === r.id ? void run('Lançamento excluído', () => (r.bought ? (r.bought.monthly ? deleteMonthly(service, r.bought.id, r.bought.monthly) : service.deletePurchase(r.bought.id)) : service.deleteTransaction(r.id))) : setAsk(r.id))}>{ask === r.id ? 'Confirmar' : 'Excluir'}</button>}
            </li>
          )
        })}
      </ul>
      {edit && <EditDialog tx={edit} onClose={() => setEdit(null)} />}
    </section>
  )
}

function EditDialog({ tx, onClose }: { tx: Transaction; onClose(): void }) {
  const { service } = useMoney()!
  const { say, today } = useLife()
  const [status, setStatus] = useState<Status>(tx.status)
  const [text, setText] = useState(tx.description ?? '')
  const [value, setValue] = useState(centsToInput(tx.amountCents))
  const [date, setDate] = useState(tx.occurredOn)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(e: FormEvent) {
    e.preventDefault()
    const cents = parseMoney(value)
    if (!cents || cents <= 0) return setError('Digite o valor. Ex.: 45,90')
    if (!date) return setError('Escolha a data.')
    setBusy(true)
    try { await service.updateTransaction(tx.id, { description: text, amountCents: cents, occurredOn: date }); if (status !== tx.status) await service.setTransactionStatus(tx.id, status); say('Salvo'); onClose() } catch (err) { setError(moneyError(err)); setBusy(false) }
  }
  return (
    <Dialog label="Editar lançamento" onClose={onClose}>
      <form className="sheet" onSubmit={(e) => void save(e)} noValidate>
        <div className="cardhead"><h2>Editar {TX_LABEL[tx.kind].toLowerCase()}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <Pills<Status> label="Situação" options={STATUS} value={status} onChange={setStatus} />
        <label className="field">Descrição<input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={120} /></label>
        <div className="two">
          <label className="field">Valor<MoneyInput value={value} onChange={setValue} /></label>
          <DateField label="Data" value={date} onChange={setDate} />
        </div>
        {status === 'pendente' ? <p className="muted">Fica fora do saldo até você marcar como {tx.kind === 'despesa' ? 'paga' : 'recebida'}.</p>
          : date > today && <p className="muted">Como a data ainda não chegou, entra no saldo sozinha em {shortDate(date)}.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Gravando…' : 'Salvar'}</button>
      </form>
    </Dialog>
  )
}

function Contas({ data, open, edit }: { data: MonthData; open(l: LaunchStart): void; edit(a: Account): void }) {
  const { today, say } = useLife()
  const { service } = useMoney()!
  const [error, setError] = useState('')
  const archived = data.accounts.filter((a) => a.archived)
  const back = async (a: Account) => { try { await service.setAccountArchived(a.id, false); say('Conta de volta à lista') } catch (e) { setError(moneyError(e)) } }
  return (
    <>
    {data.balances.every((b) => b.archived) && <section className="card"><h2>Nenhuma conta na lista</h2><p className="muted" style={{ marginTop: 6 }}>Crie a primeira em Nova conta.</p></section>}
    <div className="half">
      {data.balances.filter((b) => !b.archived).map((b) => {
        const flow = accountFlows(b.accountId, data.transactions, data.piggies, today, b.referenceDate)
        const card = accountCreditCard(data.cards, b.accountId)
        const limit = card && cardLimitEstimate(card, data.invoices)
        const due = card && data.invoices.filter((i) => i.cardId === card.id && i.openCents > 0).sort((x, y) => x.month.localeCompare(y.month))[0]
        return (
          <section className="card stack" style={{ gap: 16 }} key={b.accountId}>
            <div><div className="cardhead"><h2>{b.name}</h2><button type="button" className="btn quiet" aria-label={`Editar ${b.name}`} onClick={() => edit(data.accounts.find((a) => a.id === b.accountId)!)}>Editar</button></div><p className="num" style={{ fontSize: 28, marginTop: 6, color: b.availableCents < 0 ? 'var(--erro)' : undefined }}>{formatCents(b.availableCents)}</p>
              <p className="muted">{b.reservedCents > 0 && `${formatCents(b.reservedCents)} guardados nela. `}Entrou {formatCents(flow.inCents)} e saiu {formatCents(flow.outCents)} em {monthName(data.month)}</p></div>
            {card && limit ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, borderTop: '1px solid var(--line)', paddingTop: 16 }}>
                  {limit.limitCents ? <Ring ratio={limit.committedCents / limit.limitCents} color="var(--mar)" size={84} font={18} /> : null}
                  <div style={{ minWidth: 0 }}><b style={{ fontWeight: 600 }}>Limite usado</b>
                    <p className="muted">{formatCents(limit.committedCents)}{limit.limitCents ? ` de ${formatCents(limit.limitCents)}` : '. Limite não informado'}</p>
                    <p className="muted">{due ? <>{isOverdue(due, today) ? 'Fatura atrasada' : 'Próxima fatura'}: {formatCents(due.openCents)}, {isOverdue(due, today) ? 'venceu' : 'vence'} {shortDate(due.dueDate)}</> : 'Nenhuma fatura em aberto'}</p></div>
                </div>
                <div className="pairbtn">
                  <button type="button" className="btn" onClick={() => open({ kind: 'compra', cardId: card.id })}>Nova compra</button>
                  <button type="button" className="btn" onClick={() => open({ kind: 'fatura', cardId: card.id, accountId: card.paymentAccountId ?? b.accountId, ...(due ? { invoiceMonth: due.month, value: centsToInput(due.openCents) } : {}) })}>Pagar fatura</button>
                </div>
                <MonthlyList title="Todo mês neste cartão" items={data.recurrences.filter((r) => !r.archived && r.cardId === card.id)} />
              </>
            ) : <p className="muted" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>Sem cartão de crédito. Compra no débito é uma despesa desta conta.</p>}
            <MonthlyList title="Todo mês nesta conta" items={data.recurrences.filter((r) => !r.archived && !r.cardId && r.accountId === b.accountId)} />
          </section>
        )
      })}
    </div>
    {archived.length > 0 && <section className="card"><h2>Arquivadas</h2>{error && <p className="error" role="alert">{error}</p>}
      <ul style={{ marginTop: 6 }}>{archived.map((a) => <li className="row" key={a.id}><span className="grow">{a.name}</span><button type="button" className="btn quiet" onClick={() => void back(a)}>Reativar</button></li>)}</ul></section>}
    </>
  )
}

/** O que se repete todo mês no cartão ou na conta, com o botão de encerrar. */
function MonthlyList({ title, items }: { title: string; items: Recurrence[] }) {
  const { service } = useMoney()!
  const { say } = useLife()
  const [ask, setAsk] = useState<string | null>(null)
  const [error, setError] = useState('')
  if (!items.length) return null
  const end = async (r: Recurrence) => { try { await service.setRecurrenceArchived(r.id, true); say('Encerrada. O que já foi cobrado continua') } catch (e) { setError(moneyError(e)) } finally { setAsk(null) } }
  return (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
      <div className="cardhead"><b style={{ fontWeight: 600 }}>{title}</b>{items.every((r) => r.kind === 'despesa') && <span className="num" style={{ fontSize: 15 }}>{formatCents(items.reduce((x, r) => x + r.amountCents, 0))}</span>}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <ul>{items.map((r) => (
        <li className="row" key={r.id}><span className="grow">{r.description}<small>{r.kind === 'receita' && 'entra '}dia {r.dayOfMonth}{r.endMonth && `, até ${formatMonth(r.endMonth)}`}</small></span><span className="num" style={{ fontSize: 15 }}>{formatCents(r.amountCents)}</span>
          <button type="button" className={ask === r.id ? 'btn danger' : 'btn quiet'} aria-label={`${ask === r.id ? 'Confirmar encerramento' : 'Encerrar'}: ${r.description}`} onBlur={() => setAsk((a) => (a === r.id ? null : a))} onClick={() => (ask === r.id ? void end(r) : setAsk(r.id))}>{ask === r.id ? 'Confirmar' : 'Encerrar'}</button></li>
      ))}</ul>
    </div>
  )
}

function Reservas({ data, open, edit }: { data: MonthData; open(l: LaunchStart): void; edit(p: PiggyBalance): void }) {
  const piggies = data.piggies.filter((p) => !p.archived)
  const archived = data.piggies.filter((p) => p.archived && !p.deleted)
  const investments = data.investments.filter((i) => !i.archived)
  return (
    <>
      {piggies.length === 0 && <section className="card"><h2>Nenhuma reserva</h2><p className="muted" style={{ marginTop: 6 }}>Crie a primeira em Nova reserva. Pode ter meta, prazo e quanto guardar por mês.</p></section>}
      <div className="half">
        {piggies.map((p) => (
          <section className="card stack" style={{ gap: 18 }} key={p.id}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18 }}>
              {p.goalCents ? <Ring ratio={p.balanceCents / p.goalCents} color="var(--mar)" size={104} font={22} /> : null}
              <div style={{ flex: '1 1 160px', minWidth: 0 }}><div className="cardhead"><h2>{p.name}</h2><button type="button" className="btn quiet" aria-label={`Editar ${p.name}`} onClick={() => edit(p)}>Editar</button></div><p className="num" style={{ fontSize: 23, marginTop: 6 }}>{formatCents(p.balanceCents)}</p>
                <p className="muted">{p.goalCents ? `de ${formatCents(p.goalCents)}${p.goalDate ? ` até ${monthName(p.goalDate)}` : ''}` : 'sem meta definida'}</p></div>
            </div>
            <div className="pairbtn"><button type="button" className="btn" onClick={() => open({ kind: 'guardar', piggyId: p.id })}>Guardar</button><button type="button" className="btn" onClick={() => open({ kind: 'resgatar', piggyId: p.id })}>Resgatar</button></div>
          </section>
        ))}
      </div>
      {archived.length > 0 && (
        <section className="card"><h2>Arquivadas</h2><p className="muted">Fora dos totais. Abra para desarquivar ou excluir e devolver o dinheiro.</p>
          <ul style={{ marginTop: 6 }}>{archived.map((p) => <li className="row" key={p.id}><span className="grow">{p.name}</span><span className="num" style={{ fontSize: 15 }}>{formatCents(p.balanceCents)}</span><button type="button" className="btn quiet" aria-label={`Abrir ${p.name}`} onClick={() => edit(p)}>Abrir</button></li>)}</ul>
        </section>
      )}
      {investments.length > 0 && (
        <section className="card"><h2>Investimentos</h2><p className="muted">Por enquanto, só consulta: aporte, resgate e valor atual ainda não são feitos aqui.</p>
          <ul style={{ marginTop: 6 }}>{investments.map((i) => <li className="row" key={i.id}><span className="grow">{i.name}{i.institution && <small>{i.institution}</small>}</span><span className="num" style={{ fontSize: 15 }}>{formatCents(i.currentValueCents)}</span></li>)}</ul>
        </section>
      )}
    </>
  )
}

function Projecao() {
  const { today } = useLife()
  const { data, error } = useMoneyData(`projecao|${today}`, ({ service }) => nextMonths(service, today))
  const [open, setOpen] = useState<string | null>(null)
  if (!data) return <p className="muted" role="status">{error ?? 'Calculando…'}</p>
  const shown = data.months.find((m) => m.month === open)
  return (
    <section className="card">
      <h2>Próximos meses</h2>
      <p className="muted" style={{ margin: '6px 0 14px', maxWidth: '62ch' }}>Receitas e contas que se repetem, faturas com as parcelas de cada mês e o que você planejou guardar. O que já foi pago adiantado não entra de novo. Para incluir uma conta fixa ou o salário, use Lançar e escolha Todo mês. Toque num mês para ver de onde vem cada valor, em reais.</p>
      <table className="table tap">
        <thead><tr><th scope="col">Mês</th><th scope="col">Entra</th><th scope="col">A pagar</th><th scope="col">Sobra</th></tr></thead>
        <tbody>{data.months.map((m) => <tr key={m.month} onClick={() => setOpen(m.month)}><th scope="row"><button type="button" aria-label={`Ver ${formatMonth(m.month)}`}>{formatMonth(m.month)}</button></th><td>{plain(m.incomeCents)}</td><td>{plain(m.commitmentsCents)}</td><td style={{ color: m.surplusAfterCents < 0 ? 'var(--rosa)' : undefined }}>{plain(m.surplusAfterCents)}</td></tr>)}</tbody>
      </table>
      {shown && <MonthDialog month={shown} items={data.items} onClose={() => setOpen(null)} />}
    </section>
  )
}
