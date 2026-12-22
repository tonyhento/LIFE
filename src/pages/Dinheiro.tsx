import { useState, type FormEvent } from 'react'
import { NavLink, useLocation, useNavigate, useParams } from 'react-router'
import { useLife } from '../data/LifeProvider'
import { CATEGORY_COLOR, loadMonth, monthTotals, nextMonths, savedCents, toPay, type MonthData } from '../data/money'
import { moneyError, useMoney, useMoneyData } from '../data/MoneyProvider'
import { TX_LABEL, txSign, type Purchase, type Transaction } from '../data/moneyTypes'
import { addDays, monthName, shortDate } from '../lib/dates'
import { accountCreditCard } from '../raiz/financeiro/domain/card'
import { accountFlows, cardLimitEstimate, monthsLabel, parcelsLabel } from '../raiz/financeiro/domain/cards'
import { addMonths, formatMonth, monthKey } from '../raiz/financeiro/domain/dates'
import { isOverdue } from '../raiz/financeiro/domain/invoices'
import { centsToInput, formatCents, parseMoney } from '../raiz/financeiro/domain/money'
import { Bar, Dialog, Icon, Ring } from '../ui/kit'
import { LaunchDialog, type LaunchStart } from '../ui/LaunchDialog'
import { Header } from './Header'

const TABS = { '': 'Resumo', lancamentos: 'Lançamentos', contas: 'Contas', reservas: 'Reservas', projecao: 'Projeção' } as const
type Tab = keyof typeof TABS
const plain = (cents: number) => (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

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
  // "mercado 45,90" no campo Anotar abre o formulário já preenchido
  const launch = form ?? state?.launch ?? null
  const close = () => { setForm(null); if (state?.launch) void navigate(pathname, { replace: true, state: null }) }

  if (!money) {
    return (
      <><Header title="Dinheiro" capture={false} />
        <section className="card"><h2>O Dinheiro usa o Financeiro do Raiz</h2><p className="muted" style={{ marginTop: 6 }}>Entre com a sua conta para ver saldos e lançar. A demonstração não tem banco de dados.</p></section></>
    )
  }
  return (
    <>
      <Header title="Dinheiro" capture={false} sub={tab === 'reservas' ? 'Posição de hoje' : tab === 'projecao' ? 'Próximos seis meses' : `${cap(monthName(month)).split(' de ')[0]} de ${month.slice(0, 4)}`} />
      <div className="moneytabs">
        <nav aria-label="Seções do Dinheiro">
          {(Object.keys(TABS) as Tab[]).map((t) => <NavLink key={t} end className="pill" to={t ? `/dinheiro/${t}` : '/dinheiro'}>{TABS[t]}</NavLink>)}
        </nav>
        <button type="button" className="btn pri" disabled={!data} aria-label="Novo lançamento" onClick={() => setForm({ kind: 'despesa' })}>+ Lançar</button>
      </div>
      {tab !== 'reservas' && tab !== 'projecao' && (
        <div className="months">
          <button type="button" className="icon" aria-label="Mês anterior" onClick={() => setMonth(addMonths(month, -1))}><Icon name="antes" /></button>
          <strong aria-live="polite">{cap(monthName(month))}</strong>
          <button type="button" className="icon" aria-label="Próximo mês" onClick={() => setMonth(addMonths(month, 1))}><Icon name="depois" /></button>
          {tab === '' && data && <span className="chip">Sobrou {formatCents(monthTotals(data, today).leftCents)}</span>}
        </div>
      )}
      {error && <div className="notice" role="alert"><p>{error}</p><button type="button" className="btn" onClick={reload}>Tentar de novo</button></div>}
      {!data ? !error && <p className="muted" role="status">Buscando seus dados…</p>
        : data.accounts.every((a) => a.archived)
          ? <section className="card"><h2>Nenhuma conta cadastrada</h2><p className="muted" style={{ marginTop: 6 }}>Cadastre contas, cartões e cofrinhos no Raiz, em Financeiro. Eles aparecem aqui na hora.</p></section>
          : tab === '' ? <Resumo data={data} />
            : tab === 'lancamentos' ? <Lancamentos data={data} />
              : tab === 'contas' ? <Contas data={data} open={setForm} />
                : tab === 'reservas' ? <Reservas data={data} open={setForm} />
                  : <Projecao />}
      {launch && data && <LaunchDialog start={launch} data={data} onClose={close} />}
    </>
  )
}

