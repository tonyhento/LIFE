// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { addUser, createTestDb, TestClient } from '../test/pgSupabase'
import { seed } from './seed'

const ANA = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
let db: PGlite
beforeAll(async () => {
  db = await createTestDb()
  for (const [id, mail] of [[ANA, 'ana@exemplo.com'], [OTHER, 'outra@exemplo.com']]) await addUser(db, id, mail)
}, 60_000)
afterAll(() => db.close())
const count = async (table: string) => Number((await db.query<{ n: number }>(`select count(*) n from public.${table}`)).rows[0].n)

it('a demonstração preenche todas as partes do app, com as regras do banco valendo', async () => {
  await seed(db, new TestClient(db, ANA).asSupabase(), ANA, '2027-01-31')
  for (const t of ['life_habits', 'life_habit_logs', 'agenda_tasks', 'life_goals', 'life_workouts', 'life_workout_logs', 'life_runs', 'life_water', 'life_days', 'life_books', 'life_notes', 'fin_accounts', 'fin_cards', 'fin_transactions', 'fin_card_purchases', 'fin_recurrences']) {
    expect(await count(t), t).toBeGreaterThan(0)
  }
}, 60_000)

it('os dados da demonstração só aparecem para a conta dela', async () => {
  const { data } = await new TestClient(db, OTHER).asSupabase().from('fin_accounts').select('*')
  expect(data).toEqual([])
})
