import { ApiError, INVALID_RESPONSE_MESSAGE, apiGet, apiPost, apiPut } from './api'

/**
 * SCRUM-227 · Cliente de la convocatoria del partido (CONTRATO gestión deportiva §4; backend
 * SCRUM-226). Cada equipo del partido tiene la suya y nadie ve la del rival.
 * - Bearer, envelope `{ status: 'success', data }` (se consume SIEMPRE `data`), código de error
 *   en `errors[0].code` (`ApiError.code`).
 * - Si quien consulta es miembro de los dos equipos, las tres rutas exigen `teamId` (query en GET,
 *   cuerpo en PUT y POST); sin él el BE responde 400 `TEAM_REQUIRED`.
 * - Un 200 sin la forma esperada se trata como respuesta inválida (la pantalla degrada con
 *   "Reintentar" en vez de reventar al leer el dato).
 */

export type CallupRole = 'titular' | 'banca'
export type CallupResponse = 'voy' | 'no_puedo'

/** Máximo de convocados por equipo (contrato §4). */
export const CALLUP_MAX_PLAYERS = 30

export interface CallupPlayer {
  userId: string
  name: string
  isCaptain: boolean
  role: CallupRole
  response: CallupResponse | null
  respondedAt: string | null
}

export interface CallupCounts {
  titulares: number
  banca: number
  voy: number
  noPuedo: number
  sinResponder: number
}

export interface Callup {
  teamId: string
  teamName: string
  canEdit: boolean
  closed: boolean
  players: CallupPlayer[]
  counts: CallupCounts
  mine: { role: CallupRole; response: CallupResponse | null } | null
  /** Solo para el capitán; `null` para un jugador. */
  notConvened: { userId: string; name: string }[] | null
}

export interface CallupSelection {
  userId: string
  role: CallupRole
}

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

function callupPath(matchId: string): string {
  return `/api/matches/${encodeURIComponent(matchId)}/callup`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function invalidResponse(): ApiError {
  return new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse')
}

function role(value: unknown): CallupRole {
  return value === 'banca' ? 'banca' : 'titular'
}

function response(value: unknown): CallupResponse | null {
  return value === 'voy' || value === 'no_puedo' ? value : null
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** Normaliza el `data` del BE; lanza respuesta inválida si falta lo indispensable. */
export function parseCallup(data: unknown): Callup {
  if (!isRecord(data) || typeof data.teamId !== 'string' || !Array.isArray(data.players)) {
    throw invalidResponse()
  }
  const players: CallupPlayer[] = (data.players as unknown[])
    .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.userId === 'string')
    .map((item) => ({
      userId: item.userId as string,
      name: typeof item.name === 'string' ? item.name : '',
      isCaptain: item.isCaptain === true,
      role: role(item.role),
      response: response(item.response),
      respondedAt: typeof item.respondedAt === 'string' ? item.respondedAt : null,
    }))
  const counts = isRecord(data.counts) ? data.counts : {}
  const mine = isRecord(data.mine) ? { role: role(data.mine.role), response: response(data.mine.response) } : null
  const notConvened = Array.isArray(data.notConvened)
    ? (data.notConvened as unknown[])
        .filter((item): item is Record<string, unknown> => isRecord(item) && typeof item.userId === 'string')
        .map((item) => ({ userId: item.userId as string, name: typeof item.name === 'string' ? item.name : '' }))
    : null
  return {
    teamId: data.teamId,
    teamName: typeof data.teamName === 'string' ? data.teamName : '',
    canEdit: data.canEdit === true,
    closed: data.closed === true,
    players,
    counts: {
      titulares: count(counts.titulares),
      banca: count(counts.banca),
      voy: count(counts.voy),
      noPuedo: count(counts.noPuedo),
      sinResponder: count(counts.sinResponder),
    },
    mine,
    notConvened,
  }
}

/** GET /api/matches/:matchId/callup[?teamId=] → Callup del equipo de quien consulta. */
export async function getCallup(
  accessToken: string,
  matchId: string,
  teamId?: string | null,
  signal?: AbortSignal,
): Promise<Callup> {
  const qs = teamId ? `?${new URLSearchParams({ teamId }).toString()}` : ''
  const envelope = await apiGet<Partial<ApiEnvelope<unknown>> | undefined>(`${callupPath(matchId)}${qs}`, {
    authToken: accessToken,
    signal,
  })
  return parseCallup(envelope?.data)
}

/** PUT /api/matches/:matchId/callup `{ players, teamId? }` (capitán) → Callup. Reemplaza la lista. */
export async function saveCallup(
  accessToken: string,
  matchId: string,
  players: readonly CallupSelection[],
  teamId?: string | null,
): Promise<Callup> {
  const body = teamId ? { players, teamId } : { players }
  const envelope = await apiPut<Partial<ApiEnvelope<unknown>> | undefined>(callupPath(matchId), body, {
    authToken: accessToken,
  })
  return parseCallup(envelope?.data)
}

/** POST /api/matches/:matchId/callup/response `{ response, teamId? }` (convocado) → Callup. */
export async function respondCallup(
  accessToken: string,
  matchId: string,
  answer: CallupResponse,
  teamId?: string | null,
): Promise<Callup> {
  const body = teamId ? { response: answer, teamId } : { response: answer }
  const envelope = await apiPost<Partial<ApiEnvelope<unknown>> | undefined>(`${callupPath(matchId)}/response`, body, {
    authToken: accessToken,
  })
  return parseCallup(envelope?.data)
}
