/// <reference types="node" />
/**
 * Copiado do Raiz (src/test/pgSupabase.ts), com o que o LIFE usa a mais: in, or, range, ignoreDuplicates, status e uma sessão de login.
 *
 * Supabase de teste: Postgres em memória (PGlite) com TODAS as migrações do
 * projeto e as regras de acesso (RLS) reais, e um cliente que imita a parte do
 * supabase-js usada pelos serviços (from/select/insert/update/delete/rpc).
 * Cada cliente age como uma conta (auth.uid()), então o isolamento é o do banco.
 * `log` guarda o tipo de cada operação, para provar que consultas não gravam.
 *
 * Só para testes. Os papéis e esquemas auth/storage são os mesmos stubs mínimos
 * de scripts/verificar-migracoes.mjs.
 */
import { PGlite, types } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const STUBS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create schema storage;
grant usage on schema public, auth, storage to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id),
  name text not null, owner uuid);
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, anon;
create function storage.foldername(name text) returns text[] language plpgsql immutable as $$
declare _parts text[]; begin select string_to_array(name, '/') into _parts; return _parts[1:array_length(_parts,1)-1]; end $$;
grant execute on function storage.foldername(text) to anon, authenticated;
`

/** Postgres em memória com as migrações aplicadas. Datas voltam como texto, como no supabase-js. */
/** Migrações do Raiz: RAIZ_MIGRATIONS ou a pasta 2027 ao lado do LIFE. */
export const RAIZ = [process.env.RAIZ_MIGRATIONS, join(process.cwd(), '..', '2027', 'supabase', 'migrations')].find((d) => d && existsSync(d))

export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite({
    parsers: {
      [types.DATE]: (v: string) => v,
      [types.TIMESTAMP]: (v: string) => v,
      [types.TIMESTAMPTZ]: (v: string) => v,
      [types.INT8]: (v: string) => Number(v),
      [types.NUMERIC]: (v: string) => Number(v),
    },
  })
  await db.exec(STUBS)
  // os testes rodam a partir da pasta do projeto
  const own = join(process.cwd(), 'supabase', 'migrations')
  const files = [RAIZ!, own].flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.sql') && (dir === own || !f.includes('_life_'))).sort().map((f) => join(dir, f)))
  for (const f of files) await db.exec(readFileSync(f, 'utf8'))
  return db
}

export async function addUser(db: PGlite, id: string, email: string) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
}

type Op = 'select' | 'insert' | 'update' | 'delete' | 'upsert' | 'rpc'

/** Funções do banco que só leem (cálculos do Financeiro, Agenda e Início). */
const READ_FUNCTIONS = new Set([
  'fin_account_balances',
  'fin_invoices',
  'fin_expenses_by_bank',
  'fin_piggy_balances',
  'fin_investment_positions',
  'fin_projection_summary',
  'fin_projection_items',
  'agenda_items',
  'home_summary',
])
interface Result {
  data: unknown
  error: { code: string; message: string } | null
  count?: number | null
  status?: number
}

/** Relações embutidas usadas pelos serviços: tabela filha → coluna que aponta para a mãe. */
const EMBEDS: Record<string, string> = { fin_installments: 'purchase_id' }

function splitTop(cols: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of cols) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const ident = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`coluna não suportada no teste: ${name}`)
  return `"${name}"`
}

function selectList(cols: string): string {
  return splitTop(cols)
    .map((c) => {
      if (c === '*') return 't.*'
      const embed = /^([a-z_]+)\((.*)\)$/.exec(c)
      if (embed) {
        const [, rel, inner] = embed
        const fk = EMBEDS[rel]
        if (!fk) throw new Error(`relação não suportada no teste: ${rel}`)
        const fields = splitTop(inner).map((f) => `'${f}', r.${ident(f)}`)
        return `coalesce((select json_agg(json_build_object(${fields.join(', ')})) from public.${ident(rel)} r where r.${ident(fk)} = t.id), '[]'::json) as ${ident(rel)}`
      }
      return `t.${ident(c)}`
    })
    .join(', ')
}

class Query implements PromiseLike<Result> {
  private op: Op = 'select'
  private cols = '*'
  private returning: string | null = null
  private values: Record<string, unknown>[] = []
  private conflict: string | null = null
  private where: string[] = []
  private params: unknown[] = []
  private orders: string[] = []
  private max: number | null = null
  private skip = 0
  private ignore = false
  private mode: 'many' | 'single' | 'maybe' = 'many'
  private head = false
  private client: TestClient
  private table: string

  constructor(client: TestClient, table: string) {
    this.client = client
    this.table = table
  }

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    if (this.op === 'select') this.cols = cols
    else this.returning = cols
    if (opts?.head) this.head = true
    return this
  }
  insert(v: Record<string, unknown> | Record<string, unknown>[]) {
    this.op = 'insert'
    this.values = Array.isArray(v) ? v : [v]
    return this
  }
  upsert(v: Record<string, unknown> | Record<string, unknown>[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = 'upsert'
    this.ignore = !!opts?.ignoreDuplicates
    this.values = Array.isArray(v) ? v : [v]
    this.conflict = opts?.onConflict ?? null
    return this
  }
  update(v: Record<string, unknown>) {
    this.op = 'update'
    this.values = [v]
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  private cond(col: string, sql: string, value?: unknown) {
    if (value === undefined) this.where.push(`t.${ident(col)} ${sql}`)
    else {
      this.params.push(value)
      this.where.push(`t.${ident(col)} ${sql} $${this.params.length}`)
    }
    return this
  }
  eq(c: string, v: unknown) {
    return this.cond(c, '=', v)
  }
  neq(c: string, v: unknown) {
    return this.cond(c, '<>', v)
  }
  gte(c: string, v: unknown) {
    return this.cond(c, '>=', v)
  }
  lte(c: string, v: unknown) {
    return this.cond(c, '<=', v)
  }
  gt(c: string, v: unknown) {
    return this.cond(c, '>', v)
  }
  lt(c: string, v: unknown) {
    return this.cond(c, '<', v)
  }
  ilike(c: string, v: unknown) {
    return this.cond(c, 'ilike', v)
  }
  is(c: string, v: null) {
    return this.cond(c, v === null ? 'is null' : 'is not null')
  }
  order(c: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
    const dir = opts.ascending === false ? 'desc' : 'asc'
    const nulls = opts.nullsFirst === undefined ? '' : opts.nullsFirst ? ' nulls first' : ' nulls last'
    this.orders.push(`t.${ident(c)} ${dir}${nulls}`)
    return this
  }
  in(c: string, vs: unknown[]) {
    this.params.push(vs)
    this.where.push(`t.${ident(c)} = any($${this.params.length})`)
    return this
  }
  /** Só o formato que o LIFE usa: "a.is.null,b.gte.valor". */
  or(filter: string) {
    const parts = filter.split(',').map((f) => {
      const [c, op, v] = f.split('.')
      if (op === 'is') return `t.${ident(c)} is null`
      this.params.push(v)
      return `t.${ident(c)} ${op === 'gte' ? '>=' : '='} $${this.params.length}`
    })
    this.where.push(`(${parts.join(' or ')})`)
    return this
  }
  range(from: number, to: number) {
    this.skip = from
    this.max = to - from + 1
    return this
  }
  limit(n: number) {
    this.max = n
    return this
  }
  single() {
    this.mode = 'single'
    return this
  }
  maybeSingle() {
    this.mode = 'maybe'
    return this
  }

  private sql(): string {
    const t = `public.${ident(this.table)}`
    const where = this.where.length ? ` where ${this.where.join(' and ')}` : ''
    const ret = this.returning ? ` returning ${selectList(this.returning).replace(/\bt\./g, '')}` : ''
    if (this.op === 'select') {
      const cols = this.head ? 'count(*)::int as count' : selectList(this.cols)
      const order = this.orders.length && !this.head ? ` order by ${this.orders.join(', ')}` : ''
      const limit = this.max != null ? ` limit ${this.max} offset ${this.skip}` : ''
      return `select ${cols} from ${t} as t${where}${order}${limit}`
    }
    if (this.op === 'delete') return `delete from ${t} as t${where}${ret}`
    if (this.op === 'update') {
      const sets = Object.entries(this.values[0]).map(([k, v]) => {
        this.params.push(v)
        return `${ident(k)} = $${this.params.length}`
      })
      return `update ${t} as t set ${sets.join(', ')}${where}${ret}`
    }
    const keys = Object.keys(this.values[0])
    const rows = this.values.map(
      (row) =>
        `(${keys
          .map((k) => {
            this.params.push(row[k])
            return `$${this.params.length}`
          })
          .join(', ')})`,
    )
    const conflict =
      this.op === 'upsert' && this.conflict
        ? ` on conflict (${this.conflict.split(',').map((c) => ident(c.trim())).join(', ')}) do ${this.ignore ? 'nothing' : `update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`}`
        : ''
    return `insert into ${t} (${keys.map(ident).join(', ')}) values ${rows.join(', ')}${conflict}${ret}`
  }

  async run(): Promise<Result> {
    this.client.log.push(this.op)
    const lost = this.op === 'select' ? null : this.client.takeFailure()
    if (lost === 'before') return NETWORK_ERROR
    try {
      const rows = (await this.client.query(this.sql(), this.params)) as Record<string, unknown>[]
      if (lost === 'after') return NETWORK_ERROR
      if (this.head) return { data: null, error: null, count: Number(rows[0]?.count ?? 0) }
      if (this.op !== 'select' && !this.returning) return { data: null, error: null }
      if (this.mode === 'single') {
        return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'esperava uma linha' } }
      }
      if (this.mode === 'maybe') return { data: rows[0] ?? null, error: null }
      return { data: rows, error: null }
    } catch (e) {
      const err = e as { code?: string; message: string }
      return { data: null, error: { code: err.code ?? 'XX000', message: err.message }, status: 400 }
    }
  }

  then<R1 = Result, R2 = never>(ok?: ((v: Result) => R1 | PromiseLike<R1>) | null, fail?: ((e: unknown) => R2 | PromiseLike<R2>) | null) {
    return this.run().then(ok, fail)
  }
}

/** Como o supabase-js devolve uma falha de rede (fetch que não chegou ou cuja resposta se perdeu). */
const NETWORK_ERROR: Result = { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } }

/** Cliente que age como a conta `uid`, com as regras de acesso do banco. */
export class TestClient {
  /** Cada operação feita ("select", "insert"…, ou "rpc:<função>") */
  readonly log: string[] = []
  private failure: 'before' | 'after' | null = null

  /**
   * A próxima gravação falha como falha de rede: 'before' = o pedido não chegou
   * ao banco; 'after' = o banco gravou, mas a resposta se perdeu.
   */
  failNextWrite(when: 'before' | 'after') {
    this.failure = when
  }

  /** @internal */
  takeFailure() {
    const f = this.failure
    this.failure = null
    return f
  }
  private db: PGlite
  private uid: string

  constructor(db: PGlite, uid: string) {
    this.db = db
    this.uid = uid
  }

  async query(sql: string, params: unknown[]): Promise<unknown[]> {
    return this.db.transaction(async (tx) => {
      await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${this.uid}', true);`)
      return (await tx.query(sql, params)).rows
    })
  }

  from(table: string) {
    return new Query(this, table)
  }

  async rpc(fn: string, args: Record<string, unknown> = {}): Promise<Result> {
    this.log.push(`rpc:${fn}`)
    const keys = Object.keys(args)
    const call = `public.${ident(fn)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')})`
    const lost = READ_FUNCTIONS.has(fn) ? null : this.takeFailure()
    if (lost === 'before') return NETWORK_ERROR
    try {
      const rows = (await this.query(`select * from ${call}`, keys.map((k) => args[k]))) as Record<string, unknown>[]
      if (lost === 'after') return NETWORK_ERROR
      // função que devolve um valor só (ex.: id da compra): como no supabase-js, o próprio valor
      if (rows.length === 1 && Object.keys(rows[0]).length === 1 && fn in rows[0]) return { data: rows[0][fn], error: null }
      return { data: rows, error: null }
    } catch (e) {
      const err = e as { code?: string; message: string }
      return { data: null, error: { code: err.code ?? 'XX000', message: err.message }, status: 400 }
    }
  }

  /** Storage em memória: só guarda os caminhos. As regras reais do bucket são testadas no Raiz. */
  readonly objects = new Set<string>()
  readonly storage = {
    from: () => ({
      upload: async (path: string) => { this.objects.add(path); return { data: { path }, error: null } },
      remove: async (paths: string[]) => { for (const p of paths) this.objects.delete(p); return { data: [], error: null } },
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://exemplo.test/${path}` }, error: null }),
    }),
  }

  /** Sessão já aberta, para abrir o app inteiro com esta conta. */
  readonly auth = {
    getSession: async () => ({ data: { session: { user: { id: this.uid, email: 'ana@exemplo.com', user_metadata: { display_name: 'Ana' } } } }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  }

  /** Para os serviços: o tipo do supabase-js (só a parte acima é usada). */
  asSupabase(): SupabaseClient {
    return this as unknown as SupabaseClient
  }

  /** Operações que podem gravar desde a posição `from` do log (consultas e funções de leitura não contam). */
  writesSince(from: number): string[] {
    return this.log.slice(from).filter((op) => op !== 'select' && !(op.startsWith('rpc:') && READ_FUNCTIONS.has(op.slice(4))))
  }
}
