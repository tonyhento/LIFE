// Aplica as migrações do LIFE num Postgres em memória (PGlite), sem Docker, e
// confere regras e isolamento entre contas. Uso: npm run db:verificar
//
// Por padrão usa um recorte do Raiz (scripts/base-raiz.sql). Para testar sobre as
// migrações reais do Raiz:  RAIZ_MIGRATIONS="caminho/para/supabase/migrations" npm run db:verificar
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { toSql } from './restaurar-copia.mjs'

const here = import.meta.dirname
const db = new PGlite()
let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'OK    ' : 'FALHOU'} ${label}${detail ? ' — ' + detail : ''}`)
  if (!ok) failures++
}
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
async function as(role, uid, fn) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${role};`)
  try { return await fn() } finally { await db.exec('reset role;') }
}
const fails = async (sql) => { try { await db.query(sql); return null } catch (e) { return e.message } }
const rows = async (sql) => (await db.query(sql)).rows
const run = (dir) => readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  .filter((f) => dir === join(here, '..', 'supabase', 'migrations') || !f.includes('_life_'))

await db.exec(`
create role anon nologin; create role authenticated nologin;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text not null, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
`)
const raiz = process.env.RAIZ_MIGRATIONS
if (raiz) for (const f of run(raiz)) await db.exec(readFileSync(join(raiz, f), 'utf8'))
else await db.exec(readFileSync(join(here, 'base-raiz.sql'), 'utf8'))
check(raiz ? 'migrações reais do Raiz aplicadas' : 'recorte do Raiz aplicado', true)

await db.exec(`insert into auth.users (id, email) values ('${A}', 'a@exemplo.com'), ('${B}', 'b@exemplo.com')`)
// tarefa criada antes do LIFE existir
await as('authenticated', A, () => db.query(`insert into public.agenda_tasks (title, due_on) values ('Antiga do Raiz', '2027-01-04')`))
const mine = join(here, '..', 'supabase', 'migrations')
for (const f of run(mine)) { await db.exec(readFileSync(join(mine, f), 'utf8')); check(`migração aplicada: ${f}`, true) }

