import { apiGet } from '../../services/api'

/**
 * SCRUM-230 · Lectura mínima de la convocatoria (CONTRATO gestión deportiva §4) para la vista del
 * jugador. La pantalla completa y su cliente llegan con SCRUM-227 (PR #97). Solo se usa
 * `mine`, `closed` y los conteos; una forma inesperada se trata como "sin dato".
 */

export type CallupRole = 'titular' | 'banca'
export type CallupResponse = 'voy' | 'no_puedo'

export interface MyCallup {
  closed: boolean
  /** null = no estoy convocado (o el capitán aún no arma la convocatoria). */
  mine: { role: CallupRole; response: CallupResponse | null } | null
  counts: { voy: number; convened: number }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export function parseCallup(body: unknown): MyCallup | null {
  const data = isRecord(body) && body.status === 'success' && 'data' in body ? body.data : body
  if (!isRecord(data) || typeof data.closed !== 'boolean' || !isRecord(data.counts)) return null
  const { counts } = data
  if (!isCount(counts.voy) || !isCount(counts.titulares) || !isCount(counts.banca)) return null
  let mine: MyCallup['mine'] = null
  if (data.mine !== null && data.mine !== undefined) {
    if (!isRecord(data.mine)) return null
    const { role, response } = data.mine
    if (role !== 'titular' && role !== 'banca') return null
    if (response !== null && response !== 'voy' && response !== 'no_puedo') return null
    mine = { role, response }
  }
  return { closed: data.closed, mine, counts: { voy: counts.voy, convened: counts.titulares + counts.banca } }
}

/**
 * GET /api/matches/:matchId/callup?teamId= — `teamId` siempre: es opcional para quien está en un
 * solo equipo y obligatorio para quien está en los dos (400 TEAM_REQUIRED).
 */
export async function fetchMyCallup(
  accessToken: string,
  matchId: string,
  teamId: string,
  signal?: AbortSignal,
): Promise<MyCallup | null> {
  const query = new URLSearchParams({ teamId })
  const body = await apiGet<unknown>(`/api/matches/${encodeURIComponent(matchId)}/callup?${query.toString()}`, {
    authToken: accessToken,
    signal,
  })
  return parseCallup(body)
}

export const CALLUP_ROLE_LABELS: Record<CallupRole, string> = {
  titular: 'Titular',
  banca: 'Banca',
}

/** Texto de mi respuesta en la tarjeta "Tu próximo partido". */
export function responseText(response: CallupResponse | null): string {
  if (response === 'voy') return 'Confirmaste que vas'
  if (response === 'no_puedo') return 'Avisaste que no puedes'
  return 'Aún no respondes'
}
