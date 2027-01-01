import '@fontsource-variable/archivo/standard.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { applyTheme, savedTheme } from './lib/theme'
import { registerServiceWorker } from './lib/pwa'
import { newAddress } from './lib/env'
import { Moved } from './pages/Moved'
import { ErrorBoundary } from './ui/ErrorBoundary'
import './styles.css'

applyTheme(savedTheme())
registerServiceWorker()
const moved = newAddress()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>{moved ? <Moved to={moved} /> : <BrowserRouter><App /></BrowserRouter>}</ErrorBoundary>
  </StrictMode>,
)
// avisa o public/abrir.js que os arquivos carregaram
window.dispatchEvent(new Event('life:abriu'))