const T = '33333333-3333-3333-3333-333333333333'
const H = '44444444-4444-4444-4444-444444444444'
await as('authenticated', A, async () => {
  const [old] = await rows(`select focus_minutes, postponed, area from public.agenda_tasks where title = 'Antiga do Raiz'`)
  check('tarefa antiga do Raiz continua, com padrões', old.focus_minutes === 0 && old.postponed === 0 && old.area === null)
  check('o Raiz continua criando tarefa como antes', !(await fails(`insert into public.agenda_tasks (title, notes, due_on, due_time) values ('Do Raiz', null, '2027-01-05', '15:00')`)))
  const add = `insert into public.agenda_tasks (id, title, due_on, due_time, duration_minutes, area, focus_minutes, postponed) values ('${T}', 'Dentista', '2027-01-05', '15:00', 60, 'pessoal', 0, 0) on conflict (id) do nothing`
  await db.query(add); await db.query(add)
  check('reenviar a mesma tarefa não duplica', (await rows(`select 1 from public.agenda_tasks where id = '${T}'`)).length === 1)
  check('área vazia recusada', !!(await fails(`update public.agenda_tasks set area = ' ' where id = '${T}'`)))
  await db.query(`insert into public.life_habits (id, name, area, weekly_goal, weekdays, start_time, duration_minutes) values ('${H}', 'Treinar', 'treino', 4, '{1,2,4,6}', '18:30', 60)`)
  const log = (s) => `insert into public.life_habit_logs (habit_id, logged_on, status) values ('${H}', '2027-01-05', '${s}') on conflict (habit_id, logged_on) do update set habit_id = excluded.habit_id, logged_on = excluded.logged_on, status = excluded.status`
  await db.query(log('feito')); await db.query(log('pulado'))
  const logs = await rows('select status from public.life_habit_logs')
  check('um registro por hábito e dia; o último vale', logs.length === 1 && logs[0].status === 'pulado')
  check('dia da semana inválido recusado', !!(await fails(`insert into public.life_habits (name, weekdays) values ('x', '{7}')`)))
  check('rotina sem dia recusada', !!(await fails(`insert into public.life_habits (name, kind) values ('x', 'rotina')`)))
  check('meta acima de 7 recusada', !!(await fails(`insert into public.life_habits (name, weekly_goal) values ('x', 8)`)))
  const water = (n) => `insert into public.life_water (day, ml) values ('2027-01-05', ${n}) on conflict (owner_id, day) do update set day = excluded.day, ml = excluded.ml`
  await db.query(water(250)); await db.query(water(500))
  check('água do dia é atualizada', (await rows('select ml from public.life_water'))[0].ml === 500)
  const cfg = (w) => `insert into public.life_settings (wake_time, sleep_time, water_goal_ml) values ('${w}', '23:00', 2000) on conflict (owner_id) do update set wake_time = excluded.wake_time, sleep_time = excluded.sleep_time, water_goal_ml = excluded.water_goal_ml`
  await db.query(cfg('06:30')); await db.query(cfg('07:00'))
  check('preferências atualizadas', (await rows('select wake_time from public.life_settings'))[0].wake_time.startsWith('07:00'))
  await db.query(`update public.life_settings set display_name = 'Ana', hidden = '{notas,leituras}'`)
  check('nome e partes escondidas', (await rows(`select 1 from public.life_settings where display_name = 'Ana' and cardinality(hidden) = 2`)).length === 1)
  check('só esconde partes que existem', !!(await fails(`update public.life_settings set hidden = '{outra}'`)))
  check('dono não pode ser trocado', !!(await fails(`update public.life_habits set owner_id = '${B}'`)))
})
await as('authenticated', B, async () => {
  for (const t of ['agenda_tasks', 'life_habits', 'life_habit_logs', 'life_water', 'life_settings']) {
    check(`B não vê ${t} de A`, (await rows(`select * from public.${t}`)).length === 0)
  }
  check('B não registra no hábito de A', !!(await fails(`insert into public.life_habit_logs (habit_id, logged_on) values ('${H}', '2027-01-06')`)))
  check('B não altera hábito de A', (await db.query(`update public.life_habits set name = 'hack'`)).affectedRows === 0)
  check('B não apaga registro de A', (await db.query(`delete from public.life_habit_logs`)).affectedRows === 0)
  check('B não cria em nome de A', !!(await fails(`insert into public.life_habits (owner_id, name) values ('${A}', 'x')`)))
  await db.query(`insert into public.agenda_tasks (id, title) values ('${T}', 'colisão') on conflict (id) do nothing`)
  check('id repetido por B não afeta a tarefa de A', (await rows(`select 1 from public.agenda_tasks`)).length === 0)
})
await as('anon', null, async () => {
  for (const t of ['life_habits', 'life_habit_logs', 'life_water', 'life_settings']) check(`visitante não lê ${t}`, !!(await fails(`select * from public.${t}`)))
})
// --- Etapa 2: metas, saúde, leituras e notas
const W = '66666666-6666-6666-6666-666666666666'
const NEW = ['life_goals', 'life_days', 'life_workouts', 'life_workout_logs', 'life_books', 'life_notes']
await as('authenticated', A, async () => {
  const goal = (extra = '') => `insert into public.life_goals (title, target, starts_on, due_on${extra ? ', ' + extra.split('=')[0] : ''}) values ('Meta', 160, '2027-01-01', '2027-12-31'${extra ? ', ' + extra.split('=')[1] : ''})`
  await db.query(goal(`habit_id='${H}'`)); await db.query(`insert into public.life_workouts (id, name, exercises, habit_id) values ('${W}', 'Costas', '{Remada,Puxada}', '${H}')`)
  await db.query(`insert into public.life_workout_logs (workout_id, logged_on, done) values ('${W}', '2027-01-05', '{Remada}')`)
  await db.query(`insert into public.life_days (day, sleep_minutes, bed_time, meals) values ('2027-01-05', 450, '23:00', '{Almoço}')`)
  check('sono guarda o horário de dormir', (await rows(`select 1 from public.life_days where bed_time = '23:00'`)).length === 1)
  await db.query(`insert into public.life_books (title, pages, page) values ('Dom Casmurro', 200, 10)`); await db.query(`insert into public.life_notes (title, body) values ('Ideias', 'água; ''aspas''')`)
  check('meta com prazo invertido recusada', !!(await fails(`insert into public.life_goals (title, target, starts_on, due_on) values ('x', 1, '2027-02-01', '2027-01-01')`)))
  check('página além do total recusada', !!(await fails(`update public.life_books set page = 201`)))
  check('livro lido exige a data', !!(await fails(`update public.life_books set status = 'lido'`)))
  check('a conta não troca o dono de um registro', !!(await fails(`update public.life_notes set owner_id = '${B}'`)))
})
await as('authenticated', B, async () => {
  for (const t of NEW) check(`B não vê ${t} de A`, (await rows(`select 1 from public.${t}`)).length === 0)
  check('B não liga meta ao hábito de A', !!(await fails(`insert into public.life_goals (title, target, starts_on, due_on, habit_id) values ('x', 1, '2027-01-01', '2027-02-01', '${H}')`)))
  check('B não registra no treino de A', !!(await fails(`insert into public.life_workout_logs (workout_id, logged_on) values ('${W}', '2027-01-06')`)))
  await db.query(`update public.life_notes set body = 'invadido'`); await db.query('delete from public.life_goals')
})
await as('authenticated', A, async () => check('mudanças de B não afetam A', (await rows(`select 1 from public.life_notes where body like 'água%'`)).length === 1 && (await rows('select 1 from public.life_goals')).length === 1))
await as('anon', null, async () => { for (const t of NEW) check(`visitante não lê ${t}`, !!(await fails(`select 1 from public.${t}`))) })

