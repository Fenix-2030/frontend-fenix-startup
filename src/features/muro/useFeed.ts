import { useCallback, useEffect, useRef, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { POSTS_PAGE_SIZE, listPosts } from '../../services/posts'
import type { PostFilter, PostView } from '../../services/posts'
import { errorMessage } from '../../utils/errors'

export const FEED_ERROR = 'No pudimos cargar el muro.'
export const MORE_ERROR = 'No pudimos cargar más publicaciones.'

export type FeedState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: PostView[]; nextCursor: string | null }

export interface Feed {
  state: FeedState
  loadingMore: boolean
  moreError: string | null
  retry: () => void
  loadMore: () => void
  /** Publicación recién creada: entra arriba del feed si el filtro activo la incluye (devuelve si entró). */
  prepend: (post: PostView) => boolean
  /** Quita una publicación (borrada o ya no visible). */
  remove: (postId: string) => void
  /** Reemplaza una publicación (contadores de SCRUM-173). */
  update: (postId: string, change: (post: PostView) => PostView) => void
}

/** Resultado de una carga, atado a la clave `filtro|intento` que lo pidió. */
interface FeedResult {
  key: string
  error: string | null
  items: PostView[]
  nextCursor: string | null
  moreError: string | null
}

/** true si la publicación pertenece al filtro (Mi equipo = audiencia equipo; Mis comunas = comuna). */
export function matchesFilter(post: PostView, filter: PostFilter): boolean {
  if (filter === 'team') return post.audience.type === 'team'
  if (filter === 'comunas') return post.audience.type === 'comuna'
  return true
}

/** Junta páginas sin repetir ids (una publicación nueva puede volver en otra página). */
function mergeUnique(current: readonly PostView[], incoming: readonly PostView[]): PostView[] {
  const seen = new Set(current.map((post) => post.id))
  return [...current, ...incoming.filter((post) => !seen.has(post.id))]
}

/**
 * SCRUM-172 · Feed del muro paginado por cursor. Cambiar el filtro recarga desde la primera
 * página y aborta la petición anterior; una página de "Cargar más" que llega para un filtro
 * viejo se descarta (el resultado está atado a su clave).
 */
export function useFeed(accessToken: string, filter: PostFilter): Feed {
  const logoutOn401 = useLogoutOn401()
  const [attempt, setAttempt] = useState(0)
  const key = `${filter}|${attempt}`
  const [result, setResult] = useState<FeedResult | null>(null)
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null)
  const keyRef = useRef(key)
  useEffect(() => {
    keyRef.current = key
  }, [key])

  useEffect(() => {
    const controller = new AbortController()
    listPosts(accessToken, { filter, limit: POSTS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setResult({ key, error: null, items: page.items, nextCursor: page.nextCursor, moreError: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        setResult({ key, error: errorMessage(error, FEED_ERROR), items: [], nextCursor: null, moreError: null })
      })
    return () => controller.abort()
  }, [accessToken, filter, key, logoutOn401])

  const current = result !== null && result.key === key ? result : null
  const state: FeedState =
    current === null
      ? { status: 'loading' }
      : current.error !== null
        ? { status: 'error', message: current.error }
        : { status: 'ready', items: current.items, nextCursor: current.nextCursor }
  const loadingMore = loadingMoreKey === key
  const nextCursor = current?.error === null ? current.nextCursor : null

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  const loadMore = useCallback(() => {
    if (nextCursor === null || loadingMore) return
    const requested = key
    setLoadingMoreKey(requested)
    // Con cursor hay resultado vigente para esta clave (`current`): solo se limpia su error.
    setResult((prev) => ({ ...(prev as FeedResult), moreError: null }))
    listPosts(accessToken, { filter, limit: POSTS_PAGE_SIZE, cursor: nextCursor })
      .then((page) => {
        setResult((prev) =>
          prev !== null && prev.key === requested
            ? { ...prev, items: mergeUnique(prev.items, page.items), nextCursor: page.nextCursor }
            : prev,
        )
      })
      .catch((error: unknown) => {
        if (keyRef.current !== requested || logoutOn401(error)) return
        // keyRef === requested: el resultado guardado es el de esta clave.
        setResult((prev) => ({ ...(prev as FeedResult), moreError: errorMessage(error, MORE_ERROR) }))
      })
      .finally(() => {
        setLoadingMoreKey((value) => (value === requested ? null : value))
      })
  }, [accessToken, filter, key, loadingMore, logoutOn401, nextCursor])

  const prepend = useCallback(
    (post: PostView): boolean => {
      if (!matchesFilter(post, filter)) return false
      setResult((prev) =>
        prev !== null && prev.key === key && prev.error === null
          ? { ...prev, items: [post, ...prev.items.filter((item) => item.id !== post.id)] }
          : { key, error: null, items: [post], nextCursor: null, moreError: null },
      )
      return true
    },
    [filter, key],
  )

  const remove = useCallback((postId: string) => {
    setResult((prev) => (prev === null ? prev : { ...prev, items: prev.items.filter((item) => item.id !== postId) }))
  }, [])

  const update = useCallback((postId: string, change: (post: PostView) => PostView) => {
    setResult((prev) =>
      prev === null ? prev : { ...prev, items: prev.items.map((item) => (item.id === postId ? change(item) : item)) },
    )
  }, [])

  return { state, loadingMore, moreError: current?.moreError ?? null, retry, loadMore, prepend, remove, update }
}
