import { useCallback, useEffect, useRef, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { ApiError } from '../../services/api'
import {
  NOTIFICATIONS_PAGE_SIZE,
  getUnreadCount,
  listNotifications,
  markNotificationsRead,
} from '../../services/notifications'
import type { NotificationView, UnreadCount } from '../../services/notifications'
import { errorMessage } from '../../utils/errors'
import type { NotificationFilter } from './notifText'

export const LIST_ERROR = 'No pudimos cargar tus notificaciones.'
export const MORE_ERROR = 'No pudimos cargar más notificaciones.'
export const MARK_ERROR = 'No pudimos marcar las notificaciones como leídas. Intenta de nuevo.'

export type NotificationsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: NotificationView[]; nextCursor: string | null }

export interface Notifications {
  state: NotificationsState
  /** Sin leer al abrir la pantalla (contadores de los filtros); `null` si no se pudo consultar. */
  unread: UnreadCount | null
  loadingMore: boolean
  moreError: string | null
  marking: boolean
  markError: string | null
  retry: () => void
  loadMore: () => void
  /** "Marcar leídas": todas, también las que no están cargadas. Resuelve `true` si se pudo. */
  markAll: () => Promise<boolean>
}

interface Result {
  key: string
  error: string | null
  items: NotificationView[]
  nextCursor: string | null
  moreError: string | null
}

function mergeUnique(current: readonly NotificationView[], incoming: readonly NotificationView[]): NotificationView[] {
  const seen = new Set(current.map((item) => item.id))
  return [...current, ...incoming.filter((item) => !seen.has(item.id))]
}

const NO_UNREAD: UnreadCount = { total: 0, byCategory: { partidos: 0, muro: 0, equipo: 0 } }

/**
 * SCRUM-196 · Lista de notificaciones paginada por cursor (más nuevas primero), por filtro.
 *
 * AC-7: cada página que se muestra marca como leídas sus notificaciones sin leer
 * (`POST /read { ids }`, en segundo plano y sin bloquear). En pantalla siguen bajo "Nuevas"
 * durante esta visita: `read` es el valor con el que llegaron. Los contadores de los filtros
 * son la foto de `unread-count` tomada al abrir, pedida ANTES de marcar para que no llegue en 0.
 */
export function useNotifications(accessToken: string, filter: NotificationFilter): Notifications {
  const logoutOn401 = useLogoutOn401()
  const [attempt, setAttempt] = useState(0)
  const key = `${filter}|${attempt}`
  const [result, setResult] = useState<Result | null>(null)
  const [unread, setUnread] = useState<UnreadCount | null>(null)
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null)
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState<string | null>(null)
  const keyRef = useRef(key)
  /** La foto del contador: las marcas de leído esperan a que termine. */
  const snapshotRef = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => {
    keyRef.current = key
  }, [key])

  useEffect(() => {
    const controller = new AbortController()
    snapshotRef.current = getUnreadCount(accessToken, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setUnread(value)
      })
      .catch(() => {
        // Sin contadores en los filtros (p. ej. 404 con el backend aún sin desplegar).
      })
    return () => controller.abort()
  }, [accessToken])

  const markVisible = useCallback(
    (items: readonly NotificationView[]) => {
      const ids = items.filter((item) => !item.read).map((item) => item.id)
      if (ids.length === 0) return
      void snapshotRef.current
        .then(() => markNotificationsRead(accessToken, ids))
        .catch(() => {
          // Si falla, siguen sin leer y se vuelve a intentar en la próxima visita.
        })
    },
    [accessToken],
  )

  useEffect(() => {
    const controller = new AbortController()
    const category = filter === 'all' ? undefined : filter
    listNotifications(accessToken, { category, limit: NOTIFICATIONS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        setResult({ key, error: null, items: page.items, nextCursor: page.nextCursor, moreError: null })
        markVisible(page.items)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        // 404: el backend de notificaciones aún no está en este entorno; texto propio, no el del servidor.
        const missing = error instanceof ApiError && error.status === 404
        const message = missing ? LIST_ERROR : errorMessage(error, LIST_ERROR)
        setResult({ key, error: message, items: [], nextCursor: null, moreError: null })
      })
    return () => controller.abort()
  }, [accessToken, filter, key, logoutOn401, markVisible])

  const current = result !== null && result.key === key ? result : null
  const state: NotificationsState =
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
    const category = filter === 'all' ? undefined : filter
    setLoadingMoreKey(requested)
    setResult((prev) => (prev === null ? prev : { ...prev, moreError: null }))
    listNotifications(accessToken, { category, limit: NOTIFICATIONS_PAGE_SIZE, cursor: nextCursor })
      .then((page) => {
        if (keyRef.current !== requested) return
        setResult((prev) =>
          prev !== null && prev.key === requested
            ? { ...prev, items: mergeUnique(prev.items, page.items), nextCursor: page.nextCursor }
            : prev,
        )
        markVisible(page.items)
      })
      .catch((error: unknown) => {
        if (keyRef.current !== requested || logoutOn401(error)) return
        setResult((prev) => (prev === null ? prev : { ...prev, moreError: errorMessage(error, MORE_ERROR) }))
      })
      .finally(() => {
        setLoadingMoreKey((value) => (value === requested ? null : value))
      })
  }, [accessToken, filter, key, loadingMore, logoutOn401, markVisible, nextCursor])

  const markAll = useCallback(async (): Promise<boolean> => {
    setMarking(true)
    setMarkError(null)
    try {
      await markNotificationsRead(accessToken)
      setResult((prev) => (prev === null ? prev : { ...prev, items: prev.items.map((item) => ({ ...item, read: true })) }))
      setUnread((prev) => (prev === null ? prev : NO_UNREAD))
      return true
    } catch (error) {
      if (!logoutOn401(error)) setMarkError(errorMessage(error, MARK_ERROR))
      return false
    } finally {
      setMarking(false)
    }
  }, [accessToken, logoutOn401])

  return {
    state,
    unread,
    loadingMore,
    moreError: current?.moreError ?? null,
    marking,
    markError,
    retry,
    loadMore,
    markAll,
  }
}
