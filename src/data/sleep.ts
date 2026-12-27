import { minutesOf } from '../lib/dates'

/** "HH:MM" válido (24h) ou null. Aceita o que a pessoa digita: "7:5" não, "0705" e "07:05" sim. */
export function parseTime(s: string): string | null {
  const d = s.replace(/\D/g, '')
  if (d.length < 3 || d.length > 4) return null
  const h = Number(d.slice(0, d.length - 2))
  const m = Number(d.slice(-2))
  return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : null
}
/** Enquanto digita: só dígitos, com os dois pontos no lugar. */
export const maskTime = (s: string) => {
  const d = s.replace(/\D/g, '').slice(0, 4)
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`
}
/** Minutos entre dormir e acordar, cruzando a meia-noite. */
export const sleepMinutes = (bed: string, wake: string) => (minutesOf(wake) - minutesOf(bed) + 1440) % 1440
