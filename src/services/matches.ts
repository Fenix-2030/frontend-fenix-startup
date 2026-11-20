import { apiDelete, apiGet, apiPost, apiPut } from './api'
import type { Sport } from './teams'

/**
 * Cliente de partidos (SCRUM-32 FE) — consume el contrato de SCRUM-39/42/43
 * (match-path): proponer a un rival, bandeja paginada, detalle y transiciones.
 * - Todos los endpoints requieren access token (Authorization: Bearer).
 * - Éxitos con envelope `{ status: 'success', data }`; se consume SIEMPRE `data`.
 * - Errores `{ status: 'error', message, errors? }` → ApiError.
 * - `viewer` es una pista para la UI (qué acciones mostrar); el BE es la autoridad.
 */

export type MatchStatus = 'propuesto' | 'confirmado' | 'rechazado' | 'cancelado'
export type MatchSide = 'proponente' | 'rival'
export type MatchScope = 'all' | 'received' | 'sent'

export const MATCH_STATUSES: readonly MatchStatus[] = ['propuesto', 'confirmado', 'rechazado', 'cancelado']

export interface MatchTeam {
  id: string
  name: string
  sport: Sport
  logoUrl: string | null
  /** null solo en partidos legados (anteriores a SCRUM-39). */
  side: MatchSide | null
}

export interface MatchVenue {
  id: string
  name: string
  address: string
  city: string
  /** SCRUM-123 (aditivo, aún no en todos los entornos): comuna de la cancha. */
  comuna?: { id: string; nombre: string } | null
}

export interface MatchViewer {
  isOwner: boolean
  myTeamSide: MatchSide | null
  canAccept: boolean
  canReject: boolean
  canCancel: boolean
}

/**
 * SCRUM-198 · Cierre del partido (CONTRATO SCRUM-192 §3). `home`/`away` siguen el orden
 * local/visita: el equipo que propuso es `home`. Enteros 0–99.
 */
export type MatchReport = { home: number; away: number; notPlayed: false } | { notPlayed: true }

/** Relativo a quien consulta: `WAITING_RIVAL` = reporté yo; `WAITING_ME` = reportó el rival. */
export type ClosureStatus = 'PENDING' | 'WAITING_RIVAL' | 'WAITING_ME' | 'DISPUTED' | 'PLAYED' | 'NOT_PLAYED'

export interface MatchClosure {
  status: ClosureStatus
  myReport: MatchReport | null
  rivalReport: MatchReport | null
  /** Solo en `PLAYED`. */
  result: { home: number; away: number } | null
}

/** Historial cara a cara: solo partidos `PLAYED`. */
export interface HeadToHead {
  teamAWins: number
  teamBWins: number
  draws: number
  played: number
}

export interface MatchSummary {
  id: string
  sport: Sport
  status: MatchStatus
  startAt: string
  endAt: string
  createdAt: string
  venue: MatchVenue
  /** Ordenados: proponente, rival, legados. */
  teams: MatchTeam[]
  ownerId: string
  viewer: MatchViewer
  /**
   * SCRUM-198 (aditivo, SCRUM-197 BE): ausente en la API previa al cierre; `null` si el partido
   * no está confirmado o aún no termina. Léelo con `matchClosure()` (features/cierre), no directo.
   */
  closure?: MatchClosure | null
}

/**
 * SCRUM-19: registro de la cancelación de un confirmado. `late` lo decide el BE
 * (menos de 24 h antes del inicio); el FE solo lo muestra.
 */
export interface MatchCancellation {
  byTeamSide: MatchSide
  /** ISO 8601 UTC. */
  at: string
  late: boolean
}

export interface MatchDetail extends MatchSummary {
  updatedAt: string
  owner: { id: string; name: string }
  /** SCRUM-19 (aditivo, solo en el detalle): null si no se canceló un confirmado. */
  cancellation: MatchCancellation | null
}

export interface MatchListData {
  matches: MatchSummary[]
  total: number
  limit: number
  offset: number
}

export interface MatchListParams {
  scope?: MatchScope
  status?: MatchStatus
  /** SCRUM-175: solo partidos con `startAt >= from` (ISO 8601 con segundos y `Z` u offset). */
  from?: string
  /** SCRUM-198: solo partidos terminados sin cerrar donde el usuario es capitán. */
  pendingResult?: boolean
  limit?: number
  offset?: number
}

export interface CreateMatchPayload {
  sport: Sport
  venueId: string
  /** ISO 8601 UTC. */
  startAt: string
  endAt: string
  proposerTeamId: string
  rivalTeamId: string
  /** SCRUM-233: mensaje opcional al capitán rival (hasta 280 caracteres). */
  message?: string
}

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

