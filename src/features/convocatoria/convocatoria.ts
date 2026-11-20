/**
 * SCRUM-227 · Lógica pura de la convocatoria (SPEC gestión deportiva "Convocatoria", CONTRATO §4):
 * borrador del capitán, conteos, textos y la cuota por jugador. Sin React.
 */
import { ApiError } from '../../services/api'
import type { Callup, CallupResponse, CallupRole, CallupSelection } from '../../services/callup'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import { errorMessage } from '../../utils/errors'
import { formatShortDay, formatTime } from '../../utils/matchSchedule'
import { SANTIAGO_TIME_ZONE } from '../../utils/matchSlots'

export interface DraftPlayer {
  userId: string
  name: string
  isCaptain: boolean
  role: CallupRole
  response: CallupResponse | null
}

/** Lista que arma el capitán antes de guardar. */
export interface CallupDraft {
  players: DraftPlayer[]
  notConvened: { userId: string; name: string }[]
}

/** Destino de una ficha en el menú "Titular / Banca / Quitar" (`null` = quitar). */
export type Placement = CallupRole | null

export const ROLE_LABELS: Record<CallupRole, string> = { titular: 'Titular', banca: 'Banca' }

export const CLOSED_TEXT = 'La convocatoria está cerrada: el partido ya empezó, se rechazó o se canceló. Puedes verla, pero ya no cambiarla.'
export const PROPOSED_TEXT = 'Les avisaremos cuando el rival acepte.'
export const DECLINE_HINT = 'Si no puedes, tu capitán recibe el aviso para reemplazarte.'
export const LOAD_ERROR = 'No pudimos cargar la convocatoria. Intenta de nuevo en unos minutos.'

export function draftFrom(callup: Callup): CallupDraft {
  return {
    players: callup.players.map(({ userId, name, isCaptain, role, response }) => ({ userId, name, isCaptain, role, response })),
    notConvened: (callup.notConvened ?? []).map(({ userId, name }) => ({ userId, name })),
  }
}

/**
 * Mueve una ficha: a titular o banca (desde donde esté) o fuera de la convocatoria. Quien sigue
 * convocado conserva su respuesta; quien entra desde "No convocados" parte sin responder. No deja
 * pasar de {@link CALLUP_MAX_PLAYERS} convocados.
 */
export function placePlayer(draft: CallupDraft, userId: string, target: Placement): CallupDraft {
  const current = draft.players.find((player) => player.userId === userId)
  if (current) {
    if (target === null) {
      return {
        players: draft.players.filter((player) => player.userId !== userId),
        notConvened: [...draft.notConvened, { userId, name: current.name }],
      }
    }
    return { ...draft, players: draft.players.map((player) => (player.userId === userId ? { ...player, role: target } : player)) }
  }
  const outside = draft.notConvened.find((player) => player.userId === userId)
  if (!outside || target === null || draft.players.length >= CALLUP_MAX_PLAYERS) {
    return draft
  }
  return {
    players: [...draft.players, { userId, name: outside.name, isCaptain: false, role: target, response: null }],
    notConvened: draft.notConvened.filter((player) => player.userId !== userId),
  }
}

export interface DraftCounts {
  titulares: number
  banca: number
  sinResponder: number
}

export function draftCounts(draft: CallupDraft): DraftCounts {
  let titulares = 0
  let banca = 0
  let sinResponder = 0
  for (const player of draft.players) {
    if (player.role === 'titular') titulares += 1
    else banca += 1
    if (player.response === null) sinResponder += 1
  }
  return { titulares, banca, sinResponder }
}

/** Cuerpo del PUT: `[{ userId, role }]`. */
export function draftSelection(draft: CallupDraft): CallupSelection[] {
  return draft.players.map(({ userId, role }) => ({ userId, role }))
}

/** ¿El borrador difiere de lo guardado? (mismo conjunto y mismos roles, sin importar el orden). */
export function isDirty(draft: CallupDraft, saved: Callup): boolean {
  if (draft.players.length !== saved.players.length) return true
  const roles = new Map(saved.players.map((player) => [player.userId, player.role]))
  return draft.players.some((player) => roles.get(player.userId) !== player.role)
}

/** Texto bajo cada ficha del capitán. */
export function responseLabel(response: CallupResponse | null): string {
  if (response === 'voy') return 'Va'
  if (response === 'no_puedo') return 'No puede'
  return 'Sin responder'
}

