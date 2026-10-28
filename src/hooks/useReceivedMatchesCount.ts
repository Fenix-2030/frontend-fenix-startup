import { useEffect, useState } from 'react'
import { listMatches } from '../services/matches'

/**
 * Cantidad de propuestas recibidas pendientes de respuesta
 * (`GET /api/matches?scope=received&status=propuesto&limit=1` → `total`).
 * `null` mientras carga, sin sesión o si falla: en ese caso no se muestra badge.
 */
export function useReceivedMatchesCount(accessToken: string | null): number | null {
  const [count, setCount] = useState<{ token: string; total: number } | null>(null)

  useEffect(() => {
    if (accessToken === null) {
      return undefined
    }
    const controller = new AbortController()
    listMatches(accessToken, { scope: 'received', status: 'propuesto', limit: 1 }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setCount({ token: accessToken, total: data.total })
        }
      })
      .catch(() => {
        // Sin badge ante cualquier fallo (incluido un 401: el resto de la pantalla lo maneja).
      })
    return () => controller.abort()
  }, [accessToken])

  return count !== null && count.token === accessToken ? count.total : null
}
