import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { formatKm, formatTime, reading, turnPages } from '../data/areas'
import { capture } from '../data/capture'
import { useLife } from '../data/LifeProvider'
import { newTask } from '../data/make'
import { logRun, waterTo } from '../data/actions'
import { areaLabel, type Part } from '../data/types'
import { formatMinutes, relativeDay } from '../lib/dates'
import { runToast } from './Health'
import { LAUNCH, type LaunchStart } from './LaunchDialog'

/** Exemplos de cada parte: os das partes desligadas não aparecem. */
const EXAMPLES: [Part, string][] = [
  ['saude', 'água 300 ml'], ['hoje', 'treino 18h30'], ['saude', 'corrida 2km 20min'],
  ['saude', 'dormi 7h30'], ['leituras', 'li 12 páginas'], ['hoje', 'dentista amanhã 15h'],
  ['financeiro', 'mercado 45,90'], ['financeiro', 'salário 2.000'], ['hoje', 'reunião sexta 10h'],
]
const MONEY = ['mercado 45,90', 'uber 23,50', 'salário 2.000,00']

/** Campo único: entende uma linha e mostra para onde ela vai ANTES de salvar. */
export function Capture({ onDone }: { onDone(): void }) {
  const life = useLife()
  const [text, setText] = useState('')
  const navigate = useNavigate()
  const got = capture(text, life.today)
  const book = reading(life.state)[0]
  const { hidden } = life.state.settings
  const visible = EXAMPLES.filter(([p]) => !hidden.includes(p))
  const onlyMoney = visible.length > 0 && visible.every(([p]) => p === 'financeiro')
  // três por linha, só com linhas completas
  const examples = onlyMoney ? MONEY : visible.slice(0, visible.length < 3 ? 3 : visible.length - (visible.length % 3)).map(([, s]) => s)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!got) return
    if (got.kind === 'water') {
      life.act(`+${got.ml} ml de água`, ...waterTo(life.state, life.today, (life.state.water[life.today] ?? 0) + got.ml))
    } else if (got.kind === 'sleep') {
      life.act('Sono anotado', { t: 'day', day: life.today, patch: { sleep: got.minutes } })
    } else if (got.kind === 'pages') {
      if (!book) return
      const patch = turnPages(book, got.n, life.today)
      life.act(patch.status ? 'Livro concluído' : `+${got.n} páginas`, { t: 'set', list: 'books', id: book.id, patch })
    } else if (got.kind === 'run') {
      const run = { day: life.today, meters: got.meters, seconds: got.seconds }
      const changes = logRun(life.state, run)
      life.act(runToast(life.state, life.today, run, changes), ...changes)
    } else if (got.kind === 'money') {
      const launch: LaunchStart = { kind: got.launch, value: got.value, text: got.text, category: got.category }
      void navigate('/financeiro', { state: { launch } })
    } else {
      life.act(`Anotado para ${relativeDay(got.day, life.today).toLowerCase()}`, {
        t: 'task.add', task: newTask({ title: got.title, dueOn: got.day, dueTime: got.time, duration: got.duration, area: got.area, health: got.health, amount: got.amount }),
      })
    }
    setText('')
    onDone()
  }
  const preview = !got
    ? 'Escreva do seu jeito. O LIFE descobre a área.'
    : got.kind === 'water'
      ? `Saúde: +${got.ml} ml de água hoje`
      : got.kind === 'sleep' ? `Saúde: ${formatMinutes(got.minutes)} de sono na última noite`
      : got.kind === 'pages' ? (book ? `Leituras: +${got.n} páginas em ${book.title}` : 'Leituras: comece um livro para anotar páginas')
      : got.kind === 'run' ? `Saúde: corrida de ${formatKm(got.meters)}${got.seconds ? ` em ${formatTime(got.seconds)}` : ''}, feita hoje`
      : got.kind === 'money' ? `Financeiro: ${LAUNCH[got.launch].toLowerCase()} de R$ ${got.value}. Abre para conferir`
      : [got.title, relativeDay(got.day, life.today), got.time && `às ${got.time}`, got.duration && formatMinutes(got.duration), areaLabel(got.area)].filter(Boolean).join(' · ')
  return (
    <form className="capture" onSubmit={submit}>
      <div>
        <input className="input" aria-label="Anotar" value={text} onChange={(e) => setText(e.target.value)} autoFocus enterKeyHint="done"
          placeholder={onlyMoney ? 'mercado 45,90' : 'dentista amanhã 15h'} maxLength={200} autoComplete="off" />
        <button className="btn pri" disabled={!got}>Anotar</button>
      </div>
      <p className="muted" aria-live="polite" style={{ minHeight: 20 }}>{preview}</p>
      <div className="examples" role="group" aria-label="Exemplos">
        {examples.map((s) => { const [first, ...more] = s.split(' '); return <button key={s} type="button" className="pill" onClick={() => setText(s)}><b>{first}</b> <small>{more.join(' ')}</small></button> })}
      </div>
    </form>
  )
}
