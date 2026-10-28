import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { initAnalytics } from './analytics/gtm'
import '@fontsource-variable/archivo/wdth.css'
import './styles/index.css'

// SCRUM-54: consentimiento por defecto + GTM antes de pintar (sin VITE_GTM_ID no hace nada).
initAnalytics()

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('No se encontró el elemento #root en index.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
