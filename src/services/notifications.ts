import { apiGet, apiPost } from './api'

/**
 * Cliente de notificaciones (SCRUM-196 FE) — contrato congelado de la épica SCRUM-192, §2
 * (`design-snapshots/SCRUM-192/CONTRATO.md`; backend SCRUM-195), montado en `/api/notifications`:
 * - Mismas convenciones que el resto de la API: Bearer, éxitos `{ status: 'success', data }`
 *   (se consume SIEMPRE `data`) y paginación por cursor.
 * - Sin websockets: el contador se consulta al cargar, al volver a la pestaña y cada 60 s.
 */

/** Página por defecto de la lista. */
export const NOTIFICATIONS_PAGE_SIZE = 20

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
  const envelope = await apiGet<ApiEnvelope<NotificationPage>>(`/api/notifications${qs ? `?${qs}` : ''}`, {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** GET /api/notifications/unread-count → `{ total, byCategory }`. */
export async function getUnreadCount(accessToken: string, signal?: AbortSignal): Promise<UnreadCount> {
  const envelope = await apiGet<ApiEnvelope<UnreadCount>>('/api/notifications/unread-count', {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** POST /api/notifications/read `{ ids? }` → 204. Sin `ids` marca todas. Idempotente. */
export async function markNotificationsRead(accessToken: string, ids?: readonly string[]): Promise<void> {
  await apiPost('/api/notifications/read', ids === undefined ? {} : { ids }, { authToken: accessToken })
}
