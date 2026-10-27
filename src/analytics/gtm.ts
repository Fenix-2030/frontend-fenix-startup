import { applyDefaultConsent } from './consent'
import { pushDataLayer } from './dataLayer'

const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/

/** ID del contenedor si está bien configurado; null = la app no mide nada. */
export function gtmId(): string | null {
  const raw = import.meta.env.VITE_GTM_ID?.trim().toUpperCase() ?? ''
  return GTM_ID_PATTERN.test(raw) ? raw : null
}

export function isAnalyticsEnabled(): boolean {
  return gtmId() !== null
}

let started = false

/**
 * SCRUM-54 · Arranca la medición una sola vez, antes de pintar la app:
 * 1) consentimiento por defecto (denied) y elección previa;
 * 2) script de GTM. Sin VITE_GTM_ID válido no hace nada.
 */
export function initAnalytics(): void {
  const id = gtmId()
  if (!id || started) return
  started = true
  applyDefaultConsent()
  pushDataLayer({ 'gtm.start': Date.now(), event: 'gtm.js' })
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`
  document.head.appendChild(script)
}
