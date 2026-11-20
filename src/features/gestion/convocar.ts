import type { CallupRole, CallupSelection } from '../../services/callup'
import { CALLUP_MAX_PLAYERS } from '../../services/callup'
import type { TeamDetail } from '../../services/teams'
import { listNames } from '../convocatoria/convocatoria'
import { formatCLP } from '../canchas/precio'
import { weekdayOf } from '../panel/panel'
import { availabilitySlotOf, weekdayName } from './gestion'
import type { Crew, VenueCost } from './gestion'

/**
 * Épica SCRUM-213 · Convocatoria antes de enviar (SCRUM-237) y plan del partido en la revisión
 * (SCRUM-238). Sin React. Regla de la épica: lo que la app no sabe no se muestra; sin
 * disponibilidad no se preelige a nadie y el paso se puede dejar para después.
 */

export interface RosterPlayer {
  userId: string
  name: string
  isCaptain: boolean
}

/** Quién va y de qué: sin entrada = fuera de la convocatoria. */
export type Picks = Readonly<Record<string, CallupRole>>

/** Con menos de dos personas no hay a quién convocar: el paso no aparece. */
export const ROSTER_MIN = 2

export const CALLUP_FALLBACK_TITLE = '¿Quiénes van?'
export const CALLUP_HINT = 'Toca una ficha para cambiarla: titular, banca o fuera.'
export const NO_PRESELECTION_TEXT = 'Tu plantel todavía no marca cuándo puede, así que no preelegimos a nadie.'
export const CALLUP_LATER_LABEL = 'Convocar después'
export const CALLUP_NOW_LABEL = 'Convocar ahora'
export const CALLUP_PICK_HOUR_TEXT = 'Elige la hora para ver quiénes pueden.'
/** SCRUM-240 · Página única de escritorio. */
export const DESK_TITLE = 'Lanza tu desafío'
export const DESK_MESSAGE_TITLE = '¿Le dices algo al rival?'
export const CALLUP_NEXT_LABEL = 'Revisar el desafío'
export const CALLUP_LIMIT_TEXT = `Llegaste al máximo de ${CALLUP_MAX_PLAYERS} convocados.`

export const PLAN_TITLE = 'Plan del partido'
export const PLAN_LATER_TEXT = 'La armas después, en la página del partido'
/** Página única: la convocatoria está a la vista pero aún sin nadie (p. ej. falta elegir la hora). */
export const PLAN_EMPTY_TEXT = 'Todavía sin convocados'
export const PLAN_BOOKING_TEXT = 'La coordinas con la cancha cuando acepten'
export const PLAN_NOTE = 'Nadie paga ni se reserva nada hasta que acepten.'

export const MESSAGE_LABEL = 'Mensaje al capitán rival (opcional)'
export const MESSAGE_MAX = 280
export const MESSAGE_LENGTH_ERROR = `El mensaje puede tener hasta ${MESSAGE_MAX} caracteres.`
export const MESSAGE_OFFENSIVE_ERROR = 'Ese mensaje no sale así. Escríbelo con respeto, como en la cancha.'

export const SEND_LABEL = 'Enviar desafío'
export const SENDING_LABEL = 'Enviando…'

export const CALLUP_FAILED_TEXT = 'El desafío salió, pero no pudimos guardar la convocatoria.'
export const CALLUP_LINK_LABEL = 'Armar convocatoria'

/** Plantel del equipo para convocar: los capitanes primero y el resto en el orden del equipo. */
export function rosterOf(team: Pick<TeamDetail, 'members'> | null): RosterPlayer[] {
  if (team === null || !Array.isArray(team.members)) return []
  const players = team.members.map((member) => ({
    userId: member.userId,
    name: member.user.name,
    isCaptain: member.role === 'capitan',
  }))
  return [...players.filter((player) => player.isCaptain), ...players.filter((player) => !player.isCaptain)]
}

/**
 * Quiénes marcaron que pueden ese día a esa hora (su franja de disponibilidad). `null` si la app
 * no tiene el dato: sin disponibilidad, sin hora elegida o sin la lista de nombres (solo llega al capitán).
 */
export function availableIds(crew: Crew | null, dayKey: string, minutes: number | null): ReadonlySet<string> | null {
  const day = weekdayOf(dayKey)
  if (crew === null || minutes === null || day === null) return null
  const slot = availabilitySlotOf(minutes)
  const cell = crew.availability.slots.find((item) => item.day === day && item.slot === slot)
  return cell && cell.members !== null ? new Set(cell.members.map((member) => member.userId)) : null
}

/**
 * Convocatoria sugerida: los que pueden a esa hora, titulares hasta completar el formato y el resto
 * a la banca (sin formato, todos titulares). Sin el dato de quién puede no se preelige a nadie.
 */
export function preselect(
  roster: readonly RosterPlayer[],
  available: ReadonlySet<string> | null,
  needed: number | null,
): Picks {
  const picks: Record<string, CallupRole> = {}
  if (available === null) return picks
  const able = roster.filter((player) => available.has(player.userId)).slice(0, CALLUP_MAX_PLAYERS)
  able.forEach((player, index) => {
    picks[player.userId] = needed === null || index < needed ? 'titular' : 'banca'
  })
  return picks
}

/** Convocados del plantel, en su orden: lo que se guarda con `PUT /api/matches/:id/callup`. */
export function selectionOf(roster: readonly RosterPlayer[], picks: Picks): CallupSelection[] {
  return roster.flatMap((player) => {
    const role = picks[player.userId]
    return role === undefined ? [] : [{ userId: player.userId, role }]
  })
}

