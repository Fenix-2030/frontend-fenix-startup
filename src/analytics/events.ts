import { pushDataLayer } from './dataLayer'

/**
 * SCRUM-54 · Eventos de negocio, con los nombres recomendados de GA4 cuando
 * existen. NUNCA llevan datos personales: ni email, ni nombre, ni ids.
 */
export type AuthMethod = 'email' | 'google'

/**
 * SCRUM-67 · Dónde estaba el CTA: texto inicial, escena final, barra fija (mobile) o cabecera
 * (desktop) del hero. SCRUM-84 · Cierre de la landing.
 * SCRUM-87 · Unión discriminada: `location` y `placement` no se combinan libremente.
 * `hero` para los CTA del hero; `landing` solo para el cierre de la página.
 */
export type HeroCtaParams =
  | { location: 'hero'; placement: 'inicio' | 'final' | 'barra' | 'cabecera' }
  | { location: 'landing'; placement: 'cierre' | 'demo' }
export type HeroCtaPlacement = HeroCtaParams['placement']

/**
 * CONTRATO CON GTM / GA4 (SCRUM-87, decisión del founder 2026-11-04). No cambiar sin avisar:
 * - `hero_scroll`: UN solo evento; la profundidad va en el parámetro `percent` (25 | 50 | 75 | 100),
 *   una vez por umbral y por visita. `track()` lo empuja al `dataLayer` SIEMPRE (con o sin
 *   consentimiento); el consentimiento lo aplican las etiquetas de GTM vía Consent Mode (la etiqueta
 *   GA4/Pixel debe seguir requiriéndolo). NO existen `hero_scroll_25/50/75/100`.
 *   En GTM: variable de capa de datos `percent` y un único activador `hero_scroll`.
 * - `cta_crear_cuenta` / `cta_login`: parámetros `location` ('hero' | 'landing') y `placement`
 *   ('inicio' | 'final' | 'barra' | 'cabecera' | 'cierre'); `landing` solo con `cierre`.
 *   Un activador que filtre `location = hero` NO verá los CTA del cierre.
 * - SCRUM-72: `placement: 'demo'` (con `location: 'landing'`) para los CTA de la demo
 *   "1 · Arma tu equipo". `demo_equipo_inicio` (sin parámetros, una vez por visita, al primer
 *   gesto) y `demo_equipo_completada` (`sport`: 'futbol' | 'basket'). Nunca el nombre del equipo.
 * - SCRUM-81: `cartel_compartido` al compartir o descargar el cartel del partido; `method`
 *   ('share' | 'download') y `format` ('post' 1080×1350 | 'story' 1080×1920). Sin equipos ni ids.
 */
export type AnalyticsEvent =
  | { name: 'cta_crear_cuenta'; params: HeroCtaParams }
  | { name: 'cta_login'; params: HeroCtaParams }
  /** Profundidad del recorrido del hero; una vez por umbral y visita. */
  | { name: 'hero_scroll'; params: { percent: 25 | 50 | 75 | 100 } }
  /** SCRUM-72: primer gesto en la demo "Arma tu equipo" de la landing. */
  | { name: 'demo_equipo_inicio'; params?: undefined }
  /** SCRUM-72: la demo llegó a 5 jugadores. Sin PII: nunca el nombre del equipo. */
  | { name: 'demo_equipo_completada'; params: { sport: 'futbol' | 'basket' } }
  | { name: 'sign_up'; params: { method: AuthMethod } }
  | { name: 'login'; params: { method: AuthMethod } }
  | { name: 'create_team'; params: { sport: string } }
  | { name: 'create_venue'; params: { sports: string } }
  | { name: 'propose_match'; params: { sport: string } }
  | { name: 'accept_match'; params?: undefined }
  | { name: 'reject_match'; params?: undefined }
  /** SCRUM-81: cartel del partido compartido (menú nativo) o descargado. No se envía si se cancela. */
  | { name: 'cartel_compartido'; params: { method: 'share' | 'download'; format: 'post' | 'story' } }

export function track(event: AnalyticsEvent): void {
  pushDataLayer({ event: event.name, ...(event.params ?? {}) })
}

/** Alta o ingreso, según lo que respondió el backend. */
export function trackAuth(method: AuthMethod, isNewUser: boolean): void {
  track(isNewUser ? { name: 'sign_up', params: { method } } : { name: 'login', params: { method } })
}

// ids de la API (cuid u otros tokens largos) → ":id", para agrupar páginas en GA4.
const ID_SEGMENT = /^(?=.*\d)[A-Za-z0-9_-]{12,}$/

/** `/partidos/clx9…` → `/partidos/:id`; sin query ni hash (pueden traer datos). */
export function normalizePath(pathname: string): string {
  // SCRUM-194: el token de una invitación (`/i/:token`) es secreto y puede ser corto: nunca sale.
  if (/^\/i\/[^/]+\/?$/.test(pathname)) {
    return '/i/:token'
  }
  const path = pathname
    .split('/')
    .map((segment) => (ID_SEGMENT.test(segment) ? ':id' : segment))
    .join('/')
  return path.length > 1 ? path.replace(/\/$/, '') : '/'
}

export function trackPageView(pathname: string, title: string): void {
  const page_path = normalizePath(pathname)
  pushDataLayer({
    event: 'page_view',
    page_path,
    page_location: `${window.location.origin}${page_path}`,
    page_title: title,
  })
}
