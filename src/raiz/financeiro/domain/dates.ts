/**
 * Datas de calendário como texto ISO ("2026-12-04"), sem fuso horário.
 * Meses como "2026-12" (chave) ou "2026-12-01" (primeiro dia, igual ao banco).
 */

const pad = (n: number) => String(n).padStart(2, '0')

/** Data local do aparelho, não a de UTC. */
export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

export function monthStart(key: string): string {
  return `${key.slice(0, 7)}-01`
}

export function isMonthKey(value: string | null | undefined): value is string {
  return !!value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
}

export function addMonths(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number)
  const total = y * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`
}

const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const monthNamesLong = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** "2026-12" ou "2026-12-01" -> "dez/2026" */
export function formatMonth(value: string): string {
  const [y, m] = value.split('-').map(Number)
  return `${monthNames[m - 1]}/${y}`
}

export function formatMonthLong(value: string): string {
  const [y, m] = value.split('-').map(Number)
  return `${monthNamesLong[m - 1]} de ${y}`
}

/** "2026-12-04" -> "04/12/2026" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function lastDayOfMonth(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${key.slice(0, 7)}-${pad(new Date(y, m, 0).getDate())}`
}
