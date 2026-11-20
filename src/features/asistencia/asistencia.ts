import { ApiError } from '../../services/api'
import { ATTENDANCE_NOT_AVAILABLE, NOT_IN_LIST, TEAM_REQUIRED } from '../../services/attendance'
import type { Attendance, AttendanceMark, AttendancePlayer, AttendanceRole } from '../../services/attendance'
import type { MatchDetail } from '../../services/matches'
import { errorMessage } from '../../utils/errors'
import { matchSides } from '../../utils/matchTeams'
import { closureTeams, matchClosure } from '../cierre/cierre'
import { versusDay } from '../desafios/versusText'

/**
 * SCRUM-229 · "¿Quiénes llegaron?" (SPEC gestión deportiva "Asistencia", CONTRATO §5): lógica pura
 * de la pantalla. Solo la ve el propio equipo; no hay puntajes, rankings ni notificaciones.
 */

/** Texto obligatorio del SPEC (AC4). */
export const PRIVACY_TEXT =
  'Solo lo ve tu equipo. Sirve para armar la próxima convocatoria; no se publica ni se califica a nadie.'

export const LOAD_ERROR = 'No pudimos cargar la asistencia. Intenta de nuevo en unos minutos.'
export const SAVE_ERROR = 'No pudimos guardar la asistencia. Tus marcas siguen aquí: intenta de nuevo.'
export const NOT_AVAILABLE_TEXT =
  'La asistencia se marca cuando el partido está confirmado y ya terminó. Si el partido no se jugó, no hay asistencia que marcar.'

const ROLE_LABELS: Record<AttendanceRole, string> = { titular: 'Titular', banca: 'Banca' }

/** "Titular" / "Banca", o `null` si el equipo no armó convocatoria. */
export function roleLabel(role: AttendanceRole | null): string | null {
  return role === null ? null : ROLE_LABELS[role]
}

/** Iniciales de la ficha (decorativa): "Ana Pérez" → "AP", "Seba" → "SE". */
export function playerInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [Array.from(words[0])[0], Array.from(words[1])[0]] : Array.from(words[0] ?? '').slice(0, 2)
  const initials = letters.join('').toUpperCase()
  return initials === '' ? '?' : initials
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function parsePlayer(value: unknown): AttendancePlayer | null {
  if (typeof value !== 'object' || value === null) return null
  const { userId, name, role, attended } = value as Record<string, unknown>
  if (typeof userId !== 'string' || userId === '' || typeof name !== 'string') return null
  if (role !== null && role !== 'titular' && role !== 'banca') return null
  if (attended !== null && typeof attended !== 'boolean') return null
  return { userId, name: name.trim() === '' ? 'Jugador' : name, role, attended }
}

/**
 * Asistencia tal como se puede pintar, o `null` si la respuesta no calza con el contrato (se trata
 * como un error de carga con reintento, nunca se rompe la pantalla). Sin `counts` legibles se
 * calculan desde la lista.
 */
export function parseAttendance(raw: unknown): Attendance | null {
  if (typeof raw !== 'object' || raw === null) return null
  const { teamId, canEdit, saved, players, counts } = raw as Record<string, unknown>
  if (typeof teamId !== 'string' || !Array.isArray(players)) return null
  const parsed: AttendancePlayer[] = []
  for (const item of players) {
    const player = parsePlayer(item)
    if (player === null) return null
    parsed.push(player)
  }
  const fallback = savedCounts(parsed)
  const { attended, missed } = (typeof counts === 'object' && counts !== null ? counts : {}) as Record<string, unknown>
  return {
    teamId,
    canEdit: canEdit === true,
    saved: saved === true,
    players: parsed,
    counts: isCount(attended) && isCount(missed) ? { attended, missed } : fallback,
  }
}

/** Conteo de lo guardado: los `null` (sin marcar) no cuentan en ninguno de los dos. */
export function savedCounts(players: readonly AttendancePlayer[]): { attended: number; missed: number } {
  let attended = 0
  let missed = 0
  for (const player of players) {
    if (player.attended === true) attended += 1
    if (player.attended === false) missed += 1
  }
  return { attended, missed }
}

/** Marcas iniciales del capitán: lo guardado; sin marcar = casilla vacía. */
export function initialMarks(players: readonly AttendancePlayer[]): Record<string, boolean> {
  return Object.fromEntries(players.map((player) => [player.userId, player.attended === true]))
}

/**
 * Conteo en vivo mientras el capitán marca: al guardar, toda casilla vacía queda como "faltó", así
 * que el número que ve es el que se va a guardar.
 */
export function liveCounts(players: readonly AttendancePlayer[], marks: Readonly<Record<string, boolean>>): { attended: number; missed: number } {
  const attended = players.filter((player) => marks[player.userId] === true).length
  return { attended, missed: players.length - attended }
}

