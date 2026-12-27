import { useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { CATEGORIES, categoryNamed, invoiceDue, saveOnce, type MonthData } from '../data/money'
import { createBill, createMonthly, type MonthlyBill, type MonthlyPurchase } from '../data/monthly'
import { moneyError, useMoney } from '../data/MoneyProvider'
import { activeCreditCards, suggestInvoiceMonth } from '../raiz/financeiro/domain/card'
import { cardLimitEstimate, splitInstallments } from '../raiz/financeiro/domain/cards'
import { addMonths, monthStart } from '../raiz/financeiro/domain/dates'
import { centsToInput, formatCents, parseMoney } from '../raiz/financeiro/domain/money'
import type { NewPurchase, NewTransaction } from '../raiz/financeiro/service'
import { monthName, shortDate } from '../lib/dates'
import { DateField } from './DateField'
import { Dialog, Pills, Tiles } from './kit'

export const LAUNCH = {
  despesa: 'Despesa', receita: 'Receita', compra: 'Compra no crédito', fatura: 'Pagar fatura', guardar: 'Guardar', resgatar: 'Resgatar', transferencia: 'Transferência',
} as const
export type LaunchKind = keyof typeof LAUNCH
export interface LaunchStart { kind: LaunchKind; value?: string; text?: string; category?: string; accountId?: string; cardId?: string; invoiceMonth?: string; piggyId?: string }

/** Mexem com dinheiro entre lugares ou criam dívida: pedem uma conferência antes de gravar. */
const CONFIRM: LaunchKind[] = ['compra', 'fatura', 'guardar', 'resgatar', 'transferencia']

/** Despesa e receita podem ser lançadas antes de acontecer. */
export const STATUS = [{ value: 'efetivado', label: 'Realizada' }, { value: 'pendente', label: 'Pendente' }] as const
export type Status = (typeof STATUS)[number]['value']

const REPEAT = [{ value: 'nao', label: 'Só esta vez' }, { value: 'sim', label: 'Todo mês' }] as const
const PAYMENT = [{ value: 'vista', label: 'À vista' }, { value: 'parcelada', label: 'Parcelada' }, { value: 'mensal', label: 'Todo mês' }] as const
type Payment = (typeof PAYMENT)[number]['value']

type Entry = { tx: NewTransaction } | { purchase: NewPurchase }
/** `before`: compra que completa a fatura, gravada antes do pagamento dela. */
type Checked = { error: string } | { error: null; entry: Entry | { monthly: MonthlyPurchase } | { bill: MonthlyBill }; before?: Entry; text: string; done: string }

export function LaunchDialog({ start, data, onClose }: { start: LaunchStart; data: MonthData; onClose(): void }) {
  const { today, say } = useLife()
  const money = useMoney()!
  const accounts = data.accounts.filter((a) => !a.archived)
  const cards = activeCreditCards(data.cards)
  const piggies = data.piggies.filter((p) => !p.archived)
  const [kind, setKind] = useState<LaunchKind>(start.kind)
  const [value, setValue] = useState(start.value ?? '')
  const [date, setDate] = useState(today)
  const [text, setText] = useState(start.text ?? '')
  const [other, setOther] = useState('')
  const [picked, setCategory] = useState(start.category ?? (start.kind === 'fatura' ? 'Outros' : 'Mercado'))
  const [accountId, setAccount] = useState(start.accountId ?? accounts[0]?.id ?? '')
  const [toId, setTo] = useState('')
  const [cardId, setCard] = useState(start.cardId ?? cards[0]?.id ?? '')
  const [month, setMonth] = useState<string | null>(start.invoiceMonth ?? null)
  const [payment, setPayment] = useState<Payment>('vista')
  const [installments, setParts] = useState('2')
  const parts = payment === 'parcelada' ? installments : '1'
  const [repeats, setRepeats] = useState(false)
  const [times, setTimes] = useState('')
  const fixed = repeats && (kind === 'despesa' || kind === 'receita')
  const [chosen, setChosen] = useState<Status | null>(null)
  // data futura já começa como pendente, até a pessoa escolher
  const status: Status = chosen ?? (date > today ? 'pendente' : 'efetivado')
  const [piggyId, setPiggy] = useState(start.piggyId ?? piggies[0]?.id ?? '')
  const [step, setStep] = useState<'editar' | 'conferir' | 'gravando'>('editar')
  const [error, setError] = useState('')
  // em Outros dá para dar nome a uma categoria nova: ela passa a existir com este lançamento
  const category = picked === 'Outros' ? categoryNamed(other, data.ownCategories) : picked
  // o mesmo id em todas as tentativas deste lançamento: reenviar não duplica
  const [id, setId] = useState(() => crypto.randomUUID())
  const [beforeId, setBeforeId] = useState(() => crypto.randomUUID())

  const card = cards.find((c) => c.id === cardId)
  const piggy = piggies.find((p) => p.id === piggyId)
  // cofrinho dentro de uma conta só recebe e devolve para ela (regra do Raiz)
  const lockedAccount = (kind === 'guardar' || kind === 'resgatar') && piggy?.accountId ? piggy.accountId : null
  const from = lockedAccount ?? accountId
  const name = (x: string) => accounts.find((a) => a.id === x)?.name ?? ''
  const suggested = card && date ? monthStart(suggestInvoiceMonth(card, date)) : null
  const buyMonth = month ?? suggested
  const openInvoices = data.invoices.filter((i) => i.cardId === cardId && i.openCents > 0).sort((a, b) => a.month.localeCompare(b.month)).slice(0, 6)
  // fatura cujas compras não foram lançadas também pode ser paga: a que falta entra como uma compra só
  const thisMonth = monthStart((date || today).slice(0, 7))
  const payMonths = [...new Set([...openInvoices.map((i) => i.month), ...[-1, 0, 1].map((n) => monthStart(addMonths(thisMonth, n)))])].sort()
  const payMonth = month ?? openInvoices[0]?.month ?? thisMonth
  const openCents = data.invoices.find((i) => i.cardId === cardId && i.month === payMonth)?.openCents ?? 0
  const missing = kind === 'fatura' ? Math.max(0, (parseMoney(value) ?? 0) - openCents) : 0

  // compra no crédito: vencimento e valor da fatura em que ela cai
  const first = splitInstallments(parseMoney(value) ?? 0, Number(parts))[0] ?? 0
  const bill = kind === 'compra' && card && buyMonth
    ? { due: invoiceDue(card.dueDay, buyMonth), had: data.invoices.find((i) => i.cardId === cardId && i.month === buyMonth)?.totalCents ?? 0, part: first } : null

  function check(): Checked {
    const no = (e: string): Checked => ({ error: e })
    if (!accounts.length) return no('Crie uma conta em Contas antes de lançar.')
    if ((kind === 'compra' || kind === 'fatura') && !card) return no('Nenhuma conta tem cartão de crédito. Edite a conta, em Contas, e escolha Com cartão.')
    if ((kind === 'guardar' || kind === 'resgatar') && !piggy) return no('Crie uma reserva em Reservas.')
    const cents = parseMoney(value)
    if (!cents || cents <= 0) return no('Digite o valor. Ex.: 45,90')
    if (!date) return no('Escolha a data.')
    const v = formatCents(cents)
    const later = date > today ? ` Fica agendado até ${shortDate(date)}.` : ''
    // o que é até o dia do saldo informado já está nele
    const known = (acc: string) => (date <= accounts.find((a) => a.id === acc)!.referenceDate ? ` O saldo informado de ${name(acc)} já inclui esse dia, então ele não muda.` : '')
    const tx = { accountId: from, amountCents: cents, occurredOn: date }
    switch (kind) {
      case 'despesa':
      case 'receita': {
        if (kind === 'despesa' && !text.trim()) return no('Diga o que foi. Ex.: Mercado da semana')
        if (fixed) {
          const n = times.trim() ? Number(times) : null
          if (!text.trim()) return no('Diga o que é. Ex.: Salário')
          if (text.trim().length > 80) return no('Use uma descrição de até 80 letras.')
          if (n !== null && (!Number.isInteger(n) || n < 1 || n > 600)) return no('Quantos meses? Digite um número ou deixe em branco.')
          return { error: null, entry: { bill: { kind, accountId: from, description: text, category: kind === 'despesa' ? category : null, amountCents: cents, firstDate: date, times: n } },
            text: `${v} todo mês, no dia ${Number(date.slice(8))}, ${kind === 'despesa' ? 'saindo de' : 'entrando em'} ${name(from)}${n ? `, ${n === 1 ? '1 vez' : `${n} vezes`}` : ''}. O saldo só muda quando você tocar em ${kind === 'despesa' ? 'Já paguei' : 'Já recebi'}, em cada mês.`, done: kind === 'despesa' ? 'Conta fixa criada' : 'Renda fixa criada' }
        }
        return { error: null, entry: { tx: { ...tx, kind, status, description: text, category: kind === 'despesa' ? category : null } },
          text: status === 'pendente' ? `${v} ${kind === 'despesa' ? 'a pagar' : 'a receber'} em ${shortDate(date)}. O saldo de ${name(from)} só muda quando você marcar como ${kind === 'despesa' ? 'paga' : 'recebida'}.`
            : `${v} ${kind === 'despesa' ? 'saindo de' : 'entrando em'} ${name(from)}.${later}${known(from)}`, done: kind === 'despesa' ? 'Despesa lançada' : 'Receita lançada' }
      }
      case 'transferencia':
        if (!toId) return no('Escolha para qual conta vai.')
        if (toId === from) return no('Escolha contas diferentes.')
        return { error: null, entry: { tx: { ...tx, kind, toAccountId: toId, description: 'Transferência entre contas' } },
          text: `${v} de ${name(from)} para ${name(toId)}. Não conta como despesa.${later}${known(from)}${known(toId)}`, done: 'Transferência lançada' }
      case 'compra': {
        const n = Number(parts)
        if (!text.trim()) return no('Diga o que foi. Ex.: Fone de ouvido')
        if (payment === 'mensal') {
          if (text.trim().length > 80) return no('Use uma descrição de até 80 letras.')
          return { error: null, entry: { monthly: { cardId, description: text, category, amountCents: cents, firstDate: date } },
            text: `${v} todo mês, no dia ${Number(date.slice(8))}, no ${card!.name}. ${date > today ? 'A 1ª cobrança entra' : date.slice(0, 7) < today.slice(0, 7) ? 'As cobranças desde essa data entram agora, a 1ª' : 'A 1ª cobrança entra agora,'} na fatura de ${monthName(buyMonth!)}, que vence em ${shortDate(bill!.due)}. Continua até você encerrar, em Contas.`, done: 'Compra mensal criada' }
        }
        if (!Number.isInteger(n) || n < 1 || n > 48 || (payment === 'parcelada' && n < 2)) return no('Use de 2 a 48 parcelas.')
        const split = splitInstallments(cents, n)
        if (!split.length) return no('Valor muito baixo para esse número de parcelas.')
        const left = cardLimitEstimate(card!, data.invoices).availableCents
        const limit = left === null ? '' : left - cents < 0 ? ` Passa do limite em ${formatCents(cents - left)}.` : ` Sobra ${formatCents(left - cents)} de limite.`
        return { error: null, entry: { purchase: { cardId, description: text, installmentsTotal: n, totalCents: cents, purchaseDate: date, firstInvoiceMonth: buyMonth!, category } },
          text: `${v} ${n === 1 ? 'à vista' : `em ${n} parcelas, a 1ª de ${formatCents(split[0])}`}, a partir da fatura de ${monthName(buyMonth!)}, que vence em ${shortDate(bill!.due)}.${limit}`, done: 'Compra lançada na fatura' }
      }
      case 'fatura':
        return { error: null, entry: { tx: { ...tx, kind: 'pagamento_fatura', cardId, invoiceMonth: payMonth, description: `Fatura ${card!.name}` } },
          ...(missing ? { before: { purchase: { cardId, description: 'Compras da fatura', installmentsTotal: 1, totalCents: missing, purchaseDate: date < today ? date : today, firstInvoiceMonth: payMonth, category } } } : {}),
          text: `Pagamento ${cents >= openCents ? 'integral' : `parcial, ficam ${formatCents(openCents - cents)},`} da fatura de ${monthName(payMonth)}, saindo de ${name(from)}. ${missing ? `${formatCents(missing)} em compras ainda não lançadas entram como uma compra só, em ${category}. ` : ''}Conta como gasto de ${monthName(date)}.${later}`, done: 'Pagamento lançado' }
      case 'guardar':
        return { error: null, entry: { tx: { ...tx, kind, piggyBankId: piggy!.id, description: `Guardado em ${piggy!.name}` } },
          text: `${v} de ${name(from)} para ${piggy!.name}.${later}${lockedAccount ? '' : known(from)}`, done: `Guardado em ${piggy!.name}` }
      case 'resgatar':
        if (cents > piggy!.balanceCents) return no(`${piggy!.name} tem ${formatCents(piggy!.balanceCents)}.`)
        return { error: null, entry: { tx: { ...tx, kind, piggyBankId: piggy!.id, description: `Resgate de ${piggy!.name}` } },
          text: `${v} de ${piggy!.name} para ${name(from)}.${later}${lockedAccount ? '' : known(from)}`, done: `Resgatado de ${piggy!.name}` }
    }
  }
  const checked = check()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (step === 'gravando') return
    if (checked.error !== null) { setStep('editar'); return setError(checked.error) }
    setError('')
    if (CONFIRM.includes(kind) && step === 'editar') return setStep('conferir')
    setStep('gravando')
    try {
      if (checked.before) await saveOnce(money.service, beforeId, checked.before)
      if ('monthly' in checked.entry) await createMonthly(money.service, money.db, checked.entry.monthly, today)
      else if ('bill' in checked.entry) await createBill(money.service, checked.entry.bill)
      else await saveOnce(money.service, id, checked.entry)
      say(checked.done)
      onClose()
    } catch (err) {
      setError(moneyError(err))
      setStep('editar')
    }
  }
  /** Mudou algo: volta a conferir. Um id novo, porque agora é outro lançamento. */
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setStep('editar'); setError(''); setId(crypto.randomUUID()); setBeforeId(crypto.randomUUID()) }
  const pick = (xs: { id: string; name: string }[]) => xs.map((x) => ({ value: x.id, label: x.name }))
  const fromLabel = { despesa: 'Sai da conta', receita: 'Entra na conta', transferencia: 'De', fatura: 'Pagar com', guardar: 'Sai da conta', resgatar: 'Volta para a conta', compra: '' }[kind]

  return (
    <Dialog label="Novo lançamento" onClose={onClose}>
      <form className="sheet" onSubmit={(e) => void submit(e)} noValidate>
        <div className="cardhead"><h2>Novo lançamento</h2><button type="button" className="btn quiet" onClick={onClose}>Cancelar</button></div>
        <Tiles label="Tipo" hideLabel options={(Object.keys(LAUNCH) as LaunchKind[]).map((k) => ({ value: k, label: LAUNCH[k] }))} value={kind}
          onChange={edit((k: LaunchKind) => { setKind(k); setMonth(null); if (k === 'fatura') setCategory('Outros'); if (k === 'fatura' && !value && openInvoices[0]) setValue(centsToInput(openInvoices[0].openCents)) })} />
        {(kind === 'despesa' || kind === 'receita') && <Pills label="Repete" options={REPEAT} value={repeats ? 'sim' : 'nao'} onChange={(v) => edit(setRepeats)(v === 'sim')} />}
        {(kind === 'despesa' || kind === 'receita') && !repeats && <Pills<Status> label="Situação" options={STATUS} value={status} onChange={edit(setChosen)} />}
        {kind === 'compra' && <Pills<Payment> label="Pagamento" options={PAYMENT} value={payment} onChange={edit((v: Payment) => { setPayment(v); setMonth(null) })} />}
        <div className="two">
          <label className="field">{fixed || (kind === 'compra' && payment === 'mensal') ? 'Valor por mês' : 'Valor'}<input className="input num" inputMode="decimal" value={value} onChange={(e) => edit(setValue)(e.target.value)} placeholder="0,00" autoComplete="off" /></label>
          <DateField label={kind === 'compra' ? (payment === 'mensal' ? 'Primeira cobrança' : 'Data da compra') : fixed ? (kind === 'despesa' ? 'Primeiro vencimento' : 'Primeiro recebimento') : status === 'pendente' && (kind === 'despesa' || kind === 'receita') ? (kind === 'despesa' ? 'Vence em' : 'Previsto para') : 'Data'} value={date} onChange={(v) => { edit(setDate)(v); if (kind === 'compra') setMonth(null) }} />
          {(kind === 'despesa' || kind === 'receita' || kind === 'compra') && (
            <label className="field" style={kind === 'compra' && payment === 'parcelada' ? undefined : { gridColumn: '1 / -1' }}>Descrição<input className="input" value={text} onChange={(e) => edit(setText)(e.target.value)} maxLength={120}
              placeholder={{ despesa: 'Mercado da semana', receita: 'Salário', compra: payment === 'mensal' ? 'Streaming' : 'Fone de ouvido' }[kind]} /></label>
          )}
          {fixed && <label className="field" style={{ gridColumn: '1 / -1' }}>Quantos meses (opcional)<input className="input" inputMode="numeric" maxLength={3} value={times} onChange={(e) => edit(setTimes)(e.target.value.trim())} placeholder="Em branco: sem fim" autoComplete="off" /></label>}
          {kind === 'compra' && payment === 'parcelada' && <label className="field">Parcelas<input className="input" type="number" inputMode="numeric" min={2} max={48} value={installments} onChange={(e) => edit(setParts)(e.target.value)} /></label>}
        </div>
        {(kind === 'compra' || kind === 'fatura') && cards.length > 0 && (start.cardId && card
          // aberto pelo cartão da conta: o cartão já está escolhido
          ? <p className="muted">Cartão: <strong style={{ color: 'var(--text)' }}>{card.name}</strong></p>
          : <Tiles label="Cartão" options={pick(cards)} value={cardId} onChange={edit((c: string) => {
            setCard(c); setMonth(null)
            const due = data.invoices.filter((i) => i.cardId === c && i.openCents > 0).sort((a, b) => a.month.localeCompare(b.month))[0]
            if (kind === 'fatura') setValue(due ? centsToInput(due.openCents) : '')
          })} />
        )}
        {kind === 'compra' && suggested && payment !== 'mensal' && (
          <Tiles label={payment === 'parcelada' ? 'Fatura da 1ª parcela' : 'Fatura'} value={buyMonth} onChange={edit(setMonth)}
            options={[0, 1, 2].map((i) => { const m = monthStart(addMonths(suggested, i)); return { value: m, label: `${monthName(m)}, vence ${shortDate(invoiceDue(card!.dueDay, m))}` } })} />
        )}
        {bill && (
          <dl className="bill" aria-label="Fatura desta compra">
            <div><dt>{payment === 'mensal' ? '1º vencimento' : 'Vencimento'}</dt><dd>{shortDate(bill.due)}</dd></div>
            <div><dt>{bill.part ? 'Esta compra na fatura' : 'Já na fatura'}</dt><dd>{formatCents(bill.part || bill.had)}</dd></div>
            {bill.part > 0 && <div><dt>Total da fatura</dt><dd>{formatCents(bill.had + bill.part)}</dd></div>}
          </dl>
        )}
        {kind === 'fatura' && card && (
          <Tiles label="Fatura que vence em" value={payMonth} options={payMonths.map((m) => { const i = openInvoices.find((x) => x.month === m); return { value: m, label: i ? `${monthName(m)}, ${formatCents(i.openCents)}` : monthName(m) } })}
            onChange={edit((m: string) => { const i = openInvoices.find((x) => x.month === m); setMonth(m); if (i) setValue(centsToInput(i.openCents)) })} />
        )}
        {(kind === 'guardar' || kind === 'resgatar') && piggies.length > 0 && (start.piggyId && piggy ? <p className="muted">Reserva: <strong style={{ color: 'var(--text)' }}>{piggy.name}</strong></p> : <Tiles label="Reserva" options={pick(piggies)} value={piggyId} onChange={edit(setPiggy)} />)}
        {kind !== 'compra' && accounts.length > 0 && (lockedAccount
          ? <p className="muted">{fromLabel}: <strong>{name(lockedAccount)}</strong>. Esta reserva fica dentro dela.</p>
          : <Tiles label={fromLabel} options={pick(accounts)} value={accountId} onChange={edit(setAccount)} />)}
        {kind === 'transferencia' && <Tiles label="Para" options={pick(accounts.filter((a) => a.id !== from))} value={toId} onChange={edit(setTo)} />}
        {(kind === 'despesa' || kind === 'compra' || missing > 0) && <>
          <Tiles label={missing > 0 ? 'Categoria das compras que faltam' : 'Categoria'} options={[...CATEGORIES.slice(0, -1), ...data.ownCategories, 'Outros'].map((c) => ({ value: c, label: c }))} value={picked} onChange={edit(setCategory)} />
          {picked === 'Outros' && <label className="field">Nova categoria (opcional)<input className="input" value={other} onChange={(e) => edit(setOther)(e.target.value)} maxLength={24} placeholder="Assinaturas" autoComplete="off" /></label>}
        </>}
        <div className="finish">
          <p aria-live="polite" className={step === 'editar' ? 'muted' : ''}>{checked.error === null ? (step === 'conferir' ? 'Confira: ' : '') + checked.text : error ? '' : 'Preencha os dados acima.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn pri" disabled={step === 'gravando'}>{step === 'gravando' ? 'Gravando…' : step === 'conferir' ? 'Confirmar' : CONFIRM.includes(kind) ? 'Conferir' : 'Salvar lançamento'}</button>
        </div>
      </form>
    </Dialog>
  )
}