function matchPath(matchId: string): string {
  return `/api/matches/${encodeURIComponent(matchId)}`
}

/** POST /api/matches — proponer (solo capitán del proponente) → 201 MatchDetail. */
export async function createMatch(accessToken: string, payload: CreateMatchPayload): Promise<MatchDetail> {
  const envelope = await apiPost<ApiEnvelope<MatchDetail>>('/api/matches', payload, { authToken: accessToken })
  return envelope.data
}

/** GET /api/matches?scope=&status=&from=&limit=&offset= — orden por startAt ascendente. */
export async function listMatches(
  accessToken: string,
  params: MatchListParams,
  signal?: AbortSignal,
): Promise<MatchListData> {
  const query = new URLSearchParams()
  if (params.scope) {
    query.set('scope', params.scope)
  }
  if (params.status) {
    query.set('status', params.status)
  }
  if (params.from) {
    query.set('from', params.from)
  }
  if (params.pendingResult) {
    query.set('pendingResult', 'true')
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.offset !== undefined) {
    query.set('offset', String(params.offset))
  }
  const qs = query.toString()
  const envelope = await apiGet<ApiEnvelope<MatchListData>>(`/api/matches${qs ? `?${qs}` : ''}`, {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** GET /api/matches/:id — detalle (404 si no existe o no participo). */
export async function getMatch(accessToken: string, matchId: string, signal?: AbortSignal): Promise<MatchDetail> {
  const envelope = await apiGet<ApiEnvelope<MatchDetail>>(matchPath(matchId), { authToken: accessToken, signal })
  return envelope.data
}

/** POST /api/matches/:id/accept — capitán rival: propuesto → confirmado. */
export async function acceptMatch(accessToken: string, matchId: string): Promise<MatchDetail> {
  const envelope = await apiPost<ApiEnvelope<MatchDetail>>(`${matchPath(matchId)}/accept`, undefined, {
    authToken: accessToken,
  })
  return envelope.data
}

/** POST /api/matches/:id/reject — capitán rival: propuesto → rechazado (terminal). */
export async function rejectMatch(accessToken: string, matchId: string): Promise<MatchDetail> {
  const envelope = await apiPost<ApiEnvelope<MatchDetail>>(`${matchPath(matchId)}/reject`, undefined, {
    authToken: accessToken,
  })
  return envelope.data
}

/**
 * DELETE /api/matches/:id → 204. Propuesto: lo cancela quien propuso. Confirmado
 * (SCRUM-19): cualquiera de los dos capitanes hasta la hora de inicio (`viewer.canCancel`).
 */
export async function cancelMatch(accessToken: string, matchId: string): Promise<void> {
  await apiDelete(matchPath(matchId), { authToken: accessToken })
}

/** El contrato del cierre describe el body sin envelope; la API actual envuelve en `data`. Se aceptan ambos. */
function unwrap<T>(body: ApiEnvelope<T> | T): T {
  const envelope = body as Partial<ApiEnvelope<T>> | null
  return envelope !== null && typeof envelope === 'object' && envelope.status === 'success' && 'data' in envelope
    ? (envelope.data as T)
    : (body as T)
}

/**
 * PUT /api/matches/:id/result (SCRUM-198) — el capitán carga o corrige su reporte. Al coincidir
 * los dos reportes el partido se cierra. 403 si no es capitán; 409 `MATCH_NOT_CONFIRMED`,
 * `MATCH_NOT_FINISHED` o `MATCH_ALREADY_CLOSED`; 400 de validación.
 */
export async function putMatchResult(
  accessToken: string,
  matchId: string,
  report: MatchReport,
): Promise<MatchClosure> {
  const body = await apiPut<ApiEnvelope<{ closure: MatchClosure }> | { closure: MatchClosure }>(
    `${matchPath(matchId)}/result`,
    report,
    { authToken: accessToken },
  )
  return unwrap(body).closure
}

/** GET /api/matches/head-to-head?teamA=&teamB= (SCRUM-198) — historial entre dos equipos. */
export async function getHeadToHead(
  accessToken: string,
  teamA: string,
  teamB: string,
  signal?: AbortSignal,
): Promise<HeadToHead> {
  const query = new URLSearchParams({ teamA, teamB })
  const body = await apiGet<ApiEnvelope<HeadToHead> | HeadToHead>(`/api/matches/head-to-head?${query.toString()}`, {
    authToken: accessToken,
    signal,
  })
  return unwrap(body)
}
