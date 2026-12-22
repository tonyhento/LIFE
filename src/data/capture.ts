import { addDays, timeOf, weekday } from '../lib/dates'
import { parseMoney } from '../raiz/financeiro/domain/money'
import { HEALTH_AREA, type Area, type GoalSource, type Health } from './types'

export type Captured =
  | { kind: 'water'; ml: number }
  | { kind: 'sleep'; minutes: number }
  | { kind: 'pages'; n: number }
  | { kind: 'run'; meters: number; seconds: number | null }
  | { kind: 'money'; launch: 'despesa' | 'receita' | 'compra' | 'fatura' | 'guardar' | 'resgatar' | 'transferencia'; value: string; text: string; category: string }
  | { kind: 'task'; title: string; day: string; time: string | null; duration: number | null; area: Area; health: Health | null; amount: number | null }

const WORDS: [Area, RegExp][] = [
  ['treino', /\b(trein\w*|academia|corrida|correr|muscula\w*|cardio|sono|(beber|tomar) .*[aá]gua)\b/],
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

const HEALTH: [Health, RegExp][] = [
  ['corrida', /\b(corrida|correr)\b/], ['treino', /\b(trein\w*|academia|muscula\w*)\b/], ['agua', /\b(beber|tomar) .*[aá]gua\b/], ['sono', /\bsono\b/],
]
/** O que a tarefa registra em Saúde ao ser concluída, com a quantidade prevista (ml ou metros). */
export function guessHealth(text: string): { health: Health | null; amount: number | null } {
  const t = text.toLowerCase()
  const health = HEALTH.find(([, re]) => re.test(t))?.[0] ?? null
  const n = (re: RegExp, k: number) => { const m = re.exec(t); const v = m ? Math.round(Number(m[1].replace(',', '.')) * k) : 0; return v >= 1 && v <= 1_000_000 ? v : null }
  if (health === 'corrida') return { health, amount: n(/(\d+(?:[.,]\d+)?)\s*km(?![\p{L}])/u, 1000) }
  if (health === 'agua') return { health, amount: n(/(\d+)\s*ml(?![\p{L}])/u, 1) ?? n(/(\d+(?:[.,]\d+)?)\s*l(?:itros?)?(?![\p{L}])/u, 1000) ?? 250 }
  return { health, amount: null }
}
/** "Correr 5 km" já diz tudo: área, quanto e de onde vem o andamento. */
export function guessGoal(title: string): { area: Area; source: GoalSource; target: string } | null {
  const t = title.toLowerCase()
  const num = (re: RegExp) => re.exec(t)?.[1]
  const { health } = guessHealth(t)
  const km = num(/(\d+(?:[.,]\d+)?)\s*km(?![\p{L}])/u)
  // até uma maratona é uma corrida só; acima disso, soma
  if (km && health === 'corrida') return { area: HEALTH_AREA, source: Number(km.replace(',', '.')) > 42.2 || /\b(por m[eê]s|no ano|no total|somar)\b/.test(t) ? 'km' : 'corrida', target: km.replace('.', ',') }
  if (health === 'corrida') return { area: HEALTH_AREA, source: 'corrida', target: '' }
  if (health === 'treino') return { area: HEALTH_AREA, source: 'treinos', target: num(/(\d+)/) ?? '' }
  const books = num(/\bler (\d+) livros?\b/)
  return books ? { area: 'leitura', source: 'livros', target: books } : null
}

export function guessArea(text: string): Area {
  const t = text.toLowerCase()
  return WORDS.find(([, re]) => re.test(t))?.[0] ?? 'pessoal'
}

const SPEND: [string, RegExp][] = [
  ['Lazer', /\b(cinema|bar|lazer|lanche|pizza|show|jogo)\b/], ['Mercado', /\b(mercado|padaria|feira|a[cç]ougue)\b/],
  ['Transporte', /\b(gasolina|uber|[oô]nibus|moto|combust[ií]vel|estacionamento)\b/], ['Saúde', /(farm[aá]cia|rem[eé]dio|academia|dentista|consulta)/],
  ['Estudos', /\b(curso|livro|faculdade|p[oó]s)\b/], ['Casa', /\b(aluguel|luz|internet|g[aá]s|condom[ií]nio)\b/],
]
/**
 * Dinheiro só quando há certeza: centavos, "R$", "reais" ou um verbo claro.
 * "estudar capítulo 3" continua sendo tarefa. Nunca grava direto: abre o formulário.
 */
function money(q: string): Captured | null {
  const m = q.match(/^(.*?)\s*(R\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:[.,]\d{1,2})?)\s*(reais)?$/i)
  if (!m || !m[1].trim() || /[\d/:.,-]$/.test(m[1]) || !parseMoney(m[3])) return null
  const w = m[1].toLowerCase().trim()
  const verb = /^(recebi|sal[aá]rio|dep[oó]sito|guardar|guardei|poupar|resgatar|resgatei|transferi|transferir|gastei|comprei|paguei)(?![\p{L}])/u.exec(w)?.[1]
  if (!verb && !m[2] && !m[4] && !/[.,]\d{1,2}$/.test(m[3])) return null
  const credit = /\s*(?:no |na )?(cart[aã]o|cr[eé]dito)(?: de cr[eé]dito)?(?![\p{L}])/iu
  const launch = /fatura/.test(w) ? 'fatura' : /^(guard|poup)/.test(w) ? 'guardar' : /^resgat/.test(w) ? 'resgatar' : /^transf/.test(w) ? 'transferencia'
    : /^(recebi|sal|dep)/.test(w) ? 'receita' : credit.test(w) ? 'compra' : 'despesa'
  const text = m[1].replace(credit, '').replace(/^(gastei|comprei|paguei|recebi)\s*/i, '').replace(/^(com|no|na|em|de)\s+/i, '').replace(/\s+(por|de)$/i, '').trim()
  return { kind: 'money', launch, value: m[3], text: text && text[0].toUpperCase() + text.slice(1), category: SPEND.find(([, re]) => re.test(w))?.[0] ?? 'Outros' }
}

