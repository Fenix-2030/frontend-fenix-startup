/**
 * Formato de fútbol: token compartido del contrato de gestión deportiva (CONTRATO §1 equipo y §2
 * precio de la cancha). `"f5" | "f7" | "f11"` = 5, 7 u 11 jugadores por lado.
 *
 * Este archivo viaja idéntico en SCRUM-221 y SCRUM-223 (cada PR sale de `develop`): si lo cambias
 * en una rama, cámbialo igual en la otra para que el segundo merge no choque.
 */
export const FOOTBALL_FORMATS = ['f5', 'f7', 'f11'] as const

export type FootballFormat = (typeof FOOTBALL_FORMATS)[number]

export function isFootballFormat(value: unknown): value is FootballFormat {
  return typeof value === 'string' && (FOOTBALL_FORMATS as readonly string[]).includes(value)
}

/**
 * Lo que llega del wire → formato válido o `null`. El backend puede no enviar el campo todavía
 * (clave ausente), enviarlo en `null` o, a futuro, con un token que esta versión no conoce: en los
 * tres casos la app sigue como si no hubiera formato.
 */
export function toFootballFormat(value: unknown): FootballFormat | null {
  return isFootballFormat(value) ? value : null
}

/** Jugadores por lado. */
export const PLAYERS_PER_SIDE: Record<FootballFormat, number> = { f5: 5, f7: 7, f11: 11 }

/** Jugadores en cancha entre los dos equipos (10, 14 o 22): divisor de la cuota por jugador. */
export function playersOnPitch(format: FootballFormat): number {
  return PLAYERS_PER_SIDE[format] * 2
}

/** Sigla ("F7"): tarjetas de "¿Qué juegan?". */
export const FORMAT_CODES: Record<FootballFormat, string> = { f5: 'F5', f7: 'F7', f11: 'F11' }

/** Nombre completo ("Fútbol 7"): listas, detalle y precio de la cancha. */
export const FORMAT_NAMES: Record<FootballFormat, string> = {
  f5: 'Fútbol 5',
  f7: 'Fútbol 7',
  f11: 'Fútbol 11',
}

/** "7 por lado". */
export function perSideLabel(format: FootballFormat): string {
  return `${PLAYERS_PER_SIDE[format]} por lado`
}

/** Formato preseleccionado al crear un equipo de fútbol (SPEC "Crear equipo"). */
export const DEFAULT_TEAM_FORMAT: FootballFormat = 'f7'
