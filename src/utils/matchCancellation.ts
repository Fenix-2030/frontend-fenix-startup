import { ApiError } from '../services/api'
import type { MatchCancellation, MatchStatus } from '../services/matches'
import { formatLongDay, formatTime } from './matchSchedule'

/**
 * Cancelación y conflictos de horario en el detalle del partido (SCRUM-63, contrato
 * de SCRUM-18/19). Sin React: SCRUM-126 los reutiliza al rediseñar MatchDetail.
 */

/** Ventana de "cancelación tardía" (el BE decide `late`; el FE solo avisa). */
export const LATE_CANCELLATION_WINDOW_MS = 24 * 60 * 60 * 1000

export const LATE_CANCELLATION_WARNING =
  'Faltan menos de 24 horas para el partido: la cancelación quedará registrada como tardía.'

const CANCELLED_BY: Record<MatchCancellation['byTeamSide'], string> = {
  rival: 'Cancelado por el equipo rival',
  proponente: 'Cancelado por el equipo que propuso',
}

/**
 * true si cancelar ahora quedaría como tardía: confirmado y faltan menos de 24 h
 * para el inicio. Informativo; si ya empezó el BE responde 409 y `canCancel` es false.
 */
export function isLateCancellation(
  match: { status: MatchStatus; startAt: string },
  now: Date = new Date(),
): boolean {
  if (match.status !== 'confirmado') {
    return false
  }
  const start = Date.parse(match.startAt)
  return !Number.isNaN(start) && start - now.getTime() < LATE_CANCELLATION_WINDOW_MS
}

/** "Cancelado por el equipo rival · cancelación tardía". */
export function cancellationLabel(cancellation: MatchCancellation): string {
  return `${CANCELLED_BY[cancellation.byTeamSide]}${cancellation.late ? ' · cancelación tardía' : ''}`
}

/** "sábado, 26 de octubre de 2030 · 12:40 h" (cuándo se canceló). */
export function cancellationWhen(cancellation: MatchCancellation): string {
  const at = new Date(cancellation.at)
  if (Number.isNaN(at.getTime())) {
    return '—'
  }
  return `${formatLongDay(cancellation.at)} · ${formatTime(at)} h`
}

/** 409 del BE (horario ya tomado, ya no está pendiente, ya empezó…). No se distingue por texto. */
export function isConflictError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 409
}

/**
 * Tras un error en aceptar/rechazar/cancelar: 409 (el estado cambió) o 403 (cambió la
 * capitanía) obligan a releer el detalle para mostrar el estado real.
 */
export function actionErrorNeedsRefetch(error: unknown): boolean {
  return isConflictError(error) || (error instanceof ApiError && error.status === 403)
}
