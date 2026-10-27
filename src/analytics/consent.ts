import { gtag, pushDataLayer } from './dataLayer'

/**
 * SCRUM-54 · Consentimiento de cookies (Google Consent Mode v2).
 * Por defecto TODO lo que no es imprescindible queda `denied`: GA4 y el Pixel
 * de Meta no escriben cookies hasta que la persona acepta. La elección se
 * guarda 12 meses en este navegador; pasado ese plazo se vuelve a preguntar.
 */
export type ConsentChoice = 'accepted' | 'rejected'

const STORAGE_KEY = 'fenix.consent.v1'
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000
export const OPEN_CONSENT_EVENT = 'fenix:open-consent'

interface StoredConsent {
  choice: ConsentChoice
  at: string
}

function consentState(choice: ConsentChoice | null) {
  const value = choice === 'accepted' ? 'granted' : 'denied'
  return {
    analytics_storage: value,
    ad_storage: value,
    ad_user_data: value,
    ad_personalization: value,
  }
}

/** Elección guardada y vigente, o null si hay que preguntar. Nunca lanza. */
export function readConsent(now: number = Date.now()): ConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const stored = JSON.parse(raw) as Partial<StoredConsent>
    if (stored.choice !== 'accepted' && stored.choice !== 'rejected') return null
    const at = Date.parse(stored.at ?? '')
    if (Number.isNaN(at) || now - at > MAX_AGE_MS) return null
    return stored.choice
  } catch {
    return null
  }
}

/** Debe correr ANTES de cargar GTM: fija los valores por defecto y la elección previa. */
export function applyDefaultConsent(): void {
  gtag('consent', 'default', {
    ...consentState(null),
    functionality_storage: 'granted',
    security_storage: 'granted',
    wait_for_update: 500,
  })
  const previous = readConsent()
  if (previous) {
    gtag('consent', 'update', consentState(previous))
  }
}

/** Guarda la elección y avisa a GTM en el acto (sin recargar la página). */
export function saveConsent(choice: ConsentChoice): void {
  try {
    const stored: StoredConsent = { choice, at: new Date().toISOString() }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
  } catch {
    // Sin almacenamiento (modo privado): vale para esta visita.
  }
  gtag('consent', 'update', consentState(choice))
  pushDataLayer({ event: 'consent_update', consent_choice: choice })
}

/** Reabre el banner (enlace "Preferencias de cookies"). */
export function openConsentSettings(): void {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))
}
