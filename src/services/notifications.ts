import { ApiError, INVALID_RESPONSE_MESSAGE, apiGet, apiPost } from './api'

/**
 * Cliente de notificaciones (SCRUM-196 FE) — contrato congelado de la épica SCRUM-192, §2
 * (`design-snapshots/SCRUM-192/CONTRATO.md`; backend SCRUM-195), montado en `/api/notifications`:
 * - Mismas convenciones que el resto de la API: Bearer, éxitos `{ status: 'success', data }`
 *   (se consume SIEMPRE `data`) y paginación por cursor.
 * - Sin websockets: el contador se consulta al cargar, al volver a la pestaña y cada 60 s.
 */

/** Página por defecto de la lista (el backend admite `limit` de 1 a 50). */
export const NOTIFICATIONS_PAGE_SIZE = 20

/** Tope de `ids` por llamada a `POST /read` (backend SCRUM-195). */
export const READ_IDS_MAX = 100

export type NotificationCategory = 'partidos' | 'muro' | 'equipo'
export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = ['partidos', 'muro', 'equipo']

export type NotificationType =
  | 'CHALLENGE_RECEIVED'
  | 'CHALLENGE_ACCEPTED'
  | 'CHALLENGE_DECLINED'
  | 'RESULT_PENDING'
  | 'RESULT_CONFIRMED'
  | 'RESULT_DISPUTED'
  | 'POST_COMMENT'
  | 'POST_CHEER'
  | 'TEAM_MEMBER_JOINED'
  | 'MATCH_CALLUP'
  | 'MATCH_CALLUP_DECLINED'

export interface NotificationMatch {
  id: string
  homeTeamName: string
  awayTeamName: string
  /** ISO 8601 UTC. */
  startAt: string
  venueName: string
}

export interface NotificationView {
  id: string
  /** Un tipo que este cliente no conoce se pinta con un texto genérico (no rompe la lista). */
  type: NotificationType | (string & {})
  category: NotificationCategory
  read: boolean
  /** ISO 8601 UTC. */
  createdAt: string
  actor: { name: string } | null
  /** > 1 solo en `POST_CHEER` agrupada ("Camila y 6 más"). */
  actorCount: number
  team: { id: string; name: string } | null
  match: NotificationMatch | null
  post: { id: string; excerpt: string } | null
  comment: { id: string; excerpt: string } | null
}

export interface NotificationPage {
  items: NotificationView[]
  nextCursor: string | null
}

export interface UnreadCount {
  total: number
  byCategory: Record<NotificationCategory, number>
}

export interface ListNotificationsParams {
  category?: NotificationCategory
  limit?: number
  cursor?: string | null
}

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

/**
 * Un 200 cuyo cuerpo no trae la forma esperada (p. ej. sin `data`) se trata como respuesta
 * inválida: quien llama degrada igual que con un 404, en vez de reventar al leer el dato.
 */
function invalidResponse(): ApiError {
  return new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** GET /api/notifications?cursor=&limit=&category= — más nuevas primero. */
export async function listNotifications(
  accessToken: string,
  params: ListNotificationsParams,
  signal?: AbortSignal,
): Promise<NotificationPage> {
  const query = new URLSearchParams()
  if (params.category) {
    query.set('category', params.category)
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.cursor) {
    query.set('cursor', params.cursor)
  }
  const qs = query.toString()
  const envelope = await apiGet<Partial<ApiEnvelope<NotificationPage>> | undefined>(
    `/api/notifications${qs ? `?${qs}` : ''}`,
    { authToken: accessToken, signal },
  )
  const data: unknown = envelope?.data
  if (!isRecord(data) || !Array.isArray(data.items)) throw invalidResponse()
  return {
    items: (data.items as unknown[]).filter(
      (item): item is NotificationView => isRecord(item) && typeof item.id === 'string',
    ),
    nextCursor: typeof data.nextCursor === 'string' && data.nextCursor !== '' ? data.nextCursor : null,
  }
}

/** GET /api/notifications/unread-count → `{ total, byCategory }`. */
export async function getUnreadCount(accessToken: string, signal?: AbortSignal): Promise<UnreadCount> {
  const envelope = await apiGet<Partial<ApiEnvelope<UnreadCount>> | undefined>('/api/notifications/unread-count', {
    authToken: accessToken,
    signal,
  })
  const data: unknown = envelope?.data
  if (!isRecord(data) || typeof data.total !== 'number') throw invalidResponse()
  const byCategory = isRecord(data.byCategory) ? data.byCategory : {}
  return {
    total: count(data.total),
    byCategory: {
      partidos: count(byCategory.partidos),
      muro: count(byCategory.muro),
      equipo: count(byCategory.equipo),
    },
  }
}

/**
 * POST /api/notifications/read `{ ids? }` → 204. Idempotente. Sin `ids` marca TODAS; con
 * `ids: []` el backend responde 204 y no marca nada, así que un arreglo vacío nunca se envía
 * (no hay nada que marcar). Más de 100 ids se reparten en varias llamadas.
 */
export async function markNotificationsRead(accessToken: string, ids?: readonly string[]): Promise<void> {
  if (ids === undefined) {
    await apiPost('/api/notifications/read', {}, { authToken: accessToken })
    return
  }
  for (let start = 0; start < ids.length; start += READ_IDS_MAX) {
    await apiPost('/api/notifications/read', { ids: ids.slice(start, start + READ_IDS_MAX) }, { authToken: accessToken })
  }
}
