import { ApiError, apiDelete, apiGet, apiPost } from './api'
import type { MatchStatus } from './matches'

/**
 * Cliente del muro (SCRUM-172 FE) — contrato congelado de la épica SCRUM-169 (slice 1,
 * backend SCRUM-170), montado en `/api/posts`:
 * - Todas las rutas requieren access token (Authorization: Bearer).
 * - Éxitos `{ status: 'success', data }`; se consume SIEMPRE `data`.
 * - Errores `{ status: 'error', message, errors? }` → ApiError. 422 `OFFENSIVE_CONTENT` si el
 *   texto tiene palabras ofensivas (no dice cuál).
 * - Lo que el usuario no puede ver responde 404 (nunca 403) en `/:postId…`.
 */

/** Largo máximo del cuerpo de una publicación (1..500 tras trim). */
export const POST_BODY_MAX = 500

/** Página por defecto del feed (el contrato admite 1..50). */
export const POSTS_PAGE_SIZE = 20

export type PostFilter = 'all' | 'team' | 'comunas'
export const POST_FILTERS: readonly PostFilter[] = ['all', 'team', 'comunas']

export interface PostAuthor {
  id: string
  nombre: string
}

export type PostAudience =
  | { type: 'comuna'; comuna: { id: string; name: string } }
  | { type: 'team'; team: { id: string; name: string } }

export interface PostMatchTeam {
  id: string
  name: string
}

export interface PostMatch {
  id: string
  status: MatchStatus
  startAt: string
  endAt: string
  venue: { id: string; name: string }
  teams: { proponente: PostMatchTeam | null; rival: PostMatchTeam | null }
}

export interface PostView {
  id: string
  body: string
  /** ISO 8601 UTC. */
  createdAt: string
  author: PostAuthor
  audience: PostAudience
  match: PostMatch | null
  cheersCount: number
  cheeredByMe: boolean
  commentsCount: number
  /** Autor, o capitán del equipo si la audiencia es un equipo. */
  canDelete: boolean
}

export interface PostPage {
  items: PostView[]
  nextCursor: string | null
}

export interface ListPostsParams {
  filter?: PostFilter
  limit?: number
  cursor?: string | null
}

export interface CreatePostPayload {
  body: string
  audience: { type: 'comuna' | 'team'; id: string }
  /** Partido adjunto opcional: si no hay, la clave se omite. */
  matchId?: string
}

interface ApiEnvelope<T> {
  status: 'success'
  data: T
}

/** Texto del contrato para el 422 `OFFENSIVE_CONTENT` (se usa si el body no trae `message`). */
export const OFFENSIVE_CONTENT_MESSAGE =
  'Eso no se publica. Se comenta como en la cancha: con respeto y sin funar a nadie.'

/** true si el error es el 422 de moderación preventiva. */
export function isOffensiveContent(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.status === 422 &&
    error.errors.some((fieldError) => fieldError.code === 'OFFENSIVE_CONTENT')
  )
}

export function postPath(postId: string): string {
  return `/api/posts/${encodeURIComponent(postId)}`
}

/** GET /api/posts?filter=&limit=&cursor= — orden `createdAt desc, id desc`. */
export async function listPosts(
  accessToken: string,
  params: ListPostsParams,
  signal?: AbortSignal,
): Promise<PostPage> {
  const query = new URLSearchParams()
  if (params.filter) {
    query.set('filter', params.filter)
  }
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.cursor) {
    query.set('cursor', params.cursor)
  }
  const qs = query.toString()
  const envelope = await apiGet<ApiEnvelope<PostPage>>(`/api/posts${qs ? `?${qs}` : ''}`, {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** POST /api/posts → 201 PostView. */
export async function createPost(accessToken: string, payload: CreatePostPayload): Promise<PostView> {
  const envelope = await apiPost<ApiEnvelope<PostView>>('/api/posts', payload, { authToken: accessToken })
  return envelope.data
}

/** DELETE /api/posts/:postId → 204. */
export async function deletePost(accessToken: string, postId: string): Promise<void> {
  await apiDelete(postPath(postId), { authToken: accessToken })
}
