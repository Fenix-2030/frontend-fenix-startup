import { ApiError, INVALID_RESPONSE_MESSAGE, apiGet, apiPut } from './api'

/**
 * Cliente de la pizarra táctica (SCRUM-203): `GET` y `PUT /api/teams/:teamId/formation`.
 * - Envelope `{ status: 'success', data }`; `data` es la formación o `null` (nunca se guardó).
 * - Coordenadas normalizadas de 0 a 100: `x` a lo largo de la cancha (0 = arco propio,
 *   100 = arco rival) e `y` a lo ancho. `userId: null` = cupo libre.
 * - La forma de `data` se valida aquí: otra forma falla como `ApiError` (`kind: 'parse'`).
 */
export type FormationFormat = 'f5' | 'f7' | 'f11'
export type FormationPosition = 'ARQ' | 'DEF' | 'MED' | 'DEL'

export interface FormationSlot {
  x: number
  y: number
  userId: string | null
}

export interface SavedFormationSlot extends FormationSlot {
  index: number
  pos: FormationPosition
}

export interface SavedFormation {
  format: FormationFormat
  base: string
  slots: SavedFormationSlot[]
  updatedAt: string
}

export interface FormationInput {
  format: FormationFormat
  base: string
  slots: FormationSlot[]
}

interface ApiEnvelope {
  status: 'success'
  data: unknown
}

const FORMATS: readonly string[] = ['f5', 'f7', 'f11']
const POSITIONS: readonly string[] = ['ARQ', 'DEF', 'MED', 'DEL']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCoord(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

function isSlot(value: unknown): value is SavedFormationSlot {
  return (
    isRecord(value) &&
    typeof value.index === 'number' &&
    typeof value.pos === 'string' &&
    POSITIONS.includes(value.pos) &&
    isCoord(value.x) &&
    isCoord(value.y) &&
    (value.userId === null || typeof value.userId === 'string')
  )
}

function invalidResponse(): ApiError {
  return new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse')
}

export function parseFormation(data: unknown): SavedFormation | null {
  if (data === null) {
    return null
  }
  if (
    !isRecord(data) ||
    typeof data.format !== 'string' ||
    !FORMATS.includes(data.format) ||
    typeof data.base !== 'string' ||
    typeof data.updatedAt !== 'string' ||
    !Array.isArray(data.slots) ||
    !data.slots.every(isSlot)
  ) {
    throw invalidResponse()
  }
  return {
    format: data.format as FormationFormat,
    base: data.base,
    updatedAt: data.updatedAt,
    slots: data.slots.map(({ index, pos, x, y, userId }) => ({ index, pos, x, y, userId })),
  }
}

function formationPath(teamId: string): string {
  return `/api/teams/${encodeURIComponent(teamId)}/formation`
}

function envelopeData(envelope: ApiEnvelope | undefined): unknown {
  return isRecord(envelope) && 'data' in envelope ? envelope.data : undefined
}

/** GET → la formación guardada, o `null` si el equipo nunca guardó una. 404 = no eres miembro. */
export async function getTeamFormation(
  accessToken: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<SavedFormation | null> {
  const envelope = await apiGet<ApiEnvelope | undefined>(formationPath(teamId), { authToken: accessToken, signal })
  return parseFormation(envelopeData(envelope))
}

/** PUT (solo el capitán) → la formación tal como quedó guardada. */
export async function saveTeamFormation(
  accessToken: string,
  teamId: string,
  input: FormationInput,
): Promise<SavedFormation> {
  const body = {
    format: input.format,
    base: input.base,
    slots: input.slots.map(({ x, y, userId }) => ({ x, y, userId })),
  }
  const envelope = await apiPut<ApiEnvelope | undefined>(formationPath(teamId), body, { authToken: accessToken })
  const saved = parseFormation(envelopeData(envelope))
  if (saved === null) {
    throw invalidResponse()
  }
  return saved
}
