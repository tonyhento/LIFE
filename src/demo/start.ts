import { today } from '../lib/dates'
import { addUser, openDb, PgClient } from './pgClient'
import { seed } from './seed'

const MIGRATIONS = import.meta.glob<string>('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true })
/** Começo do id da conta de demonstração: nenhuma conta real do Supabase tem um id assim. */
const PREFIX = '00000000-0000-4000-8000-'

/**
 * Abre a demonstração: o app inteiro, com dados inventados, num Postgres que
 * existe só na memória desta aba. Não fala com a internet nem com o Supabase,
 * e recarregar a página começa tudo de novo.
 */
export async function startDemo() {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(`life:${PREFIX}`)) localStorage.removeItem(key)
  } catch { /* navegação privada */ }
  const uid = PREFIX + crypto.randomUUID().slice(-12)
  const db = await openDb(Object.keys(MIGRATIONS).sort().map((k) => MIGRATIONS[k]))
  await addUser(db, uid, 'ana@exemplo.com')
  const client = new PgClient(db, uid).asSupabase()
  await seed(db, client, uid, today())
  return { uid, client, close: () => void db.close().catch(() => undefined) }
}
