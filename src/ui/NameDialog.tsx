import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLife } from '../data/LifeProvider'
import { Dialog } from './kit'

/** Como o LIFE chama a pessoa. `welcome`: a pergunta logo depois de entrar pela primeira vez. */
export function NameDialog({ welcome, onClose }: { welcome?: boolean; onClose(): void }) {
  const { state, act } = useLife()
  const [name, setName] = useState(state.settings.name ?? '')
  const [error, setError] = useState('')
  const field = useRef<HTMLInputElement>(null)
  // a janela abre com o foco no primeiro botão; aqui o que interessa é digitar
  useEffect(() => field.current?.focus(), [])
  function save(e: FormEvent) {
    e.preventDefault()
    const typed = name.trim().replace(/\s+/g, ' ')
    if (!typed) return setError('Digite um nome.')
    if (typed !== state.settings.name) act(welcome ? `Prazer, ${typed.split(' ')[0]}!` : 'Nome salvo', { t: 'settings', settings: { ...state.settings, name: typed } })
    onClose()
  }
  const title = welcome ? 'Como você quer ser chamado?' : 'Seu nome'
  return (
    <Dialog label={title} onClose={onClose}>
      <form className="sheet" onSubmit={save}>
        <div className="cardhead"><h2>{title}</h2><button type="button" className="btn quiet" onClick={onClose}>{welcome ? 'Agora não' : 'Cancelar'}</button></div>
        <label className="field">Nome<input ref={field} className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" autoCapitalize="words" enterKeyHint="done" /></label>
        <p className="muted">Aparece na saudação do Início e no menu.{welcome && ' Dá para trocar depois, em Ajustes.'}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn pri">Salvar</button>
      </form>
    </Dialog>
  )
}