/** Cuerpo del PUT: la lista completa, en el orden de la pantalla. */
export function marksPayload(players: readonly AttendancePlayer[], marks: Readonly<Record<string, boolean>>): AttendanceMark[] {
  return players.map((player) => ({ userId: player.userId, attended: marks[player.userId] === true }))
}

/** true si alguna casilla difiere de lo guardado (o nunca se guardó). */
export function hasChanges(attendance: Attendance, marks: Readonly<Record<string, boolean>>): boolean {
  if (!attendance.saved) return true
  return attendance.players.some((player) => (player.attended === true) !== (marks[player.userId] === true))
}

/** Estado de una fila en solo lectura. */
export function readOnlyMark(attended: boolean | null): string {
  if (attended === true) return 'Llegó'
  if (attended === false) return 'Faltó'
  return 'Sin marcar'
}

function codeOf(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined
}

/** Qué pinta la pantalla cuando el GET falla. */
export type LoadFailure =
  | { kind: 'not-available' }
  | { kind: 'team-required' }
  | { kind: 'error'; message: string; notFound: boolean }

export function loadFailure(error: unknown): LoadFailure {
  const code = codeOf(error)
  if (error instanceof ApiError && error.status === 409 && code === ATTENDANCE_NOT_AVAILABLE) return { kind: 'not-available' }
  if (error instanceof ApiError && error.status === 400 && code === TEAM_REQUIRED) return { kind: 'team-required' }
  // 404: el partido no existe, no soy de ninguno de los dos equipos o el backend aún no tiene la
  // ruta (SCRUM-228 en paralelo). En los tres casos se ofrece reintentar y volver al partido.
  if (error instanceof ApiError && error.status === 404) {
    return { kind: 'error', message: 'No encontramos la asistencia de este partido.', notFound: true }
  }
  return { kind: 'error', message: errorMessage(error, LOAD_ERROR), notFound: false }
}

/** Qué hace la pantalla cuando el PUT falla: aviso y si hay que releer la lista. */
export type SaveFailure =
  | { kind: 'not-available' }
  | { kind: 'team-required' }
  | { kind: 'notice'; message: string; refetch: boolean }

export function saveFailure(error: unknown): SaveFailure {
  const code = codeOf(error)
  const status = error instanceof ApiError ? error.status : undefined
  if (status === 409 && code === ATTENDANCE_NOT_AVAILABLE) return { kind: 'not-available' }
  if (status === 400 && code === TEAM_REQUIRED) return { kind: 'team-required' }
  if (status === 422 && code === NOT_IN_LIST) {
    return { kind: 'notice', message: 'La lista del equipo cambió. La actualizamos: revisa las marcas y guarda de nuevo.', refetch: true }
  }
  if (status === 403) {
    return { kind: 'notice', message: 'Solo el capitán del equipo puede guardar la asistencia.', refetch: true }
  }
  if (status === 404) {
    return { kind: 'notice', message: 'No encontramos la asistencia de este partido. Intenta de nuevo en unos minutos.', refetch: false }
  }
  return { kind: 'notice', message: errorMessage(error, SAVE_ERROR), refetch: false }
}

/**
 * Línea bajo "Después del partido": con el resultado confirmado, "Halcones 3 – 2 Leones · sábado 14
 * de noviembre"; si no, "Halcones vs Leones · …". `null` si no hay partido (se omite la línea).
 */
export function matchLine(match: MatchDetail | null): string | null {
  if (match === null) return null
  const day = versusDay(match.startAt)
  const closure = matchClosure(match)
  const teams = closureTeams(match)
  if (closure !== null && closure.status === 'PLAYED' && closure.result !== null && teams !== null) {
    return `${teams.home.name} ${closure.result.home} – ${closure.result.away} ${teams.away.name} · ${day}`
  }
  const { proponente, rival } = matchSides(match.teams)
  if (!proponente || !rival) return day
  return `${proponente.name} vs ${rival.name} · ${day}`
}

/** Equipos del partido para elegir cuál ver cuando el usuario está en los dos (`TEAM_REQUIRED`). */
export function teamChoices(match: MatchDetail | null): { id: string; name: string }[] {
  if (match === null) return []
  const { proponente, rival } = matchSides(match.teams)
  return [proponente, rival].filter((team): team is NonNullable<typeof team> => team !== undefined).map(({ id, name }) => ({ id, name }))
}

/**
 * Acceso a la asistencia desde el cierre y el detalle (AC6): con cierre (partido confirmado y
 * terminado) y salvo que se haya cerrado como "no se jugó".
 */
export function attendanceAvailable(match: Pick<MatchDetail, 'closure'>): boolean {
  const closure = matchClosure(match)
  return closure !== null && closure.status !== 'NOT_PLAYED'
}
