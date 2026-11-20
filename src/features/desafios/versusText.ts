import type { MatchDetail, MatchVenue } from '../../services/matches'
import { formatTime } from '../../utils/matchSchedule'
import { SANTIAGO_TIME_ZONE } from '../../utils/matchSlots'

/**
 * SCRUM-126 · textos del versus (SPEC SCRUM-78 §2, §4 y §7). Sin React: los usa el
 * detalle del desafío para la escena (aria-hidden) y su resumen `sr-only`.
 */

// Día en hora de Chile, igual que la hora (SCRUM-127): si no, en otra zona el día y la hora no calzan.
const dayFormat = new Intl.DateTimeFormat('es-CL', {
  timeZone: SANTIAGO_TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})

/** Comuna de la cancha (SCRUM-123); hasta que llegue, la ciudad. */
export function venueComuna(venue: MatchVenue): string {
  return venue.comuna?.nombre ?? venue.city
}

/** "sábado 26 de octubre" (sin la coma del formato es-CL). '—' si la fecha es inválida. */
export function versusDay(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : dayFormat.format(date).replace(',', '')
}

/** "18:00" (hora de inicio en Chile). '—' si la fecha es inválida. */
export function versusHour(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : formatTime(date)
}

/** "90 minutos" a partir de inicio y fin. '—' si alguna fecha es inválida o no hay duración. */
export function versusDuration(startIso: string, endIso: string): string {
  const minutes = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000)
  return Number.isNaN(minutes) || minutes <= 0 ? '—' : `${minutes} minutos`
}

/** true si el desafío sigue `propuesto` y su inicio ya pasó (SCRUM-95: el BE ya no deja responder). */
export function isExpiredProposal(match: Pick<MatchDetail, 'status' | 'startAt'>, now: Date = new Date()): boolean {
  const start = Date.parse(match.startAt)
  return match.status === 'propuesto' && !Number.isNaN(start) && start <= now.getTime()
}

/**
 * Resumen accesible de la escena (§4 "Accesible"): "A contra B, cancha, día, hora, duración".
 * Sin rival (partido legado): "A, desafío sin rival, cancha, …".
 */
export function versusSummary(match: MatchDetail, proponente: string, rival: string | null): string {
  return [
    rival === null ? `${proponente}, desafío sin rival` : `${proponente} contra ${rival}`,
    match.venue.name,
    versusDay(match.startAt),
    versusHour(match.startAt),
    versusDuration(match.startAt, match.endAt),
  ].join(', ')
}

/** Iniciales del escudo (máximo 2) cuando no hay logo o falla. */
export function teamInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((word) => word !== '')
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return letters.toLocaleUpperCase('es-CL')
}

const ARCHIVED_COPY = 'Este desafío ya no se puede responder. Uno de los equipos está archivado.'
const STILL_PENDING = 'El desafío sigue pendiente.'

/**
 * Copy de un 409 al responder (§2, corrección de triage 2026-11-07). Se muestra el `message`
 * del servidor; el texto solo elige la variante de §2: equipo archivado, o horario tomado
 * (SCRUM-18), donde el desafío sigue pendiente. El estado real lo da la relectura con `getMatch`.
 */
export function conflictCopy(message: string): string {
  if (/archivad/i.test(message)) {
    return ARCHIVED_COPY
  }
  return /horario/i.test(message) ? `${message.replace(/\.?$/, '.')} ${STILL_PENDING}` : message
}
