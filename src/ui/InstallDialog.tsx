import { device, install, usePwa, type Device } from '../lib/pwa'
import { Dialog } from './kit'

const STEPS: Record<Device, string[]> = {
  iphone: [
    'Abra este endereço no Safari.',
    'Toque em Compartilhar (o quadrado com a seta para cima). Se não aparecer, ele está no botão de três pontos.',
    'Role e toque em Adicionar à Tela de Início.',
    'Deixe “Abrir como App da Web” ligado, se aparecer, e toque em Adicionar.',
    'Abra o LIFE pelo ícone e entre com a sua conta. O app guarda os dados separado do Safari, então pede o login uma vez.',
  ],
  android: [
    'Abra este endereço no Chrome.',
    'Toque no menu de três pontos, no canto de cima.',
    'Toque em Adicionar à tela inicial e depois em Instalar.',
    'Abra o LIFE pelo ícone.',
  ],
  computador: [
    'No Chrome ou no Edge, clique no ícone de instalar, no fim da barra de endereço.',
    'No celular, abra este mesmo endereço no Chrome (Android) ou no Safari (iPhone).',
  ],
}

/** Como instalar neste aparelho. Onde o navegador permite, um botão faz tudo. */
export function InstallDialog({ onClose }: { onClose(): void }) {
  const { canInstall } = usePwa()
  return (
    <Dialog label="Instalar o LIFE" onClose={onClose}>
      <div className="sheet">
        <div className="cardhead"><h2>Instalar o LIFE</h2><button type="button" className="btn quiet" onClick={onClose}>Fechar</button></div>
        <p className="muted">Fica na tela inicial como um aplicativo, em tela cheia, e abre sem internet.</p>
        {canInstall ? <button type="button" className="btn pri" onClick={() => { void install(); onClose() }}>Instalar agora</button>
          : <ol className="steps">{STEPS[device()].map((s) => <li key={s}>{s}</li>)}</ol>}
      </div>
    </Dialog>
  )
}
