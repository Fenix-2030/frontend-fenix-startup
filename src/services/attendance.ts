import { apiGet, apiPut } from './api'

/**
 * SCRUM-229 · Asistencia al partido (CONTRATO gestión deportiva §5). Cliente de
 * `GET|PUT /api/matches/:matchId/attendance`.
 * - Solo miembros de uno de los dos equipos; quien no lo es recibe 404 (igual que inexistente).
 * - 409 `ATTENDANCE_NOT_AVAILABLE` si el partido no está confirmado, no terminó o no se jugó.
 * - 400 `TEAM_REQUIRED` si el usuario es miembro de los dos equipos y no envía `teamId`
 *   (query en GET, cuerpo en PUT).
 * - `PUT` (capitán actual) reemplaza la asistencia del equipo; 422 `NOT_IN_LIST` si viene alguien
 *   que no está en la lista.
 * La respuesta se valida con `parseAttendance()` (features/asistencia) antes de pintarla.
 */

export type AttendanceRole = 'titular' | 'banca'

export interface AttendancePlayer {
  userId: string
  name: string
  /** `null` si el equipo no armó convocatoria (la lista son los miembros actuales). */
  role: AttendanceRole | null
  /** `null` = todavía sin marcar. */
  attended: boolean | null
}

export interface Attendance {
  teamId: string
  canEdit: boolean
  saved: boolean
  players: AttendancePlayer[]
  counts: { attended: number; missed: number }
}

export interface AttendanceMark {
  userId: string
  attended: boolean
}

export const ATTENDANCE_NOT_AVAILABLE = 'ATTENDANCE_NOT_AVAILABLE'
export const TEAM_REQUIRED = 'TEAM_REQUIRED'
export const NOT_IN_LIST = 'NOT_IN_LIST'

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

function attendancePath(matchId: string): string {
  return `/api/matches/${encodeURIComponent(matchId)}/attendance`
}

/** Acepta el envelope de la API actual o el cuerpo desnudo; el resultado se valida aparte. */
function unwrap(body: unknown): unknown {
  if (typeof body === 'object' && body !== null && (body as { status?: unknown }).status === 'success' && 'data' in body) {
    return (body as ApiEnvelope<unknown>).data
  }
  return body
}

/** GET /api/matches/:matchId/attendance[?teamId=] — asistencia del equipo propio. */
export async function getAttendance(
  accessToken: string,
  matchId: string,
  teamId?: string | null,
  signal?: AbortSignal,
): Promise<unknown> {
  const qs = teamId ? `?${new URLSearchParams({ teamId }).toString()}` : ''
  const body = await apiGet<unknown>(`${attendancePath(matchId)}${qs}`, { authToken: accessToken, signal })
  return unwrap(body)
}

/**
 * PUT /api/matches/:matchId/attendance — el capitán guarda la lista completa. `teamId` solo viaja
 * si quien guarda lo eligió (miembro de los dos equipos): el cuerpo es estricto.
 */
export async function putAttendance(
  accessToken: string,
  matchId: string,
  players: readonly AttendanceMark[],
  teamId?: string | null,
): Promise<unknown> {
  const payload = teamId ? { teamId, players } : { players }
  const body = await apiPut<unknown>(attendancePath(matchId), payload, { authToken: accessToken })
  return unwrap(body)
}