/** Entende uma linha: "dentista amanhã 15h", "serviço 8h às 12h", "água 500". */
export function capture(text: string, today: string): Captured | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  if (!rest) return null
  const water = rest.match(/^[aá]gua(?:\s+(\d{2,4})(?:\s*ml)?)?$/i)
  if (water) return { kind: 'water', ml: Number(water[1] ?? 250) }
  const slept = rest.match(/^dormi\s+(\d{1,2})(?:\s*h(?:oras?)?\s*([0-5]\d)?|:([0-5]\d))?$/i)
  if (slept && Number(slept[1]) <= 16) return { kind: 'sleep', minutes: Number(slept[1]) * 60 + Number(slept[2] ?? slept[3] ?? 0) }
  const pages = rest.match(/^li\s+(\d{1,4})(?:\s*p[aá]g(?:inas?)?\.?)?$/i)
  if (pages && Number(pages[1]) > 0) return { kind: 'pages', n: Number(pages[1]) }
  // "corrida 2km - 20min" já aconteceu; "corrida 5km" ou "corrida 5km amanhã" é plano (tarefa)
  const run = rest.match(/^(corrida|corri|correr)(?:\s+de)?\s+(\d+(?:[.,]\d+)?)\s*km(?:\s*(?:-|–|em|,|\/|e)?\s*(\d{1,3})(?::([0-5]\d))?\s*(?:min(?:utos?)?|m|')?)?$/i)
  if (run && (run[3] || /^corri$/i.test(run[1]))) {
    const meters = Math.round(Number(run[2].replace(',', '.')) * 1000)
    if (meters >= 1 && meters <= 1_000_000) return { kind: 'run', meters, seconds: run[3] ? Number(run[3]) * 60 + Number(run[4] ?? 0) || null : null }
  }
  const cash = money(rest)
  if (cash) return cash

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
    if (!ok) return { kind: 'task', title: text.trim(), day: today, time: null, duration: null, area: guessArea(text), ...guessHealth(text) }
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
  return { kind: 'task', title: title[0].toUpperCase() + title.slice(1), day, time, duration, area: guessArea(text), ...guessHealth(text) }
}
