// @vitest-environment node
/// <reference types="node" />
import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'
import { exportAccount } from './backup'
import { apply } from './changes'
import { newHabit, newTask } from './make'
import { SupabaseRemote } from './remote'
import type { Change } from './types'

/**
 * Roda o SupabaseRemote contra a migração real, com RLS e permissões, num Postgres
 * em memória. Imita só os métodos do cliente que ele usa.
 */
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
let db: PGlite

type Row = Record<string, unknown>
function client(uid: string): SupabaseClient {
  const run = async (sql: string, args: unknown[] = []) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated`)
    try {
      const r = await db.query<{ j: Row }>(sql, args)
      return { data: r.rows.map((x) => x.j), error: null, status: 200 }
    } catch (e) {
      const x = e as { code?: string; message: string }
      return { data: null, error: { code: x.code, message: x.message }, status: 400 }
    } finally { await db.exec('reset role') }
  }
  const from = (table: string) => {
    const where: string[] = []; const args: unknown[] = []; const order: string[] = []
    let verb = ''; let tail = ''; let single = false
    const val = (v: unknown) => { args.push(v); return `$${args.length}` }
    const q = {
      select: (cols: string) => { verb = `select ${cols} from public.${table}`; return q },
      or: (f: string) => { where.push(`(done_at is null or due_on >= '${f.split('due_on.gte.')[1]}')`); return q },
      gte: (c: string, v: unknown) => { where.push(`${c} >= ${val(v)}`); return q },
      eq: (c: string, v: unknown) => { where.push(`${c} = ${val(v)}`); return q },
      order: (c: string) => { order.push(c); return q },
      range: (a: number, b: number) => { tail = ` limit ${b - a + 1} offset ${a}`; return q },
      maybeSingle: () => { single = true; return q },
      delete: () => { verb = `delete from public.${table}`; return q },
      update: (r: Row) => { verb = `update public.${table} set ${Object.entries(r).map(([c, v]) => `${c} = ${val(v)}`).join(', ')}`; return q },
      upsert: (r: Row, o: { onConflict: string; ignoreDuplicates?: boolean }) => {
        const cols = Object.keys(r)
        verb = `insert into public.${table} (${cols.join(', ')}) values (${cols.map((c) => val(r[c])).join(', ')}) on conflict (${o.onConflict}) do ${o.ignoreDuplicates ? 'nothing' : `update set ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}`}`
        return q
      },
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
        const sql = verb + (where.length ? ` where ${where.join(' and ')}` : '') + (order.length ? ` order by ${order.join(', ')}` : '') + tail
        const full = verb.startsWith('select') ? `select to_jsonb(t) as j from (${sql}) t` : sql
        return run(full, args).then((r) => (single ? { ...r, data: r.data?.[0] ?? null } : r)).then(ok, bad)
      },
    }
    return q
  }
  return { from } as unknown as SupabaseClient
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon nologin; create role authenticated nologin; create schema auth;
    grant usage on schema public, auth to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    create table auth.users (id uuid primary key); create table public.profiles (id uuid primary key, display_name text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant execute on function auth.uid() to anon, authenticated;`)
  await db.exec(readFileSync('scripts/base-raiz.sql', 'utf8'))
  await db.exec(readFileSync('supabase/migrations/20261222010000_life_base.sql', 'utf8'))
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`)
}, 60_000)

it('tudo que a tela muda chega ao banco igual, e a outra conta não vê nada', async () => {
  const a = new SupabaseRemote(client(A))
  const day = '2027-01-05'
  const task = newTask({ title: 'Dentista', dueOn: day, dueTime: '15:00', duration: 60, area: 'pessoal' })
  const habit = newHabit({ name: 'Treinar', area: 'treino', goal: 4, days: [1, 2, 4, 6], time: '18:30', duration: 60, startsOn: day })
  const changes: Change[] = [
    { t: 'task.add', task }, { t: 'task.add', task },
    { t: 'task.set', id: task.id, patch: { title: 'Dentista novo', focus: 25, postponed: 1, notes: 'levar exame' } },
    { t: 'habit.add', habit }, { t: 'habit.set', id: habit.id, patch: { goal: 3, days: [1, 3, 5] } },
    { t: 'log', habitId: habit.id, day, status: 'feito' }, { t: 'log', habitId: habit.id, day, status: 'pulado' },
    { t: 'log', habitId: habit.id, day: '2027-01-04', status: 'feito' }, { t: 'log', habitId: habit.id, day: '2027-01-04', status: null },
    { t: 'water', day, ml: 250 }, { t: 'water', day, ml: 750 },
    { t: 'settings', settings: { wake: '06:00', sleep: '22:30', water: 2500 } }, { t: 'settings', settings: { wake: '06:15', sleep: '22:30', water: 2500 } },
  ]
  let local = await a.pull(day)
  for (const c of changes) { await a.push(c); local = apply(local, c) }
  const remote = await a.pull(day)
  const clean = (s: typeof local) => ({ ...s, tasks: s.tasks.map((t) => ({ ...t, createdAt: '' })) })
  expect(clean(remote)).toEqual(clean(local))

  const b = new SupabaseRemote(client(B))
  expect(await b.pull(day)).toMatchObject({ tasks: [], habits: [], logs: {}, water: {} })
  await b.push({ t: 'task.set', id: task.id, patch: { title: 'invadido' } })
  await b.push({ t: 'task.del', id: task.id })
  await expect(b.push({ t: 'log', habitId: habit.id, day, status: 'feito' })).rejects.toMatchObject({ kind: 'recusada' })
  expect((await a.pull(day)).tasks[0].title).toBe('Dentista novo')

  await a.push({ t: 'habit.del', id: habit.id }); await a.push({ t: 'task.del', id: task.id })
  expect(await a.pull(day)).toMatchObject({ tasks: [], habits: [], logs: {} })
})
it('valor fora da regra é recusado, não fica tentando para sempre', async () => {
  await expect(new SupabaseRemote(client(A)).push({ t: 'water', day: '2027-01-05', ml: 99999 })).rejects.toMatchObject({ kind: 'recusada' })
})

it('a cópia traz só os dados da conta e avisa o que o banco não tem', async () => {
  await db.exec(`insert into public.profiles values ('${A}', 'Ana')`)
  const a = client(A)
  await new SupabaseRemote(a).push({ t: 'water', day: '2027-01-09', ml: 500 })
  const copy = await exportAccount(a, 'ana@exemplo.com')
  expect(copy.tabelas.life_water).toContainEqual(expect.objectContaining({ day: '2027-01-09', ml: 500 }))
  expect(copy.ausentes).toContain('fin_accounts')
  expect(copy.tabelas).not.toHaveProperty('fin_accounts')
  expect((await exportAccount(client(B), 'b@exemplo.com')).tabelas.life_water).toEqual([])
})
