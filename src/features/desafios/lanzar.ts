/**
 * SCRUM-80 · Lanzar el desafío (SPEC SCRUM-78 §1, §2, §4): copy del flujo y funciones puras
 * del cartel en vivo y de la hora sugerida tras un 409. Sin React.
 */
import {
  SANTIAGO_TIME_ZONE,
  SLOT_GROUPS,
  addDaysToKey,
  buildDaySlots,
  formatSantiagoTime,
  santiagoDayKey,
  slotAvailability,
} from '../../utils/matchSlots'
import type { DaySlot, OccupancyBlock, SlotGroupId } from '../../utils/matchSlots'
import { SLOT_BUSY_ERROR } from '../../utils/matchSlots'
import { MATCH_MAX_START_DAYS, START_HORIZON_ERROR, START_PAST_ERROR } from '../../utils/matchSchedule'
import type { RivalTeam, TeamSummary } from '../../services/teams'
import type { VenueDetail } from '../../services/venues'

/** Días elegibles: 14 desde mañana (SPEC §1 "Horario"). */
export const CHALLENGE_DAYS = 14

export const STEP_TITLES = {
  rival: '¿A quién desafías?',
  venue: '¿En qué cancha?',
  slot: '¿Cuándo se juega?',
  review: 'Tu desafío está listo',
} as const

/** SCRUM-165: acortado y al final del paso (brief SCRUM-164 §4.8). */
export const SLOT_HONEST_NOTE = 'Marcamos los partidos confirmados en Fénix. Confirma con la cancha.'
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
 * SCRUM-234 · Día con que abre el flujo: el de `?dia=` si es una fecha elegible (entre mañana y
 * mañana + 13); cualquier otro valor se ignora y parte en el primer día, como siempre.
 */
export function presetDay(raw: string | null, bounds: { min: string; max: string }): string {
  if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return bounds.min
  return raw >= bounds.min && raw <= bounds.max ? raw : bounds.min
}

/** SCRUM-234 · Bloque del horario (Mañana/Tarde/Noche) de `?franja=`; `null` = el de por defecto. */
export function presetBlock(raw: string | null): SlotGroupId | null {
  return SLOT_GROUPS.find((group) => group.id === raw)?.id ?? null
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

// SCRUM-129: reglas del paso de horario y del equipo por defecto (antes dentro de NewMatch.tsx).
export const DAY_REQUIRED_ERROR = 'Elige el día del partido'
/** SCRUM-129: el día fuera de "14 días desde mañana" (p. ej. manipulando el input) se valida también en JS. */
export const DAY_RANGE_ERROR = 'Elige un día entre mañana y los próximos 14 días'
export const SLOT_REQUIRED_ERROR = 'Elige la hora de inicio'
const MATCH_MAX_START_MS = MATCH_MAX_START_DAYS * 24 * 60 * 60 * 1000

/**
 * Validación del horario elegido (SCRUM-63): día e inicio requeridos; el día dentro de
 * `bounds` (SCRUM-129: de mañana a mañana + 13, en Chile); el inicio no puede haber pasado,
 * superar 1 año ni cruzarse con un bloque ocupado.
 */
export function validateSlot(
  dayKey: string,
  startIso: string,
  duration: number,
  blocks: readonly OccupancyBlock[],
  now: Date,
  bounds: { min: string; max: string },
): { day?: string; startAt?: string } {
  if (dayKey === '') {
    return { day: DAY_REQUIRED_ERROR, startAt: SLOT_REQUIRED_ERROR }
  }
  // "YYYY-MM-DD" se compara como texto.
  if (dayKey < bounds.min || dayKey > bounds.max) {
    return { day: DAY_RANGE_ERROR }
  }
  if (startIso === '') {
    return { startAt: SLOT_REQUIRED_ERROR }
  }
  const start = new Date(startIso)
  const availability = slotAvailability(start, duration, blocks, now)
  if (availability.disabled) {
    return { startAt: availability.reason === 'past' ? START_PAST_ERROR : SLOT_BUSY_ERROR }
  }
  if (start.getTime() > now.getTime() + MATCH_MAX_START_MS) {
    return { startAt: START_HORIZON_ERROR }
  }
  return {}
}

/**
 * SCRUM-129 · "Desafías con" al entrar: el equipo de `?teamId=` si lo capitaneo; si no, el primero
 * cuyo deporte admite la cancha de `?venueId=` ("Jugar aquí"); si no, el primero que capitaneo.
 */
export function defaultTeam(
  captainTeams: readonly TeamSummary[],
  presetTeamId: string | null,
  presetVenue: Pick<VenueDetail, 'sports' | 'archived'> | null,
): TeamSummary | undefined {
  const byId = captainTeams.find((team) => team.id === presetTeamId)
  if (byId) return byId
  const fits =
    presetVenue !== null && !presetVenue.archived
      ? captainTeams.find((team) => presetVenue.sports.includes(team.sport))
      : undefined
  return fits ?? captainTeams[0]
}

/**
 * SCRUM-198 · Rival precargado por "Pedir la revancha" (`state.rival` del enlace). Sin `state`
 * válido (recarga, enlace directo) el flujo parte sin rival, como siempre.
 */
export function presetRival(state: unknown): RivalTeam | null {
  const rival = (state as { rival?: Partial<RivalTeam> } | null)?.rival
  if (typeof rival !== 'object' || rival === null || typeof rival.id !== 'string' || typeof rival.name !== 'string') {
    return null
  }
  return {
    id: rival.id,
    name: rival.name,
    sport: rival.sport ?? 'futbol',
    logoUrl: typeof rival.logoUrl === 'string' ? rival.logoUrl : null,
    comunas: [],
    sharedComunas: 0,
  }
}

/** Equipo desde el que se pide la revancha (`state.rematchFrom` del enlace del cartel). */
export interface RematchFrom {
  teamId: string
  teamName: string
}

/**
 * SCRUM-199 (code-review de SCRUM-198) · La revancha se propone desde el equipo que jugó ese
 * partido, nunca desde otro que el usuario capitanee. Sin `state` válido, `null` (flujo normal).
 */
export function presetRematchFrom(state: unknown): RematchFrom | null {
  const from = (state as { rematchFrom?: Partial<RematchFrom> } | null)?.rematchFrom
  if (typeof from !== 'object' || from === null || typeof from.teamId !== 'string' || typeof from.teamName !== 'string') {
    return null
  }
  return { teamId: from.teamId, teamName: from.teamName }
}

/** Equipos con los que se puede lanzar: en una revancha, solo el que jugó (si lo capitanea). */
export function challengeTeams(captainTeams: readonly TeamSummary[], rematch: RematchFrom | null): TeamSummary[] {
  if (rematch === null) return [...captainTeams]
  return captainTeams.filter((team) => team.id === rematch.teamId)
}

/** Explicación cuando el usuario no capitanea el equipo que jugó el partido. */
export function rematchNotCaptainText(teamName: string): string {
  return `La revancha se pide desde ${teamName} y solo su capitán puede lanzarla.`
}
