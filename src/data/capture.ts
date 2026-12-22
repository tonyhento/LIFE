import { addDays, timeOf, weekday } from '../lib/dates'
import type { Area } from './types'

export type Captured =
  | { kind: 'water'; ml: number }
  | { kind: 'task'; title: string; day: string; time: string | null; duration: number | null; area: Area }

const WORDS: [Area, RegExp][] = [
  ['treino', /\b(trein\w*|academia|corrida|correr|muscula\w*|cardio)\b/],
  ['estudo', /\b(estud\w*|curso|aula|prova|m[oó]dulo|ingl[eê]s)\b/],
  ['trabalho', /\b(trabalh\w*|servi[cç]o|reuni[aã]o|cliente|entrevista|candidatura\w*)\b/],
  ['casa', /\b(casa|limpar|lavar|arrumar|mercado|lou[cç]a|roupa)\b/],
  ['leitura', /\b(ler|livro|leitura)\b/],
]
const WEEK: [RegExp, number][] = [
  [/\bdomingo\b/, 0], [/\bsegunda(-feira)?\b/, 1], [/\bter[cç]a(-feira)?\b/, 2], [/\bquarta(-feira)?\b/, 3],
  [/\bquinta(-feira)?\b/, 4], [/\bsexta(-feira)?\b/, 5], [/\bs[aá]bado\b/, 6],
]
const HOUR = String.raw`([01]?\d|2[0-3])(?:\s*h\s*([0-5]\d)?|:([0-5]\d))`
// \b não funciona ao lado de letra acentuada; por isso as bordas são explícitas
const L = String.raw`(?<![\p{L}\d])`
const R = String.raw`(?![\p{L}\d])`

export function guessArea(text: string): Area {
  const t = text.toLowerCase()
  return WORDS.find(([, re]) => re.test(t))?.[0] ?? 'pessoal'
}

/** Entende uma linha: "dentista amanhã 15h", "serviço 8h às 12h", "água 500". */
export function capture(text: string, today: string): Captured | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  if (!rest) return null
  const water = rest.match(/^[aá]gua(?:\s+(\d{2,4})(?:\s*ml)?)?$/i)
  if (water) return { kind: 'water', ml: Number(water[1] ?? 250) }

  const take = (re: RegExp) => {
    const m = rest.match(re)
    if (m) rest = (rest.slice(0, m.index) + ' ' + rest.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim()
    return m
  }
  let day = today
  let time: string | null = null
  let duration: number | null = null

  const date = take(new RegExp(`${L}(?:dia )?(\\d{1,2})/(\\d{1,2})${R}`, 'iu'))
  if (date) {
    const iso = `${today.slice(0, 4)}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`
    const ok = addDays(iso, 0) === iso
    if (!ok) return { kind: 'task', title: text.trim(), day: today, time: null, duration: null, area: guessArea(text) }
    day = iso < today ? `${Number(today.slice(0, 4)) + 1}${iso.slice(4)}` : iso
  } else if (take(new RegExp(`${L}depois de amanh[ãa]${R}`, 'iu'))) day = addDays(today, 2)
  else if (take(new RegExp(`${L}amanh[ãa]${R}`, 'iu'))) day = addDays(today, 1)
  else if (!take(new RegExp(`${L}hoje${R}`, 'iu'))) {
    for (const [re, n] of WEEK) {
      const m = rest.toLowerCase().match(new RegExp(`${L}(?:n[ao] )?${re.source}`, 'u'))
      // "segunda parte do curso" não é dia: só vale no fim ou antes de horário
      if (m && /^\s*($|[àa]s |das |\d)/.test(rest.toLowerCase().slice(m.index! + m[0].length))) {
        rest = (rest.slice(0, m.index) + ' ' + rest.slice(m.index! + m[0].length)).replace(/\s+/g, ' ').trim()
        day = addDays(today, (n - weekday(today) + 7) % 7 || 7)
        break
      }
    }
  }

  const range = take(new RegExp(`${L}(?:das? )?${HOUR}\\s*(?:às|as|até|-|a)\\s*${HOUR}${R}`, 'iu'))
  if (range) {
    const a = Number(range[1]) * 60 + Number(range[2] ?? range[3] ?? 0)
    const b = Number(range[4]) * 60 + Number(range[5] ?? range[6] ?? 0)
    time = timeOf(a)
    duration = b > a ? b - a : b + 1440 - a
  } else {
    const min = take(new RegExp(`${L}(?:por )?(\\d{1,3})\\s*min(?:utos)?${R}`, 'iu'))
    if (min && Number(min[1]) >= 5) duration = Number(min[1])
    // "estudar 1h" sem "às" é ambíguo; aqui hora sempre é horário, e a prévia mostra antes de salvar
    const at = take(new RegExp(`${L}(?:às |as )?${HOUR}${R}`, 'iu'))
    if (at) time = timeOf(Number(at[1]) * 60 + Number(at[2] ?? at[3] ?? 0))
  }
  const title = (rest.replace(/[,\s]+$/, '') || 'Compromisso').slice(0, 160)
  return { kind: 'task', title: title[0].toUpperCase() + title.slice(1), day, time, duration, area: guessArea(text) }
}