// --- Etapa 3: saúde nas tarefas, corridas e áreas novas
await as('authenticated', A, async () => {
  check('área nova aceita em tarefa, hábito e meta', !(await fails(`update public.agenda_tasks set area = 'Família' where id = '${T}'`)) && !(await fails(`update public.life_goals set area = 'Igreja'`)) && !(await fails(`insert into public.life_habits (name, area) values ('Ligar', 'Família')`)))
  check('quantidade sem tipo de saúde recusada', !!(await fails(`update public.agenda_tasks set health_amount = 500 where id = '${T}'`)))
  await db.query(`update public.agenda_tasks set health = 'treino', workout_id = '${W}' where id = '${T}'`)
  await db.query(`insert into public.life_runs (day, meters, seconds, source) values ('2027-01-05', 2000, 1200, '${T}')`)
  check('corrida sem distância recusada', !!(await fails(`insert into public.life_runs (day, meters) values ('2027-01-05', 0)`)))
  check('meta de corrida aceita', !(await fails(`insert into public.life_goals (title, area, source, target, starts_on, due_on) values ('Correr 5 km', 'treino', 'corrida', 5, '2027-01-01', '2027-12-31')`)))
})
await as('authenticated', B, async () => {
  check('B não vê corridas de A', (await rows('select 1 from public.life_runs')).length === 0)
  check('B não apaga corridas de A', (await db.query('delete from public.life_runs')).affectedRows === 0)
  check('B não cria corrida em nome de A', !!(await fails(`insert into public.life_runs (owner_id, day, meters) values ('${A}', '2027-01-05', 1)`)))
  check('B não liga tarefa ao treino de A', !!(await fails(`insert into public.agenda_tasks (title, health, workout_id) values ('x', 'treino', '${W}')`)))
})
// --- Etapa 4: horário só do dia
const H4 = '44444444-4444-4444-8444-444444444444'
await as('authenticated', A, async () => {
  await db.query(`insert into public.life_habits (id, name, area) values ('${H4}', 'Treinar', 'treino')`)
  for (const t of ['17:00', '16:30']) await db.query(`insert into public.life_habit_times (habit_id, day, start_time) values ('${H4}', '2027-01-05', '${t}') on conflict (habit_id, day) do update set habit_id = excluded.habit_id, day = excluded.day, start_time = excluded.start_time`)
  check('horário do dia troca sem duplicar', (await rows(`select 1 from public.life_habit_times where start_time = '16:30'`)).length === 1)
  await db.query(`insert into public.life_habit_logs (habit_id, logged_on, status, note) values ('${H4}', '2027-01-12', 'pulado', 'Viagem') on conflict (habit_id, logged_on) do update set status = excluded.status, note = excluded.note`)
  check('hábito pulado guarda o motivo', (await rows(`select 1 from public.life_habit_logs where note = 'Viagem'`)).length === 1)
  check('motivo só em hábito pulado', !!(await fails(`update public.life_habit_logs set status = 'feito' where logged_on = '2027-01-12'`)))
  await db.query(`delete from public.life_habit_logs where logged_on = '2027-01-12'`)
})
await as('authenticated', B, async () => {
  check('B não vê horários de A', (await rows('select 1 from public.life_habit_times')).length === 0)
  check('B não muda horário do hábito de A', !!(await fails(`insert into public.life_habit_times (habit_id, day, start_time) values ('${H4}', '2027-01-06', '10:00')`)))
})
await as('anon', null, async () => check('visitante não lê life_habit_times', !!(await fails('select 1 from public.life_habit_times'))))
await as('anon', null, async () => check('visitante não lê life_runs', !!(await fails('select 1 from public.life_runs'))))

