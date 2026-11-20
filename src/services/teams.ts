import type { FootballFormat } from '../constants/formats'
import { apiDelete, apiGet, apiPatch, apiPost } from './api'
import type { Comuna } from './comunas'

/**
 * Cliente de equipos y membresías (SCRUM-22 FE) — consume el wire-contract
 * congelado en SCRUM-15 (arbitraje de Code Review, PR #3):
 * - Prefijo real: `/api/teams` (mismo prefijo que auth).
 * - Todos los endpoints requieren access token JWT (Authorization: Bearer).
 * - Éxitos con envelope `{ status: 'success', data }`; se consume SIEMPRE `data`.
 * - Errores `{ status: 'error', message, errors? }` → ApiError (status/message/errors).
 */

/** Enums de serialización REAL (wire), exactos al contrato. */
export type Sport = 'futbol' | 'basquetbol' | 'otro'
export type Role = 'capitan' | 'jugador'
/**
 * SCRUM-221 · Formato del equipo (CONTRATO de gestión deportiva §1). Solo vale con `sport: 'futbol'`.
 * En las vistas es opcional: un backend anterior a SCRUM-215 no envía la clave y los equipos
 * existentes o de otros deportes vienen en `null`. Léelo siempre con `toFootballFormat`.
 */
export type TeamFormat = FootballFormat

export interface TeamSummary {
  id: string
  name: string
  sport: Sport
  logoUrl: string | null
  memberCount: number
  myRole: Role
  createdAt: string
  /** SCRUM-45: comunas del equipo (ordenadas por nombre). */
  comunas: Comuna[]
  /** SCRUM-221: formato de fútbol; ausente o `null` = sin formato. */
  format?: TeamFormat | null
}

export interface MemberUser {
  id: string
  /** SCRUM-96: solo viene si el viewer es capitán; para un jugador la clave no existe. */
  email?: string
  name: string
}

export interface MemberView {
  userId: string
  role: Role
  joinedAt: string
  user: MemberUser
}

export interface TeamDetail {
  id: string
  name: string
  sport: Sport
  logoUrl: string | null
  archived: boolean
  createdAt: string
  updatedAt: string
  members: MemberView[]
  /** SCRUM-45: comunas del equipo (ordenadas por nombre). */
  comunas: Comuna[]
  /** SCRUM-221: formato de fútbol; ausente o `null` = sin formato. */
  format?: TeamFormat | null
}

export interface CreateTeamPayload {
  name: string
  sport: Sport
  logoUrl: string | null
  /** 1..5 ids. Si se omite, el BE copia las comunas del capitán. */
  comunaIds?: string[]
  /** SCRUM-221: solo con `sport: 'futbol'` (con otro deporte el BE responde 400 en `format`). */
  format?: TeamFormat
}

export interface UpdateTeamPayload {
  name?: string
  sport?: Sport
  logoUrl?: string | null
  /** Reemplaza las comunas del equipo (1..5). Solo se envía si cambiaron. */
  comunaIds?: string[]
  /** SCRUM-221: token o `null`. Solo se envía con fútbol: si el deporte cambia, el BE lo deja en `null`. */
  format?: TeamFormat | null
}

/** SCRUM-46: rival sugerido (solo datos públicos del equipo). */
export interface RivalTeam {
  id: string
  name: string
  sport: Sport
  logoUrl: string | null
  comunas: Comuna[]
  /** Comunas en común con mi equipo (el BE ordena por este valor, desc). */
  sharedComunas: number
}

export interface RivalsPage {
  teams: RivalTeam[]
  total: number
  limit: number
  offset: number
  /** false si MI equipo no tiene comunas: no hay afinidad para sugerir. */
  teamHasComunas: boolean
}

export interface RivalsParams {
  /** Búsqueda por nombre (2..60 tras trim). Vacía → no se envía `q`. */
  q?: string
  limit?: number
  offset?: number
}

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

interface TeamsListData {
  teams: TeamSummary[]
}

function teamPath(teamId: string): string {
  return `/api/teams/${encodeURIComponent(teamId)}`
}

/** GET /api/teams — mis equipos (excluye archivados por default). */
export async function listTeams(accessToken: string, signal?: AbortSignal): Promise<TeamSummary[]> {
  const envelope = await apiGet<ApiEnvelope<TeamsListData>>('/api/teams', {
    authToken: accessToken,
    signal,
  })
  return envelope.data.teams
}

/** GET /api/teams/:teamId — detalle con miembros (404 si no soy miembro). */
export async function getTeam(
  accessToken: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<TeamDetail> {
  const envelope = await apiGet<ApiEnvelope<TeamDetail>>(teamPath(teamId), {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** POST /api/teams — crear equipo (el creador queda como capitán) → 201 TeamDetail. */
export async function createTeam(accessToken: string, payload: CreateTeamPayload): Promise<TeamDetail> {
  const envelope = await apiPost<ApiEnvelope<TeamDetail>>('/api/teams', payload, {
    authToken: accessToken,
  })
  return envelope.data
}

/** PATCH /api/teams/:teamId — editar (solo capitán) → 200 TeamDetail. */
export async function updateTeam(
  accessToken: string,
  teamId: string,
  payload: UpdateTeamPayload,
): Promise<TeamDetail> {
  const envelope = await apiPatch<ApiEnvelope<TeamDetail>>(teamPath(teamId), payload, {
    authToken: accessToken,
  })
  return envelope.data
}

/** DELETE /api/teams/:teamId — archivar (soft-delete, solo capitán) → 204. */
export async function archiveTeam(accessToken: string, teamId: string): Promise<void> {
  await apiDelete(teamPath(teamId), { authToken: accessToken })
}

/** POST /api/teams/:teamId/members — agregar por email (solo capitán) → 201 MemberView. */
export async function addMember(
  accessToken: string,
  teamId: string,
  email: string,
): Promise<MemberView> {
  const envelope = await apiPost<ApiEnvelope<MemberView>>(`${teamPath(teamId)}/members`, { email }, {
    authToken: accessToken,
  })
  return envelope.data
}

/** PATCH /api/teams/:teamId/members/:userId — cambiar rol (solo capitán) → 200 TeamDetail. */
export async function changeRole(
  accessToken: string,
  teamId: string,
  userId: string,
  role: Role,
): Promise<TeamDetail> {
  const envelope = await apiPatch<ApiEnvelope<TeamDetail>>(
    `${teamPath(teamId)}/members/${encodeURIComponent(userId)}`,
    { role },
    { authToken: accessToken },
  )
  return envelope.data
}

/** DELETE /api/teams/:teamId/members/:userId — quitar miembro (solo capitán) → 204. */
export async function removeMember(
  accessToken: string,
  teamId: string,
  userId: string,
): Promise<void> {
  await apiDelete(`${teamPath(teamId)}/members/${encodeURIComponent(userId)}`, {
    authToken: accessToken,
  })
}

/**
 * GET /api/teams/:teamId/rivals?q=&limit=&offset= (SCRUM-46, solo capitán).
 * `q` vacío o solo espacios NO se envía (el BE responde 400 a `q=`).
 */
export async function listRivals(
  accessToken: string,
  teamId: string,
  params: RivalsParams,
  signal?: AbortSignal,
): Promise<RivalsPage> {
  const query = new URLSearchParams()
  const q = params.q?.trim()
  if (q) {
    query.set('q', q)
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.offset !== undefined) {
    query.set('offset', String(params.offset))
  }
  const qs = query.toString()
  const envelope = await apiGet<ApiEnvelope<RivalsPage>>(`${teamPath(teamId)}/rivals${qs ? `?${qs}` : ''}`, {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}
