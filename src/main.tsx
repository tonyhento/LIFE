import '@fontsource-variable/archivo/standard.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './App'
import { applyTheme, savedTheme } from './lib/theme'
import { registerServiceWorker } from './lib/pwa'
import './styles.css'

applyTheme(savedTheme())
registerServiceWorker()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter><App /></BrowserRouter>
  </StrictMode>,
)
