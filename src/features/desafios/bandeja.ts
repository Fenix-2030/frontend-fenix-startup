import { MATCH_STATUS_LABELS } from '../../constants/matches'
import type { MatchListParams, MatchSummary } from '../../services/matches'
import { matchDetailPath, matchResultPath } from '../../constants/routes'
import type { MatchClosure } from '../../services/matches'
import { CLOSURE_LABELS, closureNeedsAction, matchClosure, reportText, scoreSentence, closureTeams } from '../cierre/cierre'

/**
 * SCRUM-125 · Bandeja de El Desafío (SPEC SCRUM-78 §1 "Bandeja", §2, §4): lógica pura de
 * pestañas, orden de Recibidos, etiqueta de cada fila y contador de pendientes futuros.
 */

/** Pestañas de /partidos (`?tab=`). `recibidos` es el deep link que usa Home. */
export const BANDEJA_TABS = ['recibidos', 'enviados', 'confirmados'] as const
export type BandejaTab = (typeof BANDEJA_TABS)[number]

export const BANDEJA_TAB_LABELS: Record<BandejaTab, string> = {
  recibidos: 'Recibidos',
  enviados: 'Enviados',
  confirmados: 'Confirmados',
}

/** Página de la bandeja (AC-6); el contrato admite hasta 50 por request. */
export const BANDEJA_PAGE_SIZE = 20

/**
 * `?tab=` → pestaña. `proximos` era la pestaña "todos" antes de SCRUM-125: los enlaces
 * viejos caen en Confirmados; cualquier otro valor, en Recibidos.
 */
export function parseBandejaTab(value: string | null): BandejaTab {
  if (value === 'proximos') return 'confirmados'
  return value !== null && (BANDEJA_TABS as readonly string[]).includes(value) ? (value as BandejaTab) : 'recibidos'
}

/** Recibidos = `scope=received` · Enviados = `scope=sent` · Confirmados = `scope=all&status=confirmado`. */
export function bandejaParams(tab: BandejaTab): MatchListParams {
  if (tab === 'recibidos') return { scope: 'received' }
  if (tab === 'enviados') return { scope: 'sent' }
  return { scope: 'all', status: 'confirmado' }
}

function startMs(match: MatchSummary): number {
  return new Date(match.startAt).getTime()
}

/** `propuesto` con inicio aún por venir (un desafío que se puede responder). */
export function isPendingFuture(match: MatchSummary, now: number): boolean {
  return match.status === 'propuesto' && startMs(match) > now
}

/** `propuesto` cuya fecha ya pasó (SCRUM-95: el BE ya no deja responderlo). */
export function isExpired(match: MatchSummary, now: number): boolean {
  return match.status === 'propuesto' && !(startMs(match) > now)
}

/**
 * Recibidos: pendientes futuros primero y luego el resto, cada grupo en el orden del
 * backend (`startAt asc, id asc`). Partición estable: no reordena dentro de cada grupo.
 */
export function orderReceived(matches: readonly MatchSummary[], now: number): MatchSummary[] {
  const pending = matches.filter((match) => isPendingFuture(match, now))
  const rest = matches.filter((match) => !isPendingFuture(match, now))
  return [...pending, ...rest]
}

export type RowTone = 'desafio' | 'normal'

export interface RowLabel {
  /** `desafio`: destacada con borde amarillo y la etiqueta "Te desafiaron". */
  tone: RowTone
  /** Etiqueta corta de la fila (chip). */
  tag: string
  /** Nota bajo los datos (qué pasa ahora con el desafío), o null. */
  note: string | null
}

export const COPY = {
  received: 'Te desafiaron',
  waiting: 'Esperando respuesta',
  captainDecides: 'Tu capitán decide',
  respond: 'Responder',
  expired: 'La fecha ya pasó',
} as const

/** Etiqueta de una fila según la pestaña, el estado, la fecha y `viewer` (SPEC §2). */
export function rowLabel(match: MatchSummary, tab: BandejaTab, now: number): RowLabel {
  // SCRUM-198/199: si la API envía el cierre (también en la lista), la fila muestra su estado.
  const closure = matchClosure(match)
  if (closure !== null) {
    return { tone: closureNeedsAction(closure.status) ? 'desafio' : 'normal', tag: CLOSURE_LABELS[closure.status], note: closureNote(match, closure) }
  }
  if (isExpired(match, now)) {
    return { tone: 'normal', tag: MATCH_STATUS_LABELS.propuesto, note: COPY.expired }
  }
  if (match.status === 'propuesto') {
    if (tab === 'recibidos') {
      const canRespond = match.viewer.canAccept || match.viewer.canReject
      return { tone: 'desafio', tag: COPY.received, note: canRespond ? COPY.respond : COPY.captainDecides }
    }
    return { tone: 'normal', tag: COPY.waiting, note: null }
  }
  return { tone: 'normal', tag: MATCH_STATUS_LABELS[match.status], note: null }
}

/** Nota de la fila según el cierre: qué falta hacer, lo que cargué o el resultado. */
function closureNote(match: MatchSummary, closure: MatchClosure): string | null {
  switch (closure.status) {
    case 'WAITING_ME':
      return 'El rival ya cargó: confirma'
    case 'DISPUTED':
      return 'Los marcadores no coinciden'
    case 'WAITING_RIVAL':
      return closure.myReport ? `Tú cargaste ${reportText(closure.myReport)}` : null
    case 'PLAYED': {
      const teams = closureTeams(match)
      return closure.result !== null && teams !== null ? scoreSentence(teams, closure.result) : null
    }
    default:
      return null
  }
}

/** SCRUM-199 · Destino de la fila: si el cierre pide acción, directo a cargar o revisar el resultado. */
export function rowPath(match: MatchSummary): string {
  const closure = matchClosure(match)
  return closure !== null && closureNeedsAction(closure.status) ? matchResultPath(match.id) : matchDetailPath(match.id)
}

/**
 * Contador de Recibidos (AC-1/AC-2): pendientes futuros de lo ya cargado. Las fechas
 * pasadas no suman. Si quedan páginas sin cargar el número es un piso y se muestra "N+"
 * (no se inventa un total exacto: el `total` del BE incluye fechas pasadas y otros estados).
 */
export function pendingCounter(
  matches: readonly MatchSummary[],
  total: number,
  now: number,
): { count: number; label: string; partial: boolean } | null {
  const count = matches.filter((match) => isPendingFuture(match, now)).length
  if (count === 0) return null
  const partial = matches.length < total
  return { count, label: partial ? `${count}+` : String(count), partial }
}

/** Iniciales para el escudo sin logo (o con logo que falla): hasta 2 letras. */
export function teamInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  // Array.from itera por code points: no parte surrogate pairs.
  const letters = words.length > 1 ? [Array.from(words[0])[0], Array.from(words[1])[0]] : Array.from(words[0] ?? '').slice(0, 2)
  const initials = letters.join('').toUpperCase()
  return initials === '' ? '?' : initials
}

/** Minutos de juego (para el resumen accesible), o null si las fechas no son válidas. */
export function durationMinutes(match: MatchSummary): number | null {
  const minutes = Math.round((new Date(match.endAt).getTime() - startMs(match)) / 60000)
  return Number.isFinite(minutes) && minutes > 0 ? minutes : null
}
