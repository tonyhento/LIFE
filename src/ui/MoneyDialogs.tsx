import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { moneyError, useMoney } from '../data/MoneyProvider'
import type { Account, Card, PiggyBalance, ProjectionItem, ProjectionMonth } from '../data/moneyTypes'
import { addDays, monthName, shortDate } from '../lib/dates'
import { centsToInput, formatCents, parseMoney } from '../raiz/financeiro/domain/money'
import { DateField } from './DateField'
import { MoneyInput } from './MoneyInput'
import { Dialog, Tiles } from './kit'

const day = (t: string) => { const n = Number(t); return /^\d{1,2}$/.test(t) && n >= 1 && n <= 31 ? n : null }
/** Em branco vale `empty`; texto que não é valor vira `undefined` (erro). */
const amount = (t: string, empty: number | null) => (t.trim() ? parseMoney(t) ?? undefined : empty)

/** Grava, avisa e fecha; se o banco recusar, mostra o motivo e deixa tudo como estava. */
function useSave(onClose: () => void) {
  const { say } = useLife()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(done: string, op: () => Promise<unknown>) {
    if (busy) return
    setBusy(true); setError('')
    try { await op(); say(done); onClose() } catch (e) { setError(e instanceof Refused ? e.message : moneyError(e)); setBusy(false) }
  }
  return { busy, error, setError, save }
}
class Refused extends Error {}

/** Conta nova ou edição, com o cartão de crédito dela (cada conta tem no máximo um). */
export function AccountDialog({ account, card, onClose }: { account: Account | null; card: Card | null; onClose(): void }) {
  const { service } = useMoney()!
  const { today } = useLife()
  const { busy, error, setError, save } = useSave(onClose)
  const [name, setName] = useState(account?.name ?? '')
  const [balance, setBalance] = useState(account ? centsToInput(account.initialBalanceCents) : '')
  const [ref, setRef] = useState(account?.referenceDate ?? today)
  const [credit, setCredit] = useState(!!card)
  const [limit, setLimit] = useState(card?.limitCents ? centsToInput(card.limitCents) : '')
  const [closing, setClosing] = useState(card?.closingDay ? String(card.closingDay) : '')
  const [due, setDue] = useState(card?.dueDay ? String(card.dueDay) : '')
  const [ask, setAsk] = useState(false)
  // conta criada numa tentativa em que só o cartão falhou: tentar de novo não cria outra
  const [created, setCreated] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    const cents = amount(balance, 0)
    const limitCents = amount(limit, null)
    const [closingDay, dueDay] = [day(closing), day(due)]
    if (!n) return setError('Dê um nome para a conta. Ex.: Nubank')
    if (cents === undefined || cents === null) return setError('Confira o saldo. Ex.: 1.250,00')
    if (!ref) return setError('Escolha a data do saldo.')
    if (ref > today) return setError('A data do saldo não pode ser no futuro.')
    if (credit && (limitCents === undefined || (limitCents !== null && limitCents <= 0))) return setError('Confira o limite. Ele pode ficar em branco.')
    if (credit && (!closingDay || !dueDay)) return setError('Informe os dias de fechamento e de vencimento da fatura, de 1 a 31.')
    void save(account ? 'Conta salva' : 'Conta criada', async () => {
      const input = { name: n, bank: n, initialBalanceCents: cents, referenceDate: ref }
      let id = account?.id ?? created
      if (id) await service.updateAccount(id, input)
      else { id = await service.createAccount(input); setCreated(id) }
      if (!credit) return
      const data = { bank: n, accountId: id, hasCredit: true, closingDay, dueDay, limitCents: limitCents ?? null }
      if (card) await service.updateCard(card.id, { ...data, name: !account || card.name === account.name ? n : card.name, paymentAccountId: card.paymentAccountId })
      else await service.createCard({ ...data, name: n, paymentAccountId: id })
    })
  }
  const remove = () => save('Conta excluída', async () => {
    const use = await service.accountUsage(account!.id)
    const cardUse = card && await service.cardUsage(card.id)
    if (use.transactions + use.piggies + use.recurrences > 0 || (cardUse && cardUse.purchases + cardUse.payments + cardUse.recurrences > 0)) {
      setAsk(false)
      throw new Refused('Esta conta tem histórico, então não dá para excluir sem perder dados. Use Arquivar: ela sai da lista e o histórico fica.')
    }
    if (card) await service.deleteCard(card.id)
    await service.deleteAccount(account!.id)
  })
  const title = account ? 'Editar conta' : 'Nova conta'
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={submit} noValidate>
        <div className="cardhead"><h2>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <label className="field">Nome da conta<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Nubank" autoComplete="off" autoFocus={!account} /></label>
        <div className="two">
          <label className="field">Saldo<MoneyInput value={balance} onChange={setBalance} negative /></label>
          <DateField label="Saldo no fim do dia" max={today} value={ref} onChange={setRef} />
        </div>
        <p className="muted">O saldo já deve incluir tudo o que aconteceu até {ref ? shortDate(ref) : 'esse dia'}. Só lançamentos de depois mudam o valor.</p>
        {!card && <Tiles label="Cartão de crédito" options={[{ value: 'nao', label: 'Sem cartão' }, { value: 'sim', label: 'Com cartão' }]} value={credit ? 'sim' : 'nao'} onChange={(v) => setCredit(v === 'sim')} />}
        {credit && <>
          <label className="field">Limite do cartão (opcional)<MoneyInput value={limit} onChange={setLimit} placeholder="1.200,00" /></label>
          <div className="two">
            <label className="field">Dia que fecha<input className="input" inputMode="numeric" maxLength={2} value={closing} onChange={(e) => setClosing(e.target.value.trim())} placeholder="8" autoComplete="off" /></label>
            <label className="field">Dia que vence<input className="input" inputMode="numeric" maxLength={2} value={due} onChange={(e) => setDue(e.target.value.trim())} placeholder="16" autoComplete="off" /></label>
          </div>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Gravando…' : account ? 'Salvar' : 'Criar conta'}</button>
        {account && <div className="pairbtn">
          <button type="button" className="btn" disabled={busy} onClick={() => void save('Conta arquivada', () => service.setAccountArchived(account.id, true))}>Arquivar</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => (ask ? void remove() : setAsk(true))}>{ask ? 'Confirmar exclusão' : 'Excluir'}</button>
        </div>}
        {ask && <p className="muted" role="alert">Excluir não tem volta. Só funciona numa conta sem lançamentos, reservas ou faturas.</p>}
      </form>
    </Dialog>
  )
}

