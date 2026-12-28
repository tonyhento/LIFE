import { Component, type ErrorInfo, type ReactNode } from 'react'

/** Um erro numa tela mostra o que houve e um caminho de volta, em vez de apagar tudo. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }
  static getDerivedStateFromError(error: unknown) { return { error: error instanceof Error ? error : new Error(String(error)) } }
  componentDidCatch(error: unknown, info: ErrorInfo) { console.error(error, info.componentStack) }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="auth"><div className="stack" role="alert">
        <h1>Esta tela não abriu</h1>
        <p className="muted">Seus dados continuam guardados. Tente recarregar. Se acontecer de novo, mande uma foto desta tela.</p>
        <button type="button" className="btn pri" onClick={() => location.reload()}>Recarregar</button>
        <button type="button" className="btn" onClick={() => location.assign('/')}>Ir para o Início</button>
        <p className="muted" style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{location.pathname}: {error.message}</p>
      </div></div>
    )
  }
}
