import { ApiError, apiGet, apiPost } from './api'

/**
 * Cliente de la invitación por enlace (SCRUM-194 FE) — contrato congelado de la épica SCRUM-192
 * (§1, backend SCRUM-193; copia en design-snapshots/SCRUM-192/CONTRATO.md):
 * - Las rutas de `/api/teams/:teamId/invite-link` son del capitán (Authorization: Bearer).
 * - `GET /api/invites/:token` es pública; `POST …/accept` pide sesión (401 sin ella).
 * - Éxitos con el envelope de la API actual `{ status: 'success', data }`; si el cuerpo llega sin
 *   envelope (el contrato dibuja la forma desnuda) se toma tal cual.
 * - Errores de `/api/invites`: 404 `INVITE_NOT_FOUND`, 410 `INVITE_EXPIRED`, 410 `INVITE_REVOKED`,
 *   409 `TEAM_FULL`. El código viaja en `errors[].code` (como `OFFENSIVE_CONTENT` en el muro).
 */

export interface InviteLink {
  token: string
  /** URL completa para compartir (la arma el BE). */
  url: string
  /** ISO 8601 UTC. */
  expiresAt: string
  /** `null` si el equipo no tiene tope de plantel: solo se muestra el vencimiento. */
  slotsLeft: number | null
  createdAt: string
}

export interface InviteJoined {
  userId: string
  name: string
  joinedAt: string
}

export interface TeamInviteState {
  link: InviteLink | null
  joined: InviteJoined[]
}

export interface InviteTeam {
  id: string
  name: string
  sport: string
  comuna: string | null
  memberCount: number
  maxMembers: number | null
}

export interface InviteNextMatch {
  rivalName: string
  startAt: string
  venueName: string
}

/** Vista pública del enlace: sin correos ni datos de jugadores. */
export interface InviteView {
  team: InviteTeam
  invitedBy: { name: string }
  nextMatch: InviteNextMatch | null
  expiresAt: string
  slotsLeft: number | null
}

export interface AcceptInviteResult {
  teamId: string
  alreadyMember: boolean
}

/** Por qué un enlace ya no sirve. `gone` = 410 sin código (vencido o anulado, no se sabe cuál). */
export type InviteUnavailableReason = 'not_found' | 'expired' | 'revoked' | 'team_full' | 'gone'

const REASON_BY_CODE: Record<string, InviteUnavailableReason> = {
  INVITE_NOT_FOUND: 'not_found',
  INVITE_EXPIRED: 'expired',
  INVITE_REVOKED: 'revoked',
  TEAM_FULL: 'team_full',
}

const REASON_BY_STATUS: Record<number, InviteUnavailableReason> = {
  404: 'not_found',
  410: 'gone',
  409: 'team_full',
}

/** Motivo por el que el enlace no está disponible, o `null` si el error es otra cosa (red, 500…). */
export function inviteUnavailableReason(error: unknown): InviteUnavailableReason | null {
  if (!(error instanceof ApiError) || error.status === undefined) {
    return null
  }
  const byStatus = REASON_BY_STATUS[error.status]
  if (byStatus === undefined) {
    return null
  }
  const code = error.errors.find((item) => item.code !== undefined && item.code in REASON_BY_CODE)?.code
  return code === undefined ? byStatus : REASON_BY_CODE[code]
}

function unwrap<T>(body: unknown): T {
  if (typeof body === 'object' && body !== null && (body as { status?: unknown }).status === 'success' && 'data' in body) {
    return (body as { data: T }).data
  }
  return body as T
}

function linkPath(teamId: string): string {
  return `/api/teams/${encodeURIComponent(teamId)}/invite-link`
}

function invitePath(token: string): string {
  return `/api/invites/${encodeURIComponent(token)}`
}

/** GET /api/teams/:teamId/invite-link — enlace activo (o `null`) y quiénes entraron por él. */
export async function getTeamInvite(accessToken: string, teamId: string, signal?: AbortSignal): Promise<TeamInviteState> {
  const data = unwrap<TeamInviteState>(await apiGet<unknown>(linkPath(teamId), { authToken: accessToken, signal }))
  return { link: data.link ?? null, joined: data.joined ?? [] }
}

/** POST /api/teams/:teamId/invite-link — devuelve el enlace activo o crea uno. */
export async function createInviteLink(accessToken: string, teamId: string): Promise<InviteLink> {
  return unwrap<InviteLink>(await apiPost<unknown>(linkPath(teamId), undefined, { authToken: accessToken }))
}

/** POST /api/teams/:teamId/invite-link/rotate — anula el enlace anterior y crea otro. */
export async function rotateInviteLink(accessToken: string, teamId: string): Promise<InviteLink> {
  return unwrap<InviteLink>(await apiPost<unknown>(`${linkPath(teamId)}/rotate`, undefined, { authToken: accessToken }))
}

/** GET /api/invites/:token — vista pública de la invitación. */
export async function getInvite(token: string, signal?: AbortSignal): Promise<InviteView> {
  return unwrap<InviteView>(await apiGet<unknown>(invitePath(token), { signal }))
}

/** POST /api/invites/:token/accept — une al usuario con sesión al equipo. */
export async function acceptInvite(accessToken: string, token: string): Promise<AcceptInviteResult> {
  return unwrap<AcceptInviteResult>(await apiPost<unknown>(`${invitePath(token)}/accept`, undefined, { authToken: accessToken }))
}
