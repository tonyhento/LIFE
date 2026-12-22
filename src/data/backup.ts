import type { SupabaseClient } from '@supabase/supabase-js'
import { classify, RemoteError } from './remote'

/** Tabelas da conta (LIFE e Raiz) e a ordem estável de leitura de cada uma. */
export const BACKUP_TABLES: Record<string, string[]> = {
  profiles: ['id'],
  agenda_tasks: ['id'],
  life_habits: ['id'], life_habit_logs: ['habit_id', 'logged_on'], life_habit_times: ['habit_id', 'day'], life_water: ['day'], life_settings: ['owner_id'],
  life_goals: ['id'], life_days: ['day'], life_workouts: ['id'], life_workout_logs: ['workout_id', 'logged_on'], life_runs: ['id'], life_books: ['id'], life_notes: ['id'],
  fin_accounts: ['id'], fin_cards: ['id'], fin_piggy_banks: ['id'], fin_investments: ['id'], fin_investment_values: ['id'],
  fin_recurrences: ['id'], fin_recurrence_overrides: ['id'], fin_card_purchases: ['id'], fin_installments: ['id'], fin_transactions: ['id'],
  study_tracks: ['id'], study_activities: ['id'], study_sessions: ['id'], study_notes: ['id'], study_materials: ['id'],
  folders: ['id'], files: ['id'],
}

export interface Backup {
  formato: 'life-copia'
  versao: 1
  geradoEm: string
  conta: string
  /** Tabelas que este banco não tem (ex.: migração pendente). Nunca ficam de fora em silêncio. */
  ausentes: string[]
  linhas: number
  tabelas: Record<string, unknown[]>
}

/** Lê tudo o que a conta enxerga (o RLS limita ao dono). Falha inteira se uma parte falhar: cópia pela metade engana. */
export async function exportAccount(db: SupabaseClient, email: string, now = new Date()): Promise<Backup> {
  const tabelas: Backup['tabelas'] = {}
  const ausentes: string[] = []
  for (const [table, order] of Object.entries(BACKUP_TABLES)) {
    const rows: unknown[] = []
    for (;;) {
      let q = db.from(table).select('*')
      for (const c of order) q = q.order(c)
      const r = await q.range(rows.length, rows.length + 999)
      const error = classify(r)
      if (error?.kind === 'esquema') { ausentes.push(table); break }
      if (error) throw error
      rows.push(...(r.data ?? []))
      if ((r.data?.length ?? 0) < 1000) break
    }
    if (!ausentes.includes(table)) tabelas[table] = rows
  }
  const linhas = Object.values(tabelas).reduce((a, r) => a + r.length, 0)
  // o perfil sempre existe: sem ele, a sessão não valia e o arquivo sairia vazio
  if (!tabelas.profiles?.length) throw new RemoteError('rede', 'sessão inválida')
  return { formato: 'life-copia', versao: 1, geradoEm: now.toISOString(), conta: email, ausentes, linhas, tabelas }
}

export function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
