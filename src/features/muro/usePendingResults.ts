import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { listMatches } from '../../services/matches'
import type { MatchSummary } from '../../services/matches'
import { pendingResults } from './resultado'
import type { PendingResults } from './resultado'

/** Tope del contrato de /api/matches. */
const PENDING_LIMIT = 50

/**
 * Partidos terminados sin cerrar donde el usuario es capitán (`GET /api/matches?pendingResult=true`,
 * CONTRATO SCRUM-192 §3) que piden acción. Si falla o el backend no manda `closure`, `null`: la
 * tarjeta no aparece y el muro sigue igual. Un 401 cierra la sesión. `skip`: partidos que el
 * usuario ocultó en esta sesión (SCRUM-205).
 */
export function usePendingResults(
  accessToken: string,
  skip?: (matchId: string) => boolean,
): PendingResults | null {
  const logoutOn401 = useLogoutOn401()
  const [matches, setMatches] = useState<readonly MatchSummary[]>([])

  useEffect(() => {
    const controller = new AbortController()
    listMatches(accessToken, { pendingResult: true, limit: PENDING_LIMIT }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setMatches(Array.isArray(data?.matches) ? data.matches : [])
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401])

  return pendingResults(matches, skip)
}
