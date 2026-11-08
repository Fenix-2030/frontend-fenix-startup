/**
 * SCRUM-80 · Lanzar el desafío (SPEC SCRUM-78 §1, §2, §4): copy del flujo y funciones puras
 * del cartel en vivo y de la hora sugerida tras un 409. Sin React.
 */
import {
  SANTIAGO_TIME_ZONE,
  addDaysToKey,
  buildDaySlots,
  formatSantiagoTime,
  santiagoDayKey,
  slotAvailability,
} from '../../utils/matchSlots'
import type { DaySlot, OccupancyBlock } from '../../utils/matchSlots'

/** Días elegibles: 14 desde mañana (SPEC §1 "Horario"). */
export const CHALLENGE_DAYS = 14

export const STEP_TITLES = {
  rival: '¿A quién desafías?',
  venue: '¿En qué cancha?',
  slot: '¿Cuándo se juega?',
  review: 'Tu desafío está listo',
} as const

export const SLOT_HONEST_NOTE =
  'Marcamos los horarios con partido confirmado en Fénix. Confirma con la cancha que esté disponible.'
export const REVIEW_NOTE = 'El otro capitán lo recibe en su bandeja y lo acepta o lo rechaza.'
export const SENT_NOTE = 'Lo verá en su bandeja de Fénix.'

// §2 Estados
export const NO_COMUNAS_TEXT = 'Agrega las comunas de tu equipo para ver rivales cerca'
export const OWN_TEAM_ERROR = 'No puedes proponer un partido a un equipo que capitaneas. Elige otro rival.'
export const SPORT_ERROR =
  'El deporte debe coincidir con el de ambos equipos y estar admitido por la cancha. Elige otra cancha.'
export const BLOCK_ERROR = 'Elige un inicio en punto o y media, y 60, 90 o 120 minutos.'
export const DATE_GONE_ERROR = 'Esa fecha ya no se puede usar. Elige otra.'
export const NOT_CAPTAIN_ERROR = 'Solo el capitán del equipo puede lanzar desafíos.'
export const NOT_FOUND_ERROR = 'Esa cancha o ese equipo ya no está en Fénix. Elige de nuevo.'
export const OFFLINE_ERROR = 'Se cortó la conexión. Tu cartel sigue aquí: reintenta cuando vuelvas a tener señal.'
export const RETIRED_TEXT = 'Retiraste el desafío'

export function noRivalsText(sportLabel: string): string {
  return `No hay equipos de ${sportLabel} en tus comunas`
}

export function noVenuesText(sportLabel: string): string {
  return `Todavía no hay canchas de ${sportLabel} en Fénix`
}

export function sentTitle(rivalName: string): string {
  return `Desafío enviado a ${rivalName}.`
}

/**
 * Mensaje del 409 al lanzar (SPEC §2): con la hora sugerida si la hay; `undefined` mientras la
 * ocupación se recarga (solo la primera frase).
 */
export function takenText(venueName: string, suggestion: DaySlot | null | undefined): string {
  const base = `Esa hora se acaba de tomar en ${venueName}.`
  if (suggestion === undefined) return base
  return suggestion ? `${base} Te sugerimos las ${suggestion.label}.` : `${base} Elige otro horario.`
}

/** `min`/`max` del día: de mañana a mañana + 13 (14 días), en Chile. */
export function challengeDayBounds(now: Date = new Date()): { min: string; max: string } {
  const today = santiagoDayKey(now)
  return { min: addDaysToKey(today, 1), max: addDaysToKey(today, CHALLENGE_DAYS) }
}

/**
 * Hora sugerida tras un 409 (SPEC §2): el primer inicio del mismo día posterior al tomado que
 * no choca con la ocupación recargada. El backend no la envía; `null` si no queda ninguno.
 */
export function nextFreeSlot(
  dayKey: string,
  takenIso: string,
  duration: number,
  blocks: readonly OccupancyBlock[],
  now: Date,
): DaySlot | null {
  const taken = Date.parse(takenIso)
  return (
    buildDaySlots(dayKey).find(
      (slot) => slot.start.getTime() > taken && !slotAvailability(slot.start, duration, blocks, now).disabled,
    ) ?? null
  )
}

const longDayFormat = new Intl.DateTimeFormat('es-CL', {
  timeZone: SANTIAGO_TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
})

/** "sábado 14" en Chile. */
export function formatLongDay(date: Date): string {
  return longDayFormat
    .formatToParts(date)
    .filter((part) => part.type === 'weekday' || part.type === 'day')
    .map((part) => part.value)
    .join(' ')
}

export interface CartelData {
  teamName: string
  rivalName: string | null
  venueName: string | null
  /** ISO del inicio elegido o null. */
  startIso: string | null
  duration: number
}

/**
 * Resumen accesible del cartel (SPEC §4 "Accesible"): "Halcones contra Deportivo Ñuñoa,
 * Parque X, sábado 14, 20:00, 90 minutos". Solo lo ya elegido.
 */
export function cartelSummary({ teamName, rivalName, venueName, startIso, duration }: CartelData): string {
  const parts = [rivalName ? `${teamName} contra ${rivalName}` : `${teamName} contra un rival por elegir`]
  if (venueName) parts.push(venueName)
  if (startIso) {
    const start = new Date(startIso)
    parts.push(formatLongDay(start), formatSantiagoTime(start), `${duration} minutos`)
  }
  return parts.join(', ')
}