/** Reserva (o cofrinho do Raiz) nova, ou a meta e o plano de uma que já existe. */
export function ReserveDialog({ piggy, accounts, onClose }: { piggy: PiggyBalance | null; accounts: Account[]; onClose(): void }) {
  const { service } = useMoney()!
  const { today } = useLife()
  const { busy, error, setError, save } = useSave(onClose)
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [goal, setGoal] = useState(piggy?.goalCents ? centsToInput(piggy.goalCents) : '')
  const [until, setUntil] = useState(piggy?.goalDate ?? '')
  const [monthly, setMonthly] = useState(piggy?.monthlyPlanCents ? centsToInput(piggy.monthlyPlanCents) : '')
  const [place, setPlace] = useState('')
  const active = accounts.filter((a) => !a.archived)
  const home = accounts.find((a) => a.id === piggy?.accountId)
  const [removing, setRemoving] = useState(false)
  // reserva fora das contas: sugere a conta de onde saiu o último valor guardado
  const [back, setBack] = useState(active.length === 1 ? active[0].id : '')
  async function askRemove() {
    setRemoving(true); setError('')
    if (home || !piggy?.balanceCents) return
    const origin = await service.piggyOrigin(piggy.id).catch(() => null)
    if (active.some((a) => a.id === origin)) setBack((b) => b || origin!)
  }
  function remove() {
    if (!home && piggy!.balanceCents > 0 && !back) return setError(active.length ? 'Escolha para qual conta o dinheiro volta.' : 'Crie uma conta em Contas para receber o dinheiro.')
    void save(piggy!.balanceCents > 0 ? `Reserva excluída. ${formatCents(piggy!.balanceCents)} voltou para ${home?.name ?? accounts.find((a) => a.id === back)?.name}` : 'Reserva excluída', () => service.deletePiggy(piggy!.id, home ? null : back || null, today))
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const [goalCents, plan, initial] = [amount(goal, null), amount(monthly, 0), amount(start, 0)]
    if (!piggy && !name.trim()) return setError('Dê um nome para a reserva. Ex.: Apartamento')
    if (goalCents === undefined || (goalCents !== null && goalCents <= 0)) return setError('Confira a meta. Ela pode ficar em branco.')
    if (plan === undefined || plan === null || plan < 0) return setError('Confira quanto quer guardar por mês.')
    if (initial === undefined || initial === null || initial < 0) return setError('Confira quanto já tem guardado.')
    const fields = { goalCents, goalDate: until || null, monthlyPlanCents: plan }
    // o banco só soma o que vem depois da data de referência: com a de hoje, guardar no dia da criação sumiria.
    // Sem valor inicial não há nada já contado, então vale também o que foi guardado antes.
    const referenceDate = addDays(today, initial ? -1 : -365)
    void save(piggy ? 'Reserva salva' : 'Reserva criada', () => (piggy ? service.updatePiggyPlan(piggy.id, fields)
      : service.createPiggy({ ...fields, name, accountId: place || null, initialBalanceCents: initial, referenceDate })))
  }
  const title = piggy ? `Editar ${piggy.name}` : 'Nova reserva'
  if (removing && piggy) return (
    <Dialog label={`Excluir ${piggy.name}`} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Excluir {piggy.name}?</h2><button type="button" className="btn quiet" disabled={busy} onClick={() => { setRemoving(false); setError('') }}>Voltar</button></div>
        {piggy.balanceCents > 0 ? <p><b>{formatCents(piggy.balanceCents)}</b> {home ? <>volta para o saldo de <b>{home.name}</b>, onde a reserva fica.</> : 'volta para a conta que você escolher.'}</p> : <p>Ela está vazia, então nenhum saldo muda.</p>}
        {!home && piggy.balanceCents > 0 && active.length > 0 && <Tiles label="Para onde o dinheiro volta" options={active.map((a) => ({ value: a.id, label: a.name }))} value={back} onChange={setBack} />}
        <p className="muted">Não dá para desfazer. A meta e o plano dela somem. O que já foi guardado e resgatado continua em Lançamentos, e a devolução não conta como receita.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Excluindo…' : piggy.balanceCents > 0 ? 'Excluir e devolver' : 'Excluir reserva'}</button>
      </div>
    </Dialog>
  )
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={submit} noValidate>
        <div className="cardhead"><h2 style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        {!piggy && <>
          <label className="field">Nome da reserva<input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Apartamento" autoComplete="off" autoFocus /></label>
          <label className="field">Quanto já tem guardado<MoneyInput value={start} onChange={setStart} /></label>
          <Tiles label="Onde fica o dinheiro" options={[{ value: '', label: 'Fora das contas' }, ...active.map((a) => ({ value: a.id, label: a.name }))]} value={place} onChange={setPlace} />
          <p className="muted">{place ? 'O valor guardado continua nesta conta, mas sai do disponível dela.' : 'Você pode guardar a partir de qualquer conta.'}</p>
        </>}
        <div className="two">
          <label className="field">Meta (opcional)<MoneyInput value={goal} onChange={setGoal} placeholder="5.000,00" /></label>
          <DateField label="Até quando" value={until} onChange={setUntil} />
        </div>
        <label className="field">Quero guardar por mês (opcional)<MoneyInput value={monthly} onChange={setMonthly} /></label>
        <p className="muted">O valor por mês entra na Projeção. Ele não move dinheiro sozinho.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri" disabled={busy}>{busy ? 'Gravando…' : piggy ? 'Salvar' : 'Criar reserva'}</button>
        {piggy && <><div className="pairbtn">
          <button type="button" className="btn" disabled={busy} onClick={() => void save(piggy.archived ? 'Reserva de volta' : 'Reserva arquivada', () => service.setPiggyArchived(piggy.id, !piggy.archived))}>{piggy.archived ? 'Desarquivar' : 'Arquivar'}</button>
          <button type="button" className="btn danger" disabled={busy} onClick={() => void askRemove()}>Excluir</button>
        </div>
        <p className="muted">Arquivar só esconde a reserva. Excluir devolve o dinheiro para a conta.</p></>}
      </form>
    </Dialog>
  )
}

