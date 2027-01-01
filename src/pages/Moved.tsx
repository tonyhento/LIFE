import { Logo } from '../ui/kit'

/** Mudanças feitas sem internet que não subiram para o banco antigo a tempo. */
function unsent(): number {
  try { return Object.keys(localStorage).filter((k) => /^life:[^:]+:op:/.test(k)).length } catch { return 0 }
}

/** Publicação antiga depois da mudança: não conecta no banco, só mostra o caminho. */
export function Moved({ to }: { to: string }) {
  const n = unsent()
  return (
    <div className="auth"><main><Logo /><h1>O LIFE mudou de endereço</h1>
      <p>Seus dados já estão lá. Entre com o mesmo e-mail e a mesma senha.</p>
      {n > 0 && (
        <p className="error" role="alert">
          Este aparelho tem {n === 1 ? '1 mudança que não foi enviada' : `${n} mudanças que não foram enviadas`} a tempo. Não apague este aplicativo e fale com quem cuida do LIFE.
        </p>
      )}
      <a className="btn pri" href={to}>Abrir o LIFE novo</a>
      <p className="muted">No celular, instale de novo pelo endereço novo: no iPhone, Compartilhar e Adicionar à Tela de Início; no Android, Instalar no menu do Chrome.{n === 0 && ' Depois, pode apagar este aplicativo antigo.'}</p>
    </main></div>
  )
}