export function Totals({ t }: { t: ReturnType<typeof monthTotals> }) {
  return (
    <div className="three" style={{ margin: '12px 0 4px' }}>
      <div><div className="muted">Entrou</div><div className="num" style={{ color: 'var(--verde)' }}>{formatCents(t.inCents)}</div></div>
      <div><div className="muted">Saiu</div><div className="num" style={{ color: 'var(--erro)' }}>{formatCents(t.outCents)}</div></div>
      <div><div className="muted">Sobrou</div><div className="num" style={{ color: t.leftCents < 0 ? 'var(--erro)' : undefined }}>{formatCents(t.leftCents)}</div></div>
    </div>
  )
}

function Resumo({ data }: { data: MonthData }) {
  const { today } = useLife()
  const t = monthTotals(data, today)
  const pay = toPay(data, today)
  const available = data.balances.filter((b) => !b.archived).reduce((a, b) => a + b.availableCents, 0)
  const piggies = data.piggies.filter((p) => !p.archived)
  const saved = savedCents(piggies)
  const goal = piggies.reduce((a, p) => a + (p.goalCents ?? 0), 0)
  const recent = useRows(data).filter((r) => r.date <= today).slice(0, 6)
  return (
    <>
      <div className="moneyhome">
        <section className="card">
          <h2 className="dothead">Para onde foi o dinheiro</h2>
          <Totals t={t} />
          {t.categories.length === 0 ? <p className="muted" style={{ marginTop: 12 }}>Nenhuma despesa neste mês.</p>
            : <div style={{ marginTop: 12 }}>{t.categories.map((c) => (
              <div className="spend" key={c.name}><span>{c.name}</span><Bar ratio={c.cents / t.categories[0].cents} color={CATEGORY_COLOR[c.name] ?? 'var(--muted)'} /><span className="num">{formatCents(c.cents)}</span></div>
            ))}</div>}
        </section>
        <section className="card">
          <div className="cardhead"><h2 className="dothead">Últimas movimentações</h2><NavLink className="btn quiet" to="/dinheiro/lancamentos">Ver todas</NavLink></div>
          {recent.length === 0 ? <p className="muted">Nada lançado neste mês.</p>
            : <ul>{recent.map((r) => (
              <li className="row move" key={r.id}><span className="emoji" aria-hidden="true">{moveEmoji(r.title, r.label)}</span>
                <span className="grow">{r.title}<small>{r.date === today ? 'Hoje' : r.date === addDays(today, -1) ? 'Ontem' : shortDate(r.date)} · {r.label}</small></span>
                <span className="num" style={{ fontSize: 15, color: r.income ? 'var(--verde)' : undefined }}>{r.income ? r.value : r.value.replace('− ', '')}</span></li>
            ))}</ul>}
        </section>
      </div>
      <div className="moneyrest">
        <section className="card"><h2>Disponível hoje</h2><p className="num" style={{ fontSize: 24, marginTop: 6 }}>{formatCents(available)}</p><p className="muted">nas suas contas, fora o que está guardado</p></section>
        <section className="card">
          <h2>A pagar</h2>
          {pay.invoices.length + pay.expenses.length === 0 ? <p className="muted" style={{ marginTop: 6 }}>Nada em aberto neste mês.</p> : (
            <ul style={{ marginTop: 6 }}>
              {pay.invoices.map((i) => <li className="row" key={i.cardId + i.month}><span className="grow">Fatura {i.cardName}<small>{isOverdue(i, today) ? <b style={{ color: 'var(--erro)' }}>venceu {shortDate(i.dueDate)}</b> : `vence ${shortDate(i.dueDate)}`}{i.paidCents > 0 && ' · paga em parte'}</small></span><span className="num" style={{ fontSize: 15 }}>{formatCents(i.openCents)}</span></li>)}
              {pay.expenses.map((e) => <li className="row" key={e.id}><span className="grow">{e.description || 'Despesa'}<small>{e.status === 'pendente' ? 'pendente' : 'agendado'}, {shortDate(e.occurredOn)}</small></span><span className="num" style={{ fontSize: 15 }}>{formatCents(e.amountCents)}</span></li>)}
            </ul>
          )}
        </section>
        {piggies.length > 0 && <section className="card"><h2>Guardado</h2><p className="num" style={{ fontSize: 24, marginTop: 6 }}>{formatCents(saved)}</p>{goal > 0 && <p className="muted">de {formatCents(goal)} somando os cofrinhos</p>}</section>}
      </div>
    </>
  )
}

