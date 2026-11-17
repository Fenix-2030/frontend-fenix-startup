import { ApiError, INVALID_RESPONSE_MESSAGE, apiDelete, apiGet, apiPost, apiPut } from './api'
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

/**
 * SCRUM-199 (CONTRATO SCRUM-192 §4) · Resultado adjunto: forma nueva de `match` en el feed y en
 * `GET /api/posts/:postId` para publicaciones con un partido `PLAYED`. `home` es el equipo que
 * propuso. Léelo con `postResult()` (features/muro/resultado), no directo.
 */
export interface PostResultMatch {
  id: string
  home: { teamId: string; name: string }
  away: { teamId: string; name: string }
  /** `null` si el partido no está jugado (entonces se muestra el versus). */
  result: { home: number; away: number } | null
  /** ISO 8601 UTC (= `startAt`). */
  playedAt: string
  venueName: string
}

/** Resultado ya validado (`result` no nulo): lo que pintan la tarjeta y la vista previa. */
export type PostPlayedMatch = Omit<PostResultMatch, 'result'> & { result: { home: number; away: number } }

/**
 * Partido adjunto: la forma de SCRUM-169 (versus, partidos por jugar) o la de SCRUM-199 (resultado).
 * El BE puede mandar cualquiera de las dos, o ambas juntas; la UI decide con guardas.
 */
export type PostAttachedMatch = PostMatch | PostResultMatch | (PostMatch & PostResultMatch)

export interface PostView {
  id: string
  body: string
  /** ISO 8601 UTC. */
  createdAt: string
  author: PostAuthor
  audience: PostAudience
  match: PostAttachedMatch | null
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
  /** SCRUM-199: puede ir vacío solo si hay `matchId` (publicación de resultado); entonces se omite. */
  body?: string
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

/**
 * GET /api/posts/:postId → una publicación con la forma de un ítem del feed (SCRUM-192 §2);
 * 404 si no existe o no es visible para el usuario.
 */
export async function getPost(accessToken: string, postId: string, signal?: AbortSignal): Promise<PostView> {
  const envelope = await apiGet<Partial<ApiEnvelope<PostView>> | undefined>(postPath(postId), {
    authToken: accessToken,
    signal,
  })
  // Un 200 sin `data` no debe reventar la pantalla: se trata como respuesta inválida.
  if (typeof envelope?.data?.id !== 'string') throw new ApiError(INVALID_RESPONSE_MESSAGE, 200, [], 'parse')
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

/* ---------- Slice 2 (SCRUM-171 BE / SCRUM-173 FE): "¡Vamos!" y comentarios ---------- */

/** Largo máximo de un comentario (1..300 tras trim). */
export const COMMENT_BODY_MAX = 300

/** Página por defecto de comentarios (el contrato admite 1..50). */
export const COMMENTS_PAGE_SIZE = 20

export interface CheerState {
  cheersCount: number
  cheeredByMe: boolean
}

export interface CommentView {
  id: string
  body: string
  /** ISO 8601 UTC. */
  createdAt: string
  author: PostAuthor
  /** Autor del comentario o autor de la publicación. */
  canDelete: boolean
}

export interface CommentPage {
  items: CommentView[]
  nextCursor: string | null
}

/** PUT /api/posts/:postId/cheer → 200 `{ cheersCount, cheeredByMe: true }` (idempotente). */
export async function cheerPost(accessToken: string, postId: string): Promise<CheerState> {
  const envelope = await apiPut<ApiEnvelope<CheerState>>(`${postPath(postId)}/cheer`, undefined, {
    authToken: accessToken,
  })
  return envelope.data
}

/** DELETE /api/posts/:postId/cheer → 200 `{ cheersCount, cheeredByMe: false }` (idempotente). */
export async function uncheerPost(accessToken: string, postId: string): Promise<CheerState> {
  const envelope = await apiDelete<ApiEnvelope<CheerState>>(`${postPath(postId)}/cheer`, { authToken: accessToken })
  return envelope.data
}

/** GET /api/posts/:postId/comments?limit=&cursor= — orden `createdAt asc, id asc`. */
export async function listComments(
  accessToken: string,
  postId: string,
  params: { limit?: number; cursor?: string | null },
  signal?: AbortSignal,
): Promise<CommentPage> {
  const query = new URLSearchParams()
  if (params.limit !== undefined) {
    query.set('limit', String(params.limit))
  }
  if (params.cursor) {
    query.set('cursor', params.cursor)
  }
  const qs = query.toString()
  const envelope = await apiGet<ApiEnvelope<CommentPage>>(`${postPath(postId)}/comments${qs ? `?${qs}` : ''}`, {
    authToken: accessToken,
    signal,
  })
  return envelope.data
}

/** POST /api/posts/:postId/comments `{ body }` → 201 CommentView. */
export async function createComment(accessToken: string, postId: string, body: string): Promise<CommentView> {
  const envelope = await apiPost<ApiEnvelope<CommentView>>(`${postPath(postId)}/comments`, { body }, {
    authToken: accessToken,
  })
  return envelope.data
}

/** DELETE /api/posts/:postId/comments/:commentId → 204. */
export async function deleteComment(accessToken: string, postId: string, commentId: string): Promise<void> {
  await apiDelete(`${postPath(postId)}/comments/${encodeURIComponent(commentId)}`, { authToken: accessToken })
}
