// Aplica as migrações do LIFE num Postgres em memória (PGlite), sem Docker, e
// confere regras e isolamento entre contas. Uso: npm run db:verificar
//
// Por padrão usa um recorte do Raiz (scripts/base-raiz.sql). Para testar sobre as
// migrações reais do Raiz:  RAIZ_MIGRATIONS="caminho/para/supabase/migrations" npm run db:verificar
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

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
  check('área desconhecida recusada', !!(await fails(`update public.agenda_tasks set area = 'x' where id = '${T}'`)))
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
await as('authenticated', A, async () => {
  await db.query(`delete from public.life_habits where id = '${H}'`)
  check('excluir hábito apaga os registros dele', (await rows('select 1 from public.life_habit_logs')).length === 0)
  if (raiz) {
    const items = await rows(`select * from public.agenda_items('2027-01-04', '2027-01-06', '2027-01-05')`)
    check('Agenda do Raiz mostra a tarefa criada no LIFE', items.some((i) => i.title === 'Dentista'))
  }
})
await db.exec(`delete from auth.users where id = '${A}'`)
check('excluir a conta apaga tudo dela', (await rows(`select 1 from public.life_water`)).length === 0)
console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo')
process.exit(failures ? 1 : 0)