/** Desenho da movimentação: primeiro pelo nome, depois pela categoria ou tipo. */
const EMOJI: [RegExp, string][] = [
  [/uber|t[aá]xi|ônibus|onibus/i, '🚕'], [/gasolina|combust|posto/i, '⛽'], [/moto/i, '🏍️'], [/academia|treino/i, '🏋️'], [/cinema|filme/i, '🍿'], [/lanche|lache|pizza|restaurante|ifood|almo[cç]o/i, '🍔'],
  [/netflix|spotify|streaming|assinatura/i, '📺'], [/sal[aá]rio/i, '💼'], [/farm[aá]cia|rem[eé]dio/i, '💊'], [/^luz|energia/i, '💡'], [/internet|celular/i, '📱'], [/curso|p[oó]s-|faculdade|livro/i, '📚'],
]
const LABEL_EMOJI: Record<string, string> = { Mercado: '🛒', Transporte: '🚗', Casa: '🏠', Estudos: '📚', Saúde: '🩺', Lazer: '🎉', Receita: '💰', [TX_LABEL.transferencia]: '🔁', [TX_LABEL.pagamento_fatura]: '💳', [TX_LABEL.guardar]: '🐷', [TX_LABEL.resgatar]: '🐷', Crédito: '💳' }
const moveEmoji = (title: string, label: string) => EMOJI.find(([re]) => re.test(title))?.[1] ?? LABEL_EMOJI[label] ?? '🧾'

