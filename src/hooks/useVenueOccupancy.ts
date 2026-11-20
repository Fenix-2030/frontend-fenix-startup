import { useCallback, useEffect, useState } from 'react'
import { getVenueOccupancy } from '../services/venues'
import { OCCUPANCY_DAYS } from '../utils/matchSlots'
import type { OccupancyBlock } from '../utils/matchSlots'
import { useLogoutOn401 } from './useLogoutOn401'

export type VenueOccupancyState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; blocks: OccupancyBlock[] }

interface Request {
  key: string
  result: VenueOccupancyState
}

/**
 * Ocupación de una cancha para un día en Chile (SCRUM-63): una petición por cambio
 * de cancha/día (`days=2`, cancelable) y otra solo al llamar `reload` (Reintentar o
 * 409 al enviar). Sin cancha o sin día queda `idle`.
 */
export function useVenueOccupancy(
  accessToken: string | null,
  venueId: string | null,
  dayKey: string,
): { state: VenueOccupancyState; reload: () => void } {
  const logoutOn401 = useLogoutOn401()
  const [reloadKey, setReloadKey] = useState(0)
  const [request, setRequest] = useState<Request | null>(null)
  const enabled = accessToken !== null && venueId !== null && dayKey !== ''
  const key = enabled ? `${venueId}|${dayKey}|${reloadKey}` : ''

  useEffect(() => {
    if (!enabled || accessToken === null || venueId === null) {
      return undefined
    }
    const controller = new AbortController()
    getVenueOccupancy(accessToken, venueId, { from: dayKey, days: OCCUPANCY_DAYS }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRequest({ key, result: { status: 'ready', blocks: data.blocks } })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setRequest({ key, result: { status: 'error' } })
      })
    return () => controller.abort()
  }, [enabled, accessToken, venueId, dayKey, key, logoutOn401])

  const reload = useCallback(() => setReloadKey((value) => value + 1), [])

  // Derivado: mientras la respuesta guardada no sea de la clave actual, se está cargando.
  let state: VenueOccupancyState
  if (!enabled) {
    state = { status: 'idle' }
  } else if (request === null || request.key !== key) {
    state = { status: 'loading' }
  } else {
    state = request.result
  }
  return { state, reload }
}
