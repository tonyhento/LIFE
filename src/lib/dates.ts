/** Datas ("2026-12-04") e horas ("19:00") de calendário, sem fuso, pelo relógio do aparelho. */
const pad = (n: number) => String(n).padStart(2, '0')
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = (now = new Date()) => toISO(now)

export function addDays(iso: string, days: number): string {
  const d = parse(iso)
  d.setDate(d.getDate() + days)
  return toISO(d)
}
/** 0 = domingo … 6 = sábado */
export const weekday = (iso: string) => parse(iso).getDay()
/** Segunda-feira da semana (a semana começa na segunda, como no Raiz). */
export const weekStart = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7))
export const weekDays = (iso: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(iso), i))

export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
export const timeOf = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`
export const formatMinutes = (n: number) =>
  n < 60 ? `${n} min` : n % 60 ? `${Math.floor(n / 60)}h${pad(n % 60)}` : `${Math.floor(n / 60)}h`

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** "2027-03-01" -> "março", com o ano quando não é o atual. */
export function monthName(iso: string, now = new Date()): string {
  const name = MESES[Number(iso.slice(5, 7)) - 1]
  return iso.startsWith(String(now.getFullYear())) ? name : `${name} de ${iso.slice(0, 4)}`
}
export const dayName = (iso: string) => DIAS[weekday(iso)]
export function longDate(iso: string): string {
  const d = parse(iso)
  const name = dayName(iso)
  return `${name[0].toUpperCase()}${name.slice(1)}, ${d.getDate()} de ${MESES[d.getMonth()]}`
}
/** "2026-12-23" -> "23/12/26", o formato de data de todo o app. */
export const shortDate = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`
/** "23/12/26" ou "23/12/2026" -> "2026-12-23"; null se a data não existe. */
export function parseShortDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(text.trim())
  if (!m) return null
  const iso = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`
  return toISO(parse(iso)) === iso ? iso : null
}
/** "2026-12" -> "Dezembro de 2026" */
export function monthTitle(month: string): string {
  const name = MESES[Number(month.slice(5, 7)) - 1]
  return `${name[0].toUpperCase()}${name.slice(1)} de ${month.slice(0, 4)}`
}
export function relativeDay(iso: string, ref: string): string {
  if (iso === ref) return 'Hoje'
  if (iso === addDays(ref, 1)) return 'Amanhã'
  if (iso === addDays(ref, -1)) return 'Ontem'
  return longDate(iso)
}
export function dayOfYear(iso: string): { day: number; total: number } {
  const d = parse(iso)
  const y = d.getFullYear()
  const n = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 86_400_000)
  return { day: n(d, new Date(y, 0, 1)) + 1, total: n(new Date(y + 1, 0, 1), new Date(y, 0, 1)) }
}
