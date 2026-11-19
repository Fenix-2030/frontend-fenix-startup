import { ApiError, INVALID_RESPONSE_MESSAGE, apiGet, apiPut } from './api'

/**
 * Cliente de la disponibilidad del jugador (SCRUM-225) — CONTRATO de gestión deportiva §3:
 * - Es por usuario y semanal: no hay disponibilidad por fecha en v1.
 * - Envelope `{ status: 'success', data }`; se consume SIEMPRE `data`.
 * - El backend se construyó en paralelo: la forma de `data` se valida aquí, y una respuesta con
 *   otra forma falla como `ApiError` (`kind: 'parse'`) en vez de romper la pantalla al pintarla.
 */

/** Día de la semana del contrato: 1 = lunes … 7 = domingo. */
export type AvailabilityDay = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** Franja (token wire). Informativas, America/Santiago: mañana 08–13, tarde 13–19, noche 19–23. */
export type AvailabilitySlot = 'manana' | 'tarde' | 'noche'

/** Una casilla de la grilla semanal. */
export interface AvailabilityCell {
  day: AvailabilityDay
  slot: AvailabilitySlot
}

/** `GET` / `PUT /api/users/me/availability`. `updatedAt: null` = nunca la guardó. */
export interface MyAvailability {
  slots: AvailabilityCell[]
  updatedAt: string | null
}

/** De otras personas solo sale el nombre (nunca el correo). */
export interface AvailabilityMember {
  userId: string
  name: string
}

/** Casilla del resumen del equipo. `members` solo llega al capitán; a un jugador le llega `null`. */
export interface TeamAvailabilityCell extends AvailabilityCell {
  count: number
  members: AvailabilityMember[] | null
}

/**
 * `GET /api/teams/:teamId/availability` (cualquier miembro). `slots` trae siempre las 21 casillas,
 * ordenadas; `membersAnswered` = miembros que guardaron su disponibilidad alguna vez.
 */
export interface TeamAvailability {
  membersTotal: number
  membersAnswered: number
  slots: TeamAvailabilityCell[]
}

/** Tope del contrato: 7 días × 3 franjas. */
export const AVAILABILITY_MAX_SLOTS = 21

interface ApiEnvelope {
  status: 'success'
  data: unknown
}

const MY_AVAILABILITY_PATH = '/api/users/me/availability'
const SLOT_TOKENS: readonly string[] = ['manana', 'tarde', 'noche']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isCell(value: unknown): value is AvailabilityCell {
  return (
    isRecord(value) &&
    typeof value.day === 'number' &&
    Number.isInteger(value.day) &&
    value.day >= 1 &&
    value.day <= 7 &&
    typeof value.slot === 'string' &&
    SLOT_TOKENS.includes(value.slot)
  )
}

function isMember(value: unknown): value is AvailabilityMember {
  return isRecord(value) && typeof value.userId === 'string' && typeof value.name === 'string'
}

function isTeamCell(value: unknown): value is TeamAvailabilityCell {
  if (!isCell(value)) {
    return false
  }
  const { count, members } = value as unknown as Record<string, unknown>
  return isCount(count) && (members === null || (Array.isArray(members) && members.every(isMember)))
}

function invalidResponse(): ApiError {
  return new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse')
}

/** `data` de un envelope (o `undefined` si el cuerpo vino vacío o sin envelope). */
function envelopeData(envelope: ApiEnvelope | undefined): unknown {
  return isRecord(envelope) ? envelope.data : undefined
}

function parseMyAvailability(data: unknown): MyAvailability {
  if (
    !isRecord(data) ||
    !Array.isArray(data.slots) ||
    !data.slots.every(isCell) ||
    !(data.updatedAt === null || typeof data.updatedAt === 'string')
  ) {
    throw invalidResponse()
  }
  // Solo los campos del contrato: una clave extra del servidor no viaja de vuelta en el PUT.
  return {
    slots: data.slots.map(({ day, slot }) => ({ day, slot })),
    updatedAt: data.updatedAt,
  }
}

function parseTeamAvailability(data: unknown): TeamAvailability {
  if (
    !isRecord(data) ||
    !isCount(data.membersTotal) ||
    !isCount(data.membersAnswered) ||
    !Array.isArray(data.slots) ||
    !data.slots.every(isTeamCell)
  ) {
    throw invalidResponse()
  }
  return {
    membersTotal: data.membersTotal,
    membersAnswered: data.membersAnswered,
    slots: data.slots.map(({ day, slot, count, members }) => ({
      day,
      slot,
      count,
      members: members === null ? null : members.map(({ userId, name }) => ({ userId, name })),
    })),
  }
}

/** GET /api/users/me/availability → `{ slots, updatedAt }` (`updatedAt: null` si nunca guardó). */
export async function getMyAvailability(accessToken: string, signal?: AbortSignal): Promise<MyAvailability> {
  const envelope = await apiGet<ApiEnvelope | undefined>(MY_AVAILABILITY_PATH, { authToken: accessToken, signal })
  return parseMyAvailability(envelopeData(envelope))
}

/**
 * PUT /api/users/me/availability `{ slots }` → misma respuesta que el GET. Reemplaza todo y es
 * idempotente; `slots: []` es válido ("no puedo ningún día"). Máximo 21, sin duplicados (→ 400).
 */
export async function saveMyAvailability(
  accessToken: string,
  slots: readonly AvailabilityCell[],
): Promise<MyAvailability> {
  const body = { slots: slots.map(({ day, slot }) => ({ day, slot })) }
  const envelope = await apiPut<ApiEnvelope | undefined>(MY_AVAILABILITY_PATH, body, { authToken: accessToken })
  return parseMyAvailability(envelopeData(envelope))
}

/**
 * GET /api/teams/:teamId/availability → resumen del equipo por casilla. Quien no es miembro recibe
 * el mismo 404 que para un equipo inexistente. Lo usará el panel del capitán (otra historia).
 */
export async function getTeamAvailability(
  accessToken: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<TeamAvailability> {
  const envelope = await apiGet<ApiEnvelope | undefined>(`/api/teams/${encodeURIComponent(teamId)}/availability`, {
    authToken: accessToken,
    signal,
  })
  return parseTeamAvailability(envelopeData(envelope))
}