/** "Ana", "Ana y Beto", "Ana, Beto y Caro". */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`
}

/** "Ya confirmaron 2 de 5: Ana y Beto." · sin confirmados: "Nadie ha confirmado todavía (0 de 5)." */
export function confirmedText(players: readonly { name: string; response: CallupResponse | null }[]): string {
  const going = players.filter((player) => player.response === 'voy').map((player) => player.name)
  if (going.length === 0) return `Nadie ha confirmado todavía (0 de ${players.length}).`
  const verb = going.length === 1 ? 'Ya confirmó' : 'Ya confirmaron'
  return `${verb} ${going.length} de ${players.length}: ${listNames(going)}.`
}

const weekdayFormat = new Intl.DateTimeFormat('es-CL', { timeZone: SANTIAGO_TIME_ZONE, weekday: 'long' })

/** "sábado" (día de la semana en hora de Chile); vacío si la fecha es inválida. */
export function weekdayName(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : weekdayFormat.format(date)
}

/** "sáb 21 nov · 20:00" en hora de Chile; '—' si la fecha es inválida. */
export function callupWhen(startAt: string): string {
  const start = new Date(startAt)
  return Number.isNaN(start.getTime()) ? '—' : `${formatShortDay(start)} · ${formatTime(start)}`
}

/**
 * Precio por hora de la cancha (CONTRATO §2, `price.perHour`), leído sin asumir que el cliente de
 * canchas ya lo tipa: `null` si la cancha no tiene precio o la API no lo envía.
 */
export function venuePerHour(venue: unknown): number | null {
  if (typeof venue !== 'object' || venue === null) return null
  const price = (venue as { price?: unknown }).price
  if (typeof price !== 'object' || price === null) return null
  const perHour = (price as { perHour?: unknown }).perHour
  return typeof perHour === 'number' && Number.isFinite(perHour) && perHour > 0 ? perHour : null
}

/** Cuota = precio por hora × duración ÷ convocados (redondeada al peso); `null` si no aplica. */
export function perPlayerFee(perHour: number | null, startAt: string, endAt: string, convened: number): number | null {
  if (perHour === null || convened <= 0) return null
  const hours = (Date.parse(endAt) - Date.parse(startAt)) / 3_600_000
  if (!Number.isFinite(hours) || hours <= 0) return null
  return Math.round((perHour * hours) / convened)
}

const clpFormat = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 })

/** "$25.000". */
export function formatClp(amount: number): string {
  return `$${clpFormat.format(amount)}`
}

export interface CallupFailure {
  message: string
  /** El BE dijo que la convocatoria está cerrada: la vista pasa a solo lectura. */
  closed: boolean
  /** El estado real cambió: hay que releer la convocatoria. */
  refetch: boolean
  /** El usuario es miembro de los dos equipos y falta elegir con cuál. */
  teamRequired: boolean
}

/** Traduce un error de guardar o responder a lo que la pantalla muestra y hace. */
export function callupFailure(error: unknown): CallupFailure {
  const base = { closed: false, refetch: false, teamRequired: false }
  if (!(error instanceof ApiError)) return { ...base, message: errorMessage(error) }
  switch (error.code) {
    case 'CALLUP_CLOSED':
      return { ...base, message: CLOSED_TEXT, closed: true, refetch: true }
    case 'TEAM_REQUIRED':
      return { ...base, message: 'Elige con qué equipo ves la convocatoria.', teamRequired: true }
    case 'NOT_CONVENED':
      return { ...base, message: 'Ya no estás en la convocatoria. Actualizamos la lista.', refetch: true }
    case 'NOT_A_MEMBER':
      return { ...base, message: 'Alguien de la lista ya no es parte del equipo. Actualizamos la convocatoria.', refetch: true }
    default:
      break
  }
  if (error.status === 403 || error.status === 404) {
    return { ...base, message: 'La convocatoria cambió y ya no puedes hacer esto. Actualizamos la lista.', refetch: true }
  }
  return { ...base, message: errorMessage(error, 'No pudimos guardar. Intenta de nuevo.') }
}

/** ¿El error de carga pide elegir equipo? */
export function isTeamRequired(error: unknown): boolean {
  return error instanceof ApiError && error.status === 400 && error.code === 'TEAM_REQUIRED'
}
