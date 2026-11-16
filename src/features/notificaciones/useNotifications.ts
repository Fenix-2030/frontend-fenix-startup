import { useCallback, useEffect, useRef, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { ApiError } from '../../services/api'
import {
  NOTIFICATIONS_PAGE_SIZE,
  getUnreadCount,
  listNotifications,
  markNotificationsRead,
} from '../../services/notifications'
import type { NotificationCategory, NotificationView, UnreadCount } from '../../services/notifications'
import { errorMessage } from '../../utils/errors'
import type { NotificationFilter } from './notifText'
import { useVisiblePolling } from './useUnreadCount'

export const LIST_ERROR = 'No pudimos cargar tus notificaciones.'
export const MORE_ERROR = 'No pudimos cargar más notificaciones.'
export const MARK_ERROR = 'No pudimos marcar las notificaciones como leídas. Intenta de nuevo.'

export type NotificationsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: NotificationView[]; nextCursor: string | null }

export interface Notifications {
  state: NotificationsState
  /**
   * Sin leer de la visita (contadores de los filtros): la foto tomada al abrir, o las nuevas
   * recordadas si son más (llegaron después). `null` si la foto no se pudo consultar.
   */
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

/**
 * Junta páginas sin repetir ids (gana la primera aparición). La notificación agrupada de
 * "¡Vamos!" cambia su `createdAt` con cada "¡Vamos!" nuevo, así que la misma id puede volver en
 * otra página (o repetirse dentro de una).
 */
export function mergeUnique(
  current: readonly NotificationView[],
  incoming: readonly NotificationView[],
): NotificationView[] {
  const seen = new Set<string>()
  return [...current, ...incoming].filter((item) => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

const NO_UNREAD: UnreadCount = { total: 0, byCategory: { partidos: 0, muro: 0, equipo: 0 } }
const NO_FRESH: ReadonlyMap<string, NotificationCategory> = new Map()

function sameCount(a: UnreadCount, b: UnreadCount): boolean {
  return (
    a.total === b.total &&
    a.byCategory.partidos === b.byCategory.partidos &&
    a.byCategory.muro === b.byCategory.muro &&
    a.byCategory.equipo === b.byCategory.equipo
  )
}

/**
 * Contadores coherentes con la lista: nunca menos que las "Nuevas" recordadas de cada categoría
 * (una notificación que llega con la lista abierta suma aunque la foto sea anterior).
 */
export function visitUnread(
  snapshot: UnreadCount | null,
  fresh: ReadonlyMap<string, NotificationCategory>,
): UnreadCount | null {
  if (snapshot === null) return null
  const known = { partidos: 0, muro: 0, equipo: 0 }
  for (const category of fresh.values()) if (category in known) known[category] += 1
  const byCategory = {
    partidos: Math.max(snapshot.byCategory.partidos, known.partidos),
    muro: Math.max(snapshot.byCategory.muro, known.muro),
    equipo: Math.max(snapshot.byCategory.equipo, known.equipo),
  }
  return { total: Math.max(snapshot.total, byCategory.partidos + byCategory.muro + byCategory.equipo), byCategory }
}

/**
 * SCRUM-196 · Lista de notificaciones paginada por cursor (más nuevas primero), por filtro.
 *
 * AC-7: cada página que se muestra marca como leídas sus notificaciones sin leer
 * (`POST /read { ids }`, en segundo plano y sin bloquear; nunca con `ids` vacío).
 *
 * Regla de la visita: lo que llegó sin leer se recuerda en `fresh` (ids, en memoria de la
 * pantalla) y se sigue entregando con `read: false` durante TODA la visita, aunque al cambiar de
 * filtro o reintentar el servidor ya lo devuelva leído. Así "Nuevas · N", los puntos, los
 * contadores de los filtros (la foto de `unread-count` tomada al abrir, pedida ANTES de marcar)
 * y "Marcar leídas" no se contradicen. "Marcar leídas" vacía ese recuerdo.
 *
 * Lista abierta: `unread-count` se vuelve a pedir cada 60 s y al volver a la pestaña. Si cambió
 * y hay sin leer, se pide otra vez la primera página y se fusiona ARRIBA por id: entra lo nuevo
 * y la agrupada de "¡Vamos!" (que sube de posición con cada "¡Vamos!" y por eso las páginas
 * siguientes se la saltan) no se pierde ni se duplica.
 */
export function useNotifications(accessToken: string, filter: NotificationFilter): Notifications {
  const logoutOn401 = useLogoutOn401()
  const [attempt, setAttempt] = useState(0)
  // El token va en la clave: si cambia la sesión sin salir de la pantalla, nada de la anterior
  // (lista, foto del contador ni nuevas recordadas) se sigue mostrando.
  const key = `${accessToken}|${filter}|${attempt}`
  const [result, setResult] = useState<Result | null>(null)
  const [snapshot, setSnapshot] = useState<{ token: string; value: UnreadCount } | null>(null)
  /** Ids que llegaron sin leer en esta visita (siguen siendo "Nuevas" hasta salir o marcar todas). */
  const [freshState, setFreshState] = useState<{ token: string; ids: ReadonlyMap<string, NotificationCategory> }>(
    () => ({ token: accessToken, ids: new Map() }),
  )
  const fresh = freshState.token === accessToken ? freshState.ids : NO_FRESH
  const unread = snapshot !== null && snapshot.token === accessToken ? snapshot.value : null
  const [pollTick, setPollTick] = useState(0)
  const [refreshTick, setRefreshTick] = useState(0)
  const [loadingMoreKey, setLoadingMoreKey] = useState<string | null>(null)
  const [marking, setMarking] = useState(false)
  const [markError, setMarkError] = useState<string | null>(null)
  const keyRef = useRef(key)
  /** Petición de "Cargar más" en vuelo: se aborta al salir de la pantalla. */
  const moreRef = useRef<AbortController | null>(null)
  const filterRef = useRef(filter)
  /** Último `unread-count` visto; `null` tras marcar (el próximo sondeo con sin leer refresca). */
  const polledRef = useRef<UnreadCount | null>(null)
  /** La foto del contador: las marcas de leído esperan a que termine. */
  const snapshotRef = useRef<Promise<void>>(Promise.resolve())
  /** Token para el que ya se pidió la foto del contador (la primera consulta de cada sesión). */
  const snapshotForRef = useRef<string | null>(null)
  /** Resultado vigente, para decidir fuera de `setResult` si una respuesta se mostró. */
  const resultRef = useRef<Result | null>(null)
  /**
   * Generación de "Marcar leídas": sube al marcar todas. Una respuesta pedida en una generación
   * anterior trae `read` viejo: no puede revivir nuevas ni volver a marcar.
   */
  const generationRef = useRef(0)
  /** Refresco en segundo plano en vuelo: se aborta al marcar todas y al salir. */
  const refreshRef = useRef<AbortController | null>(null)
  useEffect(() => {
    keyRef.current = key
    filterRef.current = filter
  }, [filter, key])
  useEffect(() => {
    resultRef.current = result
  }, [result])
  useEffect(
    () => () => {
      moreRef.current?.abort()
      refreshRef.current?.abort()
    },
    [],
  )

  const poll = useCallback(() => setPollTick((value) => value + 1), [])
  useVisiblePolling(poll)

  useEffect(() => {
    const controller = new AbortController()
    const first = snapshotForRef.current !== accessToken
    if (first) {
      snapshotForRef.current = accessToken
      polledRef.current = null
    }
    const request = getUnreadCount(accessToken, controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        const previous = polledRef.current
        polledRef.current = value
        if (first) {
          setSnapshot({ token: accessToken, value })
        } else if (value.total > 0 && (previous === null || !sameCount(previous, value))) {
          setRefreshTick((tick) => tick + 1)
        }
      })
      .catch(() => {
        // Sin contadores en los filtros (p. ej. 404 con el backend aún sin desplegar).
      })
    if (first) snapshotRef.current = request
    return () => controller.abort()
  }, [accessToken, pollTick])

  /**
   * Marca como leídas las sin leer de una página QUE SE ESTÁ MOSTRANDO: quien llama solo la usa
   * después de aplicar la página a la lista vigente (lista lista, filtro vigente, petición no
   * superada). Nunca para una respuesta descartada.
   */
  const markVisible = useCallback(
    (items: readonly NotificationView[]) => {
      const ids = [...new Set(items.filter((item) => !item.read).map((item) => item.id))]
      // Sin nuevas no se llama: `ids: []` no marca nada en el backend y sin `ids` marcaría todas.
      if (ids.length === 0) return
      setFreshState((prev) => {
        const next = new Map(prev.token === accessToken ? prev.ids : NO_FRESH)
        for (const item of items) if (!item.read) next.set(item.id, item.category)
        return { token: accessToken, ids: next }
      })
      void snapshotRef.current
        .then(() => markNotificationsRead(accessToken, ids))
        .then(() => {
          // El contador del servidor bajó por esta marca: no sirve para comparar el próximo sondeo.
          polledRef.current = null
        })
        .catch(() => {
          // Si falla, siguen sin leer y se vuelve a intentar en la próxima visita.
        })
    },
    [accessToken],
  )

  useEffect(() => {
    const controller = new AbortController()
    const category = filter === 'all' ? undefined : filter
    const generation = generationRef.current
    listNotifications(accessToken, { category, limit: NOTIFICATIONS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return
        // Pedida antes de "Marcar leídas": lo que trae como sin leer ya está leído en el servidor.
        const stale = generationRef.current !== generation
        const items = stale ? page.items.map((item) => ({ ...item, read: true })) : page.items
        setResult({ key, error: null, items: mergeUnique([], items), nextCursor: page.nextCursor, moreError: null })
        markVisible(items)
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

  useEffect(() => {
    if (refreshTick === 0) return undefined
    const controller = new AbortController()
    refreshRef.current?.abort()
    refreshRef.current = controller
    const requested = keyRef.current
    const generation = generationRef.current
    const category = filterRef.current === 'all' ? undefined : filterRef.current
    listNotifications(accessToken, { category, limit: NOTIFICATIONS_PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || generationRef.current !== generation) return
        // Solo se aplica (y solo entonces se marca) sobre la lista que se está mostrando: lista
        // lista, del filtro vigente y de la misma petición. Con la lista en error, cargando otro
        // filtro o ya reemplazada, la respuesta se descarta entera: nada se marca sin verse.
        const shown = resultRef.current
        if (keyRef.current !== requested || shown === null || shown.key !== requested || shown.error !== null) return
        // Arriba lo recién pedido (gana su versión); debajo, lo ya cargado que no vino. El cursor
        // de "Cargar más" no cambia.
        const merged: Result = { ...shown, items: mergeUnique(page.items, shown.items) }
        resultRef.current = merged
        setResult(merged)
        markVisible(page.items)
      })
      .catch(() => {
        // El refresco es en segundo plano: si falla, la lista queda como estaba.
      })
    return () => controller.abort()
  }, [accessToken, markVisible, refreshTick])

  const current = result !== null && result.key === key ? result : null
  const state: NotificationsState =
    current === null
      ? { status: 'loading' }
      : current.error !== null
        ? { status: 'error', message: current.error }
        : {
            status: 'ready',
            // Lo que llegó sin leer en esta visita sigue sin leer en pantalla.
            items: current.items.map((item) => (item.read && fresh.has(item.id) ? { ...item, read: false } : item)),
            nextCursor: current.nextCursor,
          }
  const loadingMore = loadingMoreKey === key
  const nextCursor = current?.error === null ? current.nextCursor : null

  const retry = useCallback(() => setAttempt((value) => value + 1), [])

  const loadMore = useCallback(() => {
    if (nextCursor === null || loadingMore) return
    const requested = key
    const category = filter === 'all' ? undefined : filter
    const controller = new AbortController()
    moreRef.current?.abort()
    moreRef.current = controller
    const generation = generationRef.current
    setLoadingMoreKey(requested)
    setResult((prev) => (prev === null ? prev : { ...prev, moreError: null }))
    listNotifications(accessToken, { category, limit: NOTIFICATIONS_PAGE_SIZE, cursor: nextCursor }, controller.signal)
      .then((page) => {
        // Página que llega tras salir de la pantalla o cambiar de filtro: ni se muestra ni se marca.
        const shown = resultRef.current
        if (controller.signal.aborted || keyRef.current !== requested || shown === null || shown.key !== requested) return
        const items = generationRef.current !== generation ? page.items.map((item) => ({ ...item, read: true })) : page.items
        const merged: Result = { ...shown, items: mergeUnique(shown.items, items), nextCursor: page.nextCursor }
        resultRef.current = merged
        setResult(merged)
        markVisible(items)
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || keyRef.current !== requested || logoutOn401(error)) return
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
      // Cualquier respuesta pedida antes de este punto trae la versión vieja (sin leer): el
      // refresco en vuelo se aborta y lo que llegue de una generación anterior no revive nuevas
      // ni vuelve a marcar. Si marcar falla, nada cambia.
      generationRef.current += 1
      refreshRef.current?.abort()
      setResult((prev) => (prev === null ? prev : { ...prev, items: prev.items.map((item) => ({ ...item, read: true })) }))
      setFreshState({ token: accessToken, ids: new Map() })
      setSnapshot((prev) => (prev === null ? prev : { ...prev, value: NO_UNREAD }))
      polledRef.current = null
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
    unread: visitUnread(unread, fresh),
    loadingMore,
    moreError: current?.moreError ?? null,
    marking,
    markError,
    retry,
    loadMore,
    markAll,
  }
}
