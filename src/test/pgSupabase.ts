/// <reference types="node" />
/** Banco de testes: o mesmo Postgres em memória da demonstração, com as migrações lidas do disco. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openDb } from '../demo/pgClient'

export { addUser, PgClient as TestClient } from '../demo/pgClient'

export function createTestDb() {
  // os testes rodam a partir da pasta do projeto
  const own = join(process.cwd(), 'supabase', 'migrations')
  return openDb(readdirSync(own).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(join(own, f), 'utf8')))
}
