import { useCallback, useEffect, useState } from 'react'
import { getUnreadCount } from '../../services/notifications'
import type { UnreadCount } from '../../services/notifications'

/** Sin websockets (contrato §2): el contador se vuelve a pedir cada 60 s. */
export const UNREAD_POLL_MS = 60_000

export interface UnreadCountState {
  /** `null` mientras carga o si la consulta falla: la campana se muestra sin contador. */
  count: UnreadCount | null
  refresh: () => void
}

/**
 * SCRUM-196 · Sin leer del usuario: se consulta al cargar, al volver a la pestaña y cada 60 s
 * (con la pestaña oculta no se consulta). Cualquier fallo —incluido un 404 mientras el backend
 * de SCRUM-195 no esté desplegado— deja la campana sin contador y no rompe la pantalla.
 */
export function useUnreadCount(accessToken: string): UnreadCountState {
  const [tick, setTick] = useState(0)
  const [result, setResult] = useState<{ token: string; value: UnreadCount | null } | null>(null)
  const refresh = useCallback(() => setTick((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    getUnreadCount(accessToken, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setResult({ token: accessToken, value })
      })
      .catch(() => {
        // Sin contador ante cualquier fallo (un 401 lo maneja el resto de la pantalla).
        if (!controller.signal.aborted) setResult({ token: accessToken, value: null })
      })
    return () => controller.abort()
  }, [accessToken, tick])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const timer = window.setInterval(onVisible, UNREAD_POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  return { count: result !== null && result.token === accessToken ? result.value : null, refresh }
}
