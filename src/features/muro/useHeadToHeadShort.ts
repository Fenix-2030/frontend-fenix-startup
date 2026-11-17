import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { getHeadToHead } from '../../services/matches'
import { headToHeadShort } from './resultado'

/**
 * Cara a cara de los dos equipos (`GET /api/matches/head-to-head`) en texto corto, o `null`
 * mientras carga, si falla (403, 404, red) o si no hay partidos jugados: en todos esos casos la
 * línea simplemente no lo muestra. Sin `accessToken` no se pide.
 */
export function useHeadToHeadShort(accessToken: string | null, teamA: string, teamB: string): string | null {
  const logoutOn401 = useLogoutOn401()
  const key = `${teamA}|${teamB}`
  const [loaded, setLoaded] = useState<{ key: string; text: string | null } | null>(null)

  useEffect(() => {
    if (accessToken === null || teamA === '' || teamB === '') return undefined
    const controller = new AbortController()
    getHeadToHead(accessToken, teamA, teamB, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setLoaded({ key: `${teamA}|${teamB}`, text: headToHeadShort(data) })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, teamA, teamB, logoutOn401])

  return loaded !== null && loaded.key === key ? loaded.text : null
}
