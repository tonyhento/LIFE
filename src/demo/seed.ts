import type { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createBill, createMonthly } from '../data/monthly'
import { addDays, weekday } from '../lib/dates'
import { suggestInvoiceMonth, isCreditCard } from '../raiz/financeiro/domain/card'
import { addMonths, monthStart } from '../raiz/financeiro/domain/dates'
import { FinanceService } from '../raiz/financeiro/service'

/** Dados inventados da "Ana", sempre em volta do dia de hoje. Nada aqui é de uma pessoa real. */
export async function seed(db: PGlite, client: SupabaseClient, uid: string, today: string) {
  const ago = (n: number) => addDays(today, -n)
  const add = async (table: string, rows: Record<string, unknown>[]) => {
    for (const r of rows) {
      const row = { owner_id: uid, ...r }
      const keys = Object.keys(row)
      await db.query(`insert into public.${table} (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row))
    }
  }
  const id = () => crypto.randomUUID()
  /** Sorteio fixo: a demonstração é igual para todo mundo. */
  const chance = (n: number, percent: number) => ((n * 7919 + 104729) % 100) < percent

  await add('life_settings', [{ display_name: 'Ana', wake_time: '06:30', sleep_time: '23:00', water_goal_ml: 2000, sleep_goal_minutes: 450 }])

  // hábitos: 60 dias de histórico, com falhas de verdade
  const [read, train, english, walk] = [id(), id(), id(), id()]
  const start = ago(60)
  await add('life_habits', [
    { id: train, name: 'Treinar', area: 'treino', health: 'treino', weekdays: [1, 2, 4, 5], start_time: '18:30', duration_minutes: 60, starts_on: start, position: 0 },
    { id: read, name: 'Ler 20 páginas', area: 'leitura', weekdays: [0, 1, 2, 3, 4, 5, 6], start_time: '21:30', duration_minutes: 30, starts_on: start, position: 1 },
    { id: english, name: 'Estudar inglês', area: 'estudo', weekdays: [1, 2, 3, 4, 5], start_time: '07:15', duration_minutes: 30, starts_on: start, position: 2 },
    { id: walk, name: 'Caminhar com o cachorro', area: 'pessoal', weekdays: [0, 6], start_time: '08:00', duration_minutes: 40, starts_on: start, position: 3 },
    { id: id(), kind: 'rotina', name: 'Trabalho', area: 'trabalho', weekdays: [1, 2, 3, 4, 5], start_time: '09:00', duration_minutes: 480, starts_on: start, position: 4 },
  ])
  const days: [string, number[], number][] = [[train, [1, 2, 4, 5], 82], [read, [0, 1, 2, 3, 4, 5, 6], 74], [english, [1, 2, 3, 4, 5], 68], [walk, [0, 6], 90]]
  const logs: Record<string, unknown>[] = []
  days.forEach(([habit, on, percent], h) => {
    for (let n = 60; n >= 1; n--) if (on.includes(weekday(ago(n))) && chance(n * (h + 3) + h, percent)) logs.push({ habit_id: habit, logged_on: ago(n), status: 'feito' })
  })
  if (days[2][1].includes(weekday(today))) logs.push({ habit_id: english, logged_on: today, status: 'feito' })
  await add('life_habit_logs', logs)

  await add('agenda_tasks', [
    { title: 'Enviar relatório do mês', due_on: today, due_time: '10:00', duration_minutes: 45, area: 'trabalho', done_at: `${today}T10:40:00Z` },
    { title: 'Dentista', due_on: today, due_time: '15:00', duration_minutes: 60, area: 'pessoal' },
    { title: 'Comprar ração', due_on: today, area: 'casa' },
    { title: 'Revisar o capítulo 4 de SQL', due_on: addDays(today, 1), due_time: '20:00', duration_minutes: 50, area: 'estudo' },
    { title: 'Aniversário da Bia', due_on: addDays(today, 3), due_time: '19:30', duration_minutes: 180, area: 'pessoal' },
    { title: 'Trocar o filtro da água', due_on: addDays(today, 5), area: 'casa' },
  ])

  // saúde
  const [workA, workB] = [id(), id()]
  await add('life_workouts', [
    { id: workA, name: 'Superior', exercises: ['Supino com halteres', 'Remada', 'Desenvolvimento', 'Rosca direta', 'Prancha'], weekdays: [1, 4], habit_id: train, position: 0 },
    { id: workB, name: 'Inferior', exercises: ['Agachamento', 'Leg press', 'Stiff', 'Panturrilha', 'Abdominal'], weekdays: [2, 5], habit_id: train, position: 1 },
  ])
  await add('life_workout_logs', logs.filter((l) => l.habit_id === train).map((l) => {
    const a = [1, 4].includes(weekday(String(l.logged_on)))
    return { workout_id: a ? workA : workB, logged_on: l.logged_on, completed: true, done: a ? ['Supino com halteres', 'Remada', 'Desenvolvimento', 'Rosca direta', 'Prancha'] : ['Agachamento', 'Leg press', 'Stiff', 'Panturrilha', 'Abdominal'] }
  }))
  await add('life_runs', [[41, 2400, 1010], [34, 3000, 1220], [27, 3200, 1270], [20, 3500, 1360], [13, 4000, 1530], [6, 4200, 1560]].map(([n, meters, seconds]) => ({ day: ago(n), meters, seconds })))
  await add('life_water', Array.from({ length: 30 }, (_, i) => ({ day: ago(i), ml: i === 0 ? 1250 : [2000, 1750, 2250, 2000, 1500, 2000, 1000][(i * 3) % 7] })))
  await add('life_days', Array.from({ length: 30 }, (_, i) => ({
    day: ago(i), sleep_minutes: [450, 420, 480, 435, 390, 465, 510][(i * 2) % 7], bed_time: ['23:00', '23:30', '22:45', '23:15', '00:10', '23:00', '22:30'][(i * 2) % 7],
    meals: i === 0 ? ['Café da manhã', 'Almoço'] : ['Café da manhã', 'Almoço', 'Lanche', 'Jantar'].slice(0, chance(i, 70) ? 4 : 3),
  })))

  // leituras, notas e metas
  await add('life_books', [
    { title: 'Dom Casmurro', author: 'Machado de Assis', pages: 256, page: 148, status: 'lendo' },
    { title: 'O Cortiço', author: 'Aluísio Azevedo', pages: 312, page: 312, status: 'lido', finished_on: ago(18) },
    { title: 'Iracema', author: 'José de Alencar', pages: 128, page: 128, status: 'lido', finished_on: ago(44) },
    { title: 'Memórias Póstumas de Brás Cubas', author: 'Machado de Assis', pages: 368, page: 0, status: 'quero' },
  ])
  const trip = id()
  await add('life_notes', [
    { id: trip, title: 'Viagem de julho', body: '# Ideias\n\n- Chapada dos Guimarães\n- Bonito\n\n> Comparar os preços até o fim do mês.' },
    { title: 'O que levar', parent_id: trip, body: '- [x] Protetor solar\n- [ ] Tênis de trilha\n- [ ] Garrafa de água' },
    { title: 'Estudos de SQL', body: '## Junções\n\n`inner join` traz só o que existe dos dois lados.\n\n- [x] Capítulo 3\n- [ ] Capítulo 4' },
  ])
  const from = ago(60)
  const until = addDays(today, 240)
  const step = (text: string, done: string | null) => ({ id: id(), text, done })
  await add('life_goals', [
    { title: 'Correr 5 km', area: 'treino', source: 'corrida', unit: 'km', target: 5, starts_on: from, due_on: addDays(today, 60), position: 0 },
    { title: 'Ler 10 livros', area: 'leitura', source: 'livros', unit: 'livros', target: 10, starts_on: from, due_on: until, position: 1 },
    { title: 'Reserva de emergência', area: 'dinheiro', source: 'guardado', unit: 'R$', target: 6000, starts_on: from, due_on: until, position: 2 },
    { title: 'Terminar o curso de SQL', area: 'estudo', source: 'manual', unit: '%', target: 100, next_step: 'Junções', starts_on: from, due_on: addDays(today, 90), position: 3,
      steps: JSON.stringify([step('Consultas básicas', ago(40)), step('Filtros e agrupamento', ago(22)), step('Junções', null), step('Projeto final', null)]) },
  ])

  // dinheiro: pelo mesmo serviço do app, para as regras do banco valerem
  const s = new FinanceService(client)
  const first = monthStart(addMonths(today.slice(0, 7), -2))
  const before = addDays(first, -1)
  const main = await s.createAccount({ name: 'Conta principal', bank: 'Banco Aurora', initialBalanceCents: 184000, referenceDate: before })
  const other = await s.createAccount({ name: 'Carteira', bank: 'Carteira', initialBalanceCents: 12000, referenceDate: before })
  await s.createCard({ name: 'Aurora Crédito', bank: 'Banco Aurora', accountId: main, hasCredit: true, closingDay: 5, dueDay: 12, paymentAccountId: main, limitCents: 400000 })
  const card = (await s.cards())[0]
  await s.createPiggy({ name: 'Emergência', accountId: null, goalCents: 600000, goalDate: null, monthlyPlanCents: 40000, initialBalanceCents: 120000, referenceDate: before })
  const piggy = (await s.piggies(today))[0].id
  await createBill(s, { kind: 'receita', accountId: main, description: 'Salário', category: null, amountCents: 420000, firstDate: first, times: null })
  await createBill(s, { kind: 'despesa', accountId: main, description: 'Aluguel', category: 'Casa', amountCents: 115000, firstDate: addDays(first, 4), times: null })
  await createBill(s, { kind: 'despesa', accountId: main, description: 'Internet', category: 'Casa', amountCents: 9990, firstDate: addDays(first, 9), times: null })
  const bills = await s.recurrences()
  for (let m = first.slice(0, 7); m <= today.slice(0, 7); m = addMonths(m, 1)) {
    for (const b of bills) {
      const day = `${m.slice(0, 7)}-${String(b.dayOfMonth).padStart(2, '0')}`
      if (day <= today) await s.createTransaction({ kind: b.kind, accountId: main, amountCents: b.amountCents, occurredOn: day, description: b.description, category: b.category, recurrenceId: b.id, recurrenceMonth: monthStart(m) })
    }
    const saving = `${m.slice(0, 7)}-06`
    if (saving <= today) await s.createTransaction({ kind: 'guardar', accountId: main, piggyBankId: piggy, amountCents: 40000, occurredOn: saving })
  }
  const spent: [number, string, string, number, string][] = [
    [0, 'Padaria', 'Mercado', 1850, main], [0, 'Ônibus', 'Transporte', 990, other], [2, 'Feira', 'Mercado', 6420, main], [4, 'Farmácia', 'Saúde', 4790, main],
    [7, 'Mercado da semana', 'Mercado', 23870, main], [9, 'Cinema', 'Lazer', 5600, other], [14, 'Mercado da semana', 'Mercado', 21540, main], [16, 'Combustível', 'Transporte', 12000, main],
    [21, 'Mercado da semana', 'Mercado', 25130, main], [25, 'Presente da Bia', 'Outros', 8900, main], [33, 'Mercado da semana', 'Mercado', 24360, main], [38, 'Consulta', 'Saúde', 18000, main],
  ]
  for (const [n, description, category, amountCents, accountId] of spent) if (ago(n) > before) await s.createTransaction({ kind: 'despesa', accountId, amountCents, occurredOn: ago(n), description, category })
  if (isCreditCard(card)) {
    const bought: [number, string, string, number, number][] = [[1, 'Livraria', 'Estudos', 8970, 1], [12, 'Tênis de corrida', 'Saúde', 35970, 3], [19, 'Jantar', 'Lazer', 11240, 1], [30, 'Fone de ouvido', 'Outros', 24900, 2]]
    for (const [n, description, category, totalCents, installmentsTotal] of bought) {
      const day = ago(n)
      await s.registerPurchase({ cardId: card.id, description, category, totalCents, installmentsTotal, purchaseDate: day, firstInvoiceMonth: monthStart(suggestInvoiceMonth(card, day)) })
    }
    await createMonthly(s, client, { cardId: card.id, description: 'Streaming', category: 'Lazer', amountCents: 2790, firstDate: addDays(first, 14) }, today)
    // as faturas que já venceram foram pagas
    for (const i of await s.allInvoices()) if (i.dueDate <= today && i.openCents > 0) await s.createTransaction({ kind: 'pagamento_fatura', accountId: main, cardId: card.id, invoiceMonth: i.month, amountCents: i.openCents, occurredOn: i.dueDate })
  }
}