interface Line { id: string; date: string; title: string; detail: string; /** Só a categoria ou o tipo. */ label: string; value: string; income: boolean; tx?: Transaction; purchase?: Purchase }
/** Lançamentos e compras no crédito do mês, cada um uma vez. */
function useRows(data: MonthData): Line[] {
  const { today } = useLife()
  const account = (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? ''
  const card = (id: string | null) => data.cards.find((c) => c.id === id)?.name ?? 'cartão'
  const txs = data.transactions.map((t): Line => {
    const state = t.status === 'pendente' ? 'pendente' : t.occurredOn > today ? 'agendado' : ''
    const where = t.kind === 'transferencia' ? `${account(t.accountId)} para ${account(t.toAccountId)}` : account(t.accountId)
    const sign = t.kind === 'receita' ? '+ ' : t.kind === 'despesa' ? '− ' : ''
    return {
      id: t.id, date: t.occurredOn, title: t.description || TX_LABEL[t.kind], value: sign + formatCents(t.amountCents), income: txSign(t.kind) > 0, tx: t,
      label: t.kind === 'despesa' ? t.category || 'Outros' : TX_LABEL[t.kind],
      detail: [t.kind === 'despesa' ? t.category || 'Despesa' : t.kind === 'pagamento_fatura' ? `Fatura de ${monthName(t.invoiceMonth!)}` : TX_LABEL[t.kind], where, state].filter(Boolean).join(' · '),
    }
  })
  const buys = data.purchases.map((p): Line => ({
    id: p.id, date: p.purchaseDate!, title: p.description, income: false, purchase: p, label: 'Crédito',
    value: formatCents(p.installments.reduce((a, i) => a + i.amountCents, 0)),
    detail: `Crédito, ${card(p.cardId)} · ${parcelsLabel(p)} · fatura ${monthsLabel(p.installments.map((i) => i.invoiceMonth))}`,
  }))
  return [...txs, ...buys].sort((a, b) => b.date.localeCompare(a.date))
}

function Lancamentos({ data }: { data: MonthData }) {
  const rows = useRows(data)
  const { say, today } = useLife()
  const { service } = useMoney()!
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
      <h2>Lançamentos</h2>
      {error && <p className="error" role="alert" style={{ marginTop: 8 }}>{error}</p>}
      {rows.length === 0 && <p className="muted" style={{ marginTop: 6 }}>Nada lançado neste mês.</p>}
      <ul style={{ marginTop: 6 }}>
        {rows.map((r) => {
          const editable = r.tx && (r.tx.kind === 'receita' || r.tx.kind === 'despesa') && r.tx.source === 'manual' ? r.tx : null
          const body = <><span>{r.title}</span><small>{shortDate(r.date)} · {r.detail}</small></>
          return (
            <li className="row" key={r.id} style={{ flexWrap: 'wrap' }}>
              {editable ? <button type="button" className="grow" aria-label={`Editar ${r.title}`} onClick={() => setEdit(editable)}>{body}</button> : <span className="grow">{body}</span>}
              <span className="num" style={{ fontSize: 15, color: r.income ? 'var(--verde)' : undefined }}>{r.value}</span>
              {r.tx?.status === 'pendente' && r.date <= today && <button type="button" className="btn quiet" disabled={busy} onClick={() => void run('Efetivado', () => service.setTransactionStatus(r.id, 'efetivado'))}>Efetivar</button>}
              <button type="button" className={ask === r.id ? 'btn danger' : 'btn quiet'} disabled={busy} aria-label={`${ask === r.id ? 'Confirmar exclusão' : 'Excluir'}: ${r.title}`} onBlur={() => setAsk((a) => (a === r.id ? null : a))}
                onClick={() => (ask === r.id ? void run('Lançamento excluído', () => (r.purchase ? service.deletePurchase(r.id) : service.deleteTransaction(r.id))) : setAsk(r.id))}>{ask === r.id ? 'Confirmar' : 'Excluir'}</button>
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
  const { say } = useLife()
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
    try { await service.updateTransaction(tx.id, { description: text, amountCents: cents, occurredOn: date }); say('Salvo'); onClose() } catch (err) { setError(moneyError(err)); setBusy(false) }
  }
  return (
    <Dialog label="Editar lançamento" onClose={onClose}>
      <form className="sheet" onSubmit={(e) => void save(e)} noValidate>
        <div className="cardhead"><h2>Editar {TX_LABEL[tx.kind].toLowerCase()}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Descrição<input className="input" value={text} onChange={(e) => setText(e.target.value)} maxLength={120} /></label>
        <div className="two">
          <label className="field">Valor<input className="input num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></label>
          <label className="field">Data<input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Gravando…' : 'Salvar'}</button>
      </form>
    </Dialog>
  )
}

function Contas({ data, open }: { data: MonthData; open(l: LaunchStart): void }) {
  const { today } = useLife()
  return (
    <div className="half">
      {data.balances.filter((b) => !b.archived).map((b) => {
        const flow = accountFlows(b.accountId, data.transactions, data.piggies, today, b.referenceDate)
        const card = accountCreditCard(data.cards, b.accountId)
        const limit = card && cardLimitEstimate(card, data.invoices)
        const due = card && data.invoices.filter((i) => i.cardId === card.id && i.openCents > 0).sort((x, y) => x.month.localeCompare(y.month))[0]
        return (
          <section className="card stack" style={{ gap: 16 }} key={b.accountId}>
            <div><h2>{b.name}</h2><p className="num" style={{ fontSize: 28, marginTop: 6 }}>{formatCents(b.availableCents)}</p>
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
                  {due && <button type="button" className="btn" onClick={() => open({ kind: 'fatura', cardId: card.id, accountId: card.paymentAccountId ?? b.accountId, invoiceMonth: due.month, value: centsToInput(due.openCents) })}>Pagar fatura</button>}
                </div>
              </>
            ) : <p className="muted" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>Sem cartão de crédito. Compra no débito é uma despesa desta conta.</p>}
          </section>
        )
      })}
    </div>
  )
}

function Reservas({ data, open }: { data: MonthData; open(l: LaunchStart): void }) {
  const piggies = data.piggies.filter((p) => !p.archived)
  const investments = data.investments.filter((i) => !i.archived)
  return (
    <>
      {piggies.length === 0 && <section className="card"><h2>Nenhum cofrinho</h2><p className="muted" style={{ marginTop: 6 }}>Crie seus cofrinhos no Raiz, em Financeiro, Reservas.</p></section>}
      <div className="half">
        {piggies.map((p) => (
          <section className="card stack" style={{ gap: 18 }} key={p.id}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              {p.goalCents ? <Ring ratio={p.balanceCents / p.goalCents} color="var(--mar)" size={104} font={22} /> : null}
              <div><h2>{p.name}</h2><p className="num" style={{ fontSize: 23, marginTop: 6 }}>{formatCents(p.balanceCents)}</p>
                <p className="muted">{p.goalCents ? `de ${formatCents(p.goalCents)}${p.goalDate ? ` até ${monthName(p.goalDate)}` : ''}` : 'sem meta definida'}</p></div>
            </div>
            <div className="pairbtn"><button type="button" className="btn" onClick={() => open({ kind: 'guardar', piggyId: p.id })}>Guardar</button><button type="button" className="btn" onClick={() => open({ kind: 'resgatar', piggyId: p.id })}>Resgatar</button></div>
          </section>
        ))}
      </div>
      {investments.length > 0 && (
        <section className="card"><h2>Investimentos</h2><p className="muted">Aporte, resgate e valor atual ficam no Raiz.</p>
          <ul style={{ marginTop: 6 }}>{investments.map((i) => <li className="row" key={i.id}><span className="grow">{i.name}{i.institution && <small>{i.institution}</small>}</span><span className="num" style={{ fontSize: 15 }}>{formatCents(i.currentValueCents)}</span></li>)}</ul>
        </section>
      )}
    </>
  )
}

function Projecao() {
  const { today } = useLife()
  const { data, error } = useMoneyData(`projecao|${today}`, ({ service }) => nextMonths(service, today))
  if (!data) return <p className="muted" role="status">{error ?? 'Calculando…'}</p>
  return (
    <section className="card">
      <h2>Próximos meses</h2>
      <p className="muted" style={{ margin: '6px 0 14px', maxWidth: '62ch' }}>Receitas e contas que se repetem, faturas com as parcelas de cada mês e o que você planejou guardar. As contas fixas são cadastradas no Raiz, em Projeção. Valores em reais.</p>
      <table className="table">
        <thead><tr><th scope="col">Mês</th><th scope="col">Entra</th><th scope="col">A pagar</th><th scope="col">Sobra</th></tr></thead>
        <tbody>{data.map((m) => <tr key={m.month}><th scope="row">{formatMonth(m.month)}</th><td>{plain(m.incomeCents)}</td><td>{plain(m.commitmentsCents)}</td><td style={{ color: m.surplusAfterCents < 0 ? 'var(--rosa)' : undefined }}>{plain(m.surplusAfterCents)}</td></tr>)}</tbody>
      </table>
    </section>
  )
}
