/**
 * SCRUM-199 · Resultado en el muro (SPEC SCRUM-192 fila 4, CONTRATO §4): lógica pura de la
 * publicación con resultado, la tarjeta "Falta el resultado" y los errores al publicar.
 * `home` es siempre el equipo que propuso (mismo orden que el cierre, SCRUM-198).
 */
import { ApiError } from '../../services/api'
import type { ClosureStatus, MatchSummary } from '../../services/matches'
import type { PostAttachedMatch, PostMatch, PostPlayedMatch, PostResultMatch } from '../../services/posts'
import { errorMessage } from '../../utils/errors'
import { formatShortDay, formatTime } from '../../utils/matchSchedule'
import { matchClosure } from '../cierre/cierre'
import { versusDay } from '../desafios/versusText'

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 99
}

function parseSide(value: unknown): { teamId: string; name: string } | null {
  if (typeof value !== 'object' || value === null) return null
  const { teamId, name } = value as { teamId?: unknown; name?: unknown }
  return typeof teamId === 'string' && typeof name === 'string' && name.trim() !== '' ? { teamId, name } : null
}

/**
 * Resultado adjunto a una publicación, o `null` si `match` no trae la forma de SCRUM-199 completa
 * (partido por jugar: `result: null`; backend previo o datos incompletos): nunca se pinta a medias.
 * El backend manda los campos del versus (SCRUM-169) más `home`, `away`, `result`, `playedAt` y
 * `venueName`; con `result: null` se mantiene la tarjeta versus.
 */
export function postResult(match: PostAttachedMatch | null | undefined): PostPlayedMatch | null {
  if (typeof match !== 'object' || match === null) return null
  const raw = match as Partial<Record<keyof PostResultMatch, unknown>>
  const home = parseSide(raw.home)
  const away = parseSide(raw.away)
  const result = raw.result as { home?: unknown; away?: unknown } | null | undefined
  if (typeof raw.id !== 'string' || home === null || away === null || typeof result !== 'object' || result === null) {
    return null
  }
  if (!isScore(result.home) || !isScore(result.away)) return null
  return {
    id: raw.id,
    home,
    away,
    result: { home: result.home, away: result.away },
    playedAt: typeof raw.playedAt === 'string' ? raw.playedAt : '',
    venueName: typeof raw.venueName === 'string' ? raw.venueName : '',
  }
}

/** true si `match` trae la forma del versus de SCRUM-169 (estado, fecha, cancha y equipos). */
export function isVersusMatch(match: PostAttachedMatch | null | undefined): match is PostMatch {
  if (typeof match !== 'object' || match === null) return false
  const raw = match as Partial<PostMatch>
  return (
    typeof raw.status === 'string' &&
    typeof raw.startAt === 'string' &&
    typeof raw.venue === 'object' &&
    raw.venue !== null &&
    typeof raw.teams === 'object' &&
    raw.teams !== null
  )
}

/** "Resultado · sáb 14 nov" (el CSS lo pasa a mayúsculas); sin fecha válida, solo "Resultado". */
export function resultEyebrow(playedAt: string): string {
  const date = new Date(playedAt)
  return Number.isNaN(date.getTime()) ? 'Resultado' : `Resultado · ${formatShortDay(date)}`
}

/** "Halcones 3, Leones 2" para lectores de pantalla. */
export function resultSentence(match: Pick<PostPlayedMatch, 'home' | 'away' | 'result'>): string {
  return `${match.home.name} ${match.result.home}, ${match.away.name} ${match.result.away}`
}

/** "cara a cara 3 a 1" (victorias de local a visita, + empates); `null` sin partidos jugados. */
export function headToHeadShort(h2h: { teamAWins: number; teamBWins: number; draws: number; played: number }): string | null {
  if (h2h.played <= 0) return null
  const base = `cara a cara ${h2h.teamAWins} a ${h2h.teamBWins}`
  if (h2h.draws <= 0) return base
  return `${base} y ${h2h.draws} ${h2h.draws === 1 ? 'empate' : 'empates'}`
}

/* ---------- Tarjeta "Falta el resultado" ---------- */