/** O banco escreve o ano com quatro algarismos; no app a data é DD/MM/AA. */
const brief = (t: string | null) => t?.replace(/(\d{2}\/\d{2}\/)\d{2}(\d{2})/g, '$1$2')
const SOURCE: Record<ProjectionItem['source'], string> = { recorrencia: 'conta fixa', parcela: 'parcela', lancamento: 'lançamento', cofrinho: 'plano da reserva', fatura: 'fatura do cartão' }
/** De onde vem cada número de um mês da projeção. */
export function MonthDialog({ month: m, items, onClose }: { month: ProjectionMonth; items: ProjectionItem[]; onClose(): void }) {
  const mine = items.filter((i) => i.month === m.month)
  const title = monthName(m.month).split(' de ')[0]
  const label = `${title[0].toUpperCase()}${title.slice(1)} de ${m.month.slice(0, 4)}`
  const detail = (i: ProjectionItem) => [i.source === 'lancamento' && i.kind === 'receita' ? 'receita lançada' : i.source === 'lancamento' ? 'despesa lançada' : SOURCE[i.source], brief(i.detail), i.paidCents ? `${formatCents(i.paidCents)} já ${i.kind === 'receita' ? 'recebidos' : i.kind === 'aporte' ? 'guardados' : 'pagos'} de ${formatCents(i.amountCents)}` : ''].filter(Boolean).join(' · ')
  const group = (kind: ProjectionItem['kind'], name: string, total: number) => {
    const rows = mine.filter((i) => i.kind === kind && i.counts)
    if (!rows.length && kind === 'aporte') return null
    return (
      <section aria-label={name}>
        <div className="cardhead"><h3 style={{ fontSize: 16 }}>{name}</h3><span className="num" style={{ fontSize: 16 }}>{formatCents(total)}</span></div>
        {rows.length === 0 ? <p className="muted">Nada previsto.</p> : <ul>{rows.map((i) => (
          <li key={`${i.source}${i.sourceId}${i.invoiceKey ?? ''}`}>
            <div className="row"><span className="grow"><span>{i.description}</span><small>{detail(i)}</small></span><span className="num" style={{ fontSize: 15 }}>{formatCents(i.openCents ?? i.amountCents)}</span></div>
            {i.source === 'fatura' && <ul className="inside">{mine.filter((x) => !x.counts && x.invoiceKey === i.invoiceKey).map((x) => (
              <li key={`${x.source}${x.sourceId}${x.detail ?? ''}`}><span>{x.description}{x.detail && <small> {brief(x.detail)}</small>}</span><span>{formatCents(x.amountCents)}</span></li>
            ))}{!!i.paidCents && <li><span>Já pago</span><span>{formatCents(-i.paidCents)}</span></li>}</ul>}
          </li>
        ))}</ul>}
      </section>
    )
  }
  return (
    <Dialog label={label} onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2>{label}</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        {group('receita', 'Entra', m.incomeCents)}
        {group('despesa', 'A pagar', m.commitmentsCents)}
        {group('aporte', 'Guardar', m.plannedSavingCents)}
        <div className="cardhead" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}><b>Sobra</b><span className="num" style={{ fontSize: 22, color: m.surplusAfterCents < 0 ? 'var(--erro)' : undefined }}>{formatCents(m.surplusAfterCents)}</span></div>
      </div>
    </Dialog>
  )
}