// --- Etapa 6: notas dentro de notas
const N = '77777777-7777-4777-8777-777777777777'
await as('authenticated', A, async () => {
  await db.query(`insert into public.life_notes (id, title) values ('${N}', 'Estudos')`); await db.query(`insert into public.life_notes (title, parent_id) values ('React', '${N}'), ('SQL', '${N}')`)
  check('nota não fica dentro dela mesma', !!(await fails(`update public.life_notes set parent_id = id where id = '${N}'`)))
  await db.query(`insert into public.life_notes (id, title) values ('${W}', 'Some')`); await db.query(`insert into public.life_notes (title, parent_id) values ('Fica', '${W}')`); await db.query(`delete from public.life_notes where id = '${W}'`)
  check('excluir a nota de cima solta a de dentro', (await rows(`select 1 from public.life_notes where title = 'Fica' and parent_id is null`)).length === 1)
})
await as('authenticated', B, async () => check('B não põe nota dentro da nota de A', !!(await fails(`insert into public.life_notes (title, parent_id) values ('x', '${N}')`))))

// --- Cópia de segurança: toda tabela de conta está na lista, e restaurar devolve os mesmos dados
const source = readFileSync(join(here, '..', 'src', 'data', 'backup.ts'), 'utf8')
const owned = (await rows(`select distinct table_name t from information_schema.columns where table_schema = 'public' and column_name = 'owner_id' order by 1`)).map((r) => r.t)
const missing = owned.filter((t) => !new RegExp(`\\b${t}: \\[`).test(source))
check('a cópia inclui todas as tabelas com dono', missing.length === 0, missing.join(', ') || `${owned.length} tabelas`)
if (raiz) await as('authenticated', A, async () => {
  const acc = (await rows(`insert into public.fin_accounts (name, bank, initial_balance_cents, reference_date) values ('Conta d''água; --', 'Banco', 100000, '2026-12-31') returning id`))[0].id
  const card = (await rows(`insert into public.fin_cards (name, bank, limit_cents, closing_day, due_day, account_id) values ('Cartão', 'Banco', 200000, 8, 16, '${acc}') returning id`))[0].id
  await db.query(`insert into public.fin_transactions (kind, account_id, amount_cents, occurred_on, description) values ('despesa', '${acc}', 4590, '2027-01-03', 'Mercado')`)
  await db.query(`select public.fin_register_card_purchase(p_card_id => '${card}', p_description => 'Fone', p_installments_total => 3, p_total_cents => 10000, p_purchase_date => '2027-01-04')`)
})
const tables = [...owned.filter((t) => !['files', 'study_materials'].includes(t)), 'profiles']
const dump = async (uid) => {
  const out = {}
  await as('authenticated', uid, async () => {
    for (const t of tables) if ((await rows(`select to_regclass('public.${t}') r`))[0].r) out[t] = (await rows(`select to_jsonb(x) j from public.${t} x order by x::text`)).map((r) => r.j)
  })
  return out
}
const before = await dump(A)
const C = '55555555-5555-5555-5555-555555555555'
const sql = toSql({ formato: 'life-copia', versao: 1, geradoEm: 'teste', tabelas: before }, C)
await db.exec(`delete from auth.users where id = '${A}'; insert into auth.users (id, email) values ('${C}', 'c@exemplo.com')`)
await db.exec(sql)
const same = (o) => JSON.stringify(Object.entries(o).filter(([t]) => t !== 'profiles').map(([t, r]) => [t, r.map((x) => JSON.stringify({ ...x, owner_id: '' })).sort()]))
const after = await dump(C)
check('restaurar em outra conta devolve os mesmos dados', same(before) === same(after), `${Object.values(before).flat().length} linhas`)
await db.exec(sql)
check('restaurar de novo não duplica', same(await dump(C)) === same(after))
if (raiz) await as('authenticated', C, async () => {
  const [b] = await rows(`select saldo_bruto_cents v from public.fin_account_balances('2027-01-05')`)
  const inv = await rows(`select sum(open_cents)::int v from public.fin_invoices('2027-01-01', '2027-12-01')`)
  check('saldo e faturas batem depois de restaurar', Number(b.v) === 95410 && inv[0].v === 10000, `saldo ${b.v}, faturas ${inv[0].v}`)
})

await as('authenticated', C, async () => {
  await db.query(`delete from public.life_habits where id = '${H}'`)
  check('excluir hábito apaga os registros dele', (await rows('select 1 from public.life_habit_logs')).length === 0)
  check('meta e treino ligados ao hábito continuam, sem o vínculo', (await rows('select habit_id from public.life_goals union all select habit_id from public.life_workouts')).every((r) => r.habit_id === null))
  if (raiz) {
    const items = await rows(`select * from public.agenda_items('2027-01-04', '2027-01-06', '2027-01-05')`)
    check('Agenda do Raiz mostra a tarefa criada no LIFE', items.some((i) => i.title === 'Dentista'))
  }
})
await db.exec(`delete from auth.users where id = '${C}'`)
check('excluir a conta apaga tudo dela', (await rows(`select 1 from public.life_water`)).length === 0)
console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo')
process.exit(failures ? 1 : 0)