export interface PickCounts {
  titulares: number
  banca: number
  convened: number
}

export function pickCounts(roster: readonly RosterPlayer[], picks: Picks): PickCounts {
  const selection = selectionOf(roster, picks)
  const titulares = selection.filter((item) => item.role === 'titular').length
  return { titulares, banca: selection.length - titulares, convened: selection.length }
}

/**
 * Un toque en la ficha: titular → banca → fuera → titular. Quien está fuera no entra si ya hay
 * {@link CALLUP_MAX_PLAYERS} convocados (tope del contrato).
 */
export function cyclePick(roster: readonly RosterPlayer[], picks: Picks, userId: string): Picks {
  if (!roster.some((player) => player.userId === userId)) return picks
  const next: Record<string, CallupRole> = { ...picks }
  const current = picks[userId]
  if (current === 'titular') {
    next[userId] = 'banca'
  } else if (current === 'banca') {
    delete next[userId]
  } else if (pickCounts(roster, picks).convened < CALLUP_MAX_PLAYERS) {
    next[userId] = 'titular'
  } else {
    return picks
  }
  return next
}

const ROLE_TEXT: Record<CallupRole | 'fuera', string> = { titular: 'Titular', banca: 'Banca', fuera: 'Fuera' }

/** Texto visible bajo el nombre: el estado no depende solo del color de la ficha. */
export function roleText(role: CallupRole | undefined): string {
  return ROLE_TEXT[role ?? 'fuera']
}

/** Nombre accesible de la ficha: quién es, cómo está y qué hace el toque. */
export function playerAria(player: RosterPlayer, role: CallupRole | undefined): string {
  const who = player.isCaptain ? `${player.name}, capitán` : player.name
  if (role === 'titular') return `${who}, titular. Toca para pasar a la banca.`
  if (role === 'banca') return `${who}, en la banca. Toca para dejar fuera.`
  return `${who}, fuera de la convocatoria. Toca para convocar de titular.`
}

/** "¿Quiénes van el sábado?" */
export function callupTitle(dayKey: string): string {
  const name = weekdayName(dayKey)
  return name === null ? CALLUP_FALLBACK_TITLE : `¿Quiénes van el ${name}?`
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

/** "7 de 7 titulares · 2 en banca" (sin formato: "7 titulares · 2 en banca"). */
export function countsLine(counts: PickCounts, needed: number | null): string {
  const titulares =
    needed === null
      ? plural(counts.titulares, 'titular', 'titulares')
      : `${counts.titulares} de ${needed} titulares`
  return `${titulares} · ${counts.banca} en banca`
}

/** "7 titulares y 2 en banca" para el plan del partido. */
export function planCallupText(counts: PickCounts): string {
  const titulares = plural(counts.titulares, 'titular', 'titulares')
  return counts.banca === 0 ? titulares : `${titulares} y ${counts.banca} en banca`
}

/**
 * Del plantel, quiénes no marcaron que pueden a esa hora: "No marcaron que pueden el sábado: Ana y
 * Beto." Es lo que cada uno guardó en su semana, no una respuesta a este partido, y la frase lo dice.
 * `null` sin el dato o si todos pueden.
 */
export function missingLine(
  roster: readonly RosterPlayer[],
  available: ReadonlySet<string> | null,
  dayKey: string,
): string | null {
  if (available === null) return null
  const names = roster.filter((player) => !available.has(player.userId)).map((player) => player.name)
  if (names.length === 0) return null
  const day = weekdayName(dayKey)
  const verb = names.length === 1 ? 'No marcó que puede' : 'No marcaron que pueden'
  return `${verb}${day === null ? '' : ` el ${day}`}: ${listNames(names)}.`
}

/** "Les avisamos a los 9 cuando el rival acepte." · `null` sin convocados. */
export function noticeLine(convened: number): string | null {
  if (convened <= 0) return null
  return convened === 1 ? 'Le avisamos cuando el rival acepte.' : `Les avisamos a los ${convened} cuando el rival acepte.`
}

/** Fila "Aviso al equipo" del plan: la misma frase, sin el punto final (va en una tabla). */
export function planNoticeText(convened: number): string | null {
  return noticeLine(convened)?.replace(/\.$/, '') ?? null
}

/**
 * Cuota del plan: "$3.400 c/u entre los 9 convocados · $30.000 en total". Sin entre quiénes
 * repartir, solo el total. `null` si la cancha no tiene precio.
 */
export function planCostText(cost: VenueCost | null, basis: string | null): string | null {
  if (cost === null) return null
  const total = `${formatCLP(cost.total)} en total`
  if (cost.perPlayer === null || cost.players === null || basis === null) return total
  return `${formatCLP(cost.perPlayer)} c/u ${basis} · ${total}`
}

/** Largo del mensaje como lo cuenta el backend: en caracteres (code points), no en unidades UTF-16. */
export function messageLength(text: string): number {
  return Array.from(text).length
}

/** El mensaje que viaja: recortado; en blanco no se manda. */
export function messageToSend(text: string): string | undefined {
  const trimmed = text.trim()
  return trimmed === '' ? undefined : trimmed
}

/** "Convocatoria guardada. Les avisamos a los 9 cuando Leones acepte." */
export function callupSavedText(convened: number, rivalName: string): string {
  const who = convened === 1 ? 'Le avisamos' : `Les avisamos a los ${convened}`
  return `Convocatoria guardada. ${who} cuando ${rivalName} acepte.`
}