/** Estados en que el capitán tiene que hacer algo (WAITING_RIVAL no: ya reportó). */
export type PendingResultStatus = Extract<ClosureStatus, 'PENDING' | 'WAITING_ME' | 'DISPUTED'>

const PENDING_STATUSES: readonly ClosureStatus[] = ['PENDING', 'WAITING_ME', 'DISPUTED']

export const PENDING_RESULT_TITLES: Record<PendingResultStatus, string> = {
  PENDING: 'Falta el resultado',
  WAITING_ME: 'El rival ya cargó: confirma',
  DISPUTED: 'Los marcadores no coinciden',
}

export const PENDING_RESULT_CTA: Record<PendingResultStatus, string> = {
  PENDING: 'Cargar resultado',
  WAITING_ME: 'Revisar',
  DISPUTED: 'Revisar',
}

export interface PendingResult {
  match: MatchSummary
  status: PendingResultStatus
}

export interface PendingResults {
  /** El más antiguo (por inicio). */
  first: PendingResult
  /** Cuántos más hay además del primero. */
  more: number
}

/**
 * Partidos de `GET /api/matches?pendingResult=true` que piden acción. Sin `closure` (backend
 * previo a SCRUM-199) o con otro estado, el ítem no cuenta: sin ítems, no hay tarjeta.
 * `skip` deja fuera los que el usuario ocultó en esta sesión ("Ahora no", SCRUM-205).
 */
export function pendingResults(
  matches: readonly MatchSummary[],
  skip: (matchId: string) => boolean = () => false,
): PendingResults | null {
  const pending: PendingResult[] = []
  for (const match of matches) {
    const closure = matchClosure(match)
    if (closure !== null && PENDING_STATUSES.includes(closure.status) && !skip(match.id)) {
      pending.push({ match, status: closure.status as PendingResultStatus })
    }
  }
  if (pending.length === 0) return null
  const time = (item: PendingResult) => {
    const value = new Date(item.match.startAt).getTime()
    return Number.isNaN(value) ? Number.POSITIVE_INFINITY : value
  }
  const sorted = [...pending].sort((a, b) => time(a) - time(b))
  return { first: sorted[0], more: sorted.length - 1 }
}

/** "Se jugó el sábado 14 de noviembre, 20:00". */
export function playedLine(startAt: string): string {
  const date = new Date(startAt)
  if (Number.isNaN(date.getTime())) return 'Ya se jugó'
  return `Se jugó el ${versusDay(startAt)}, ${formatTime(date)}`
}

/** "y 1 más" · "y 3 más". */
export function moreText(count: number): string {
  return `y ${count} más`
}

/* ---------- Publicar el resultado ---------- */

export const PUBLISH_RESULT_ERRORS = {
  notPlayed: 'Este partido todavía no tiene un resultado confirmado por los dos capitanes, así que aún no se puede publicar.',
  forbidden: 'Solo los capitanes de los equipos que jugaron pueden publicar este resultado.',
  notFound: 'No encontramos ese partido. Puede que ya no esté disponible.',
} as const

/**
 * Mensaje para un `POST /api/posts` con `matchId` fallido (CONTRATO §4 y backend SCRUM-199):
 * 422 MATCH_NOT_PLAYED, 403 NOT_MATCH_CAPTAIN y 404 con texto propio; el resto (moderación, validación, red) sigue el camino general.
 * Devuelve `null` si el error no es del partido adjunto.
 */
export function publishResultFailure(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.kind !== 'http') return null
  const code = error.code ?? error.errors.find((item) => item.code)?.code
  if (code === 'MATCH_NOT_PLAYED') return PUBLISH_RESULT_ERRORS.notPlayed
  // 403 NOT_IN_AUDIENCE (destino) sigue el camino general; NOT_MATCH_CAPTAIN o sin código, el propio.
  if (error.status === 403 && code !== 'NOT_IN_AUDIENCE') return PUBLISH_RESULT_ERRORS.forbidden
  if (error.status === 404) return PUBLISH_RESULT_ERRORS.notFound
  return null
}

/** Mensaje de fallo al cargar el partido que se quiere publicar. */
export function resultLoadMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return PUBLISH_RESULT_ERRORS.notFound
  return errorMessage(error, 'No pudimos cargar el resultado para adjuntarlo. Puedes publicar sin él.')
}
