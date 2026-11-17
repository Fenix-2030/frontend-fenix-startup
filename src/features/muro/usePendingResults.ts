import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { listMatches } from '../../services/matches'
import type { MatchSummary } from '../../services/matches'
import { pendingResults } from './resultado'
import type { PendingResults } from './resultado'

/** Tope del contrato de /api/matches. */
const PENDING_LIMIT = 50

/**
 * SCRUM-205 · Cuánto espera el Muro la respuesta antes de pintar lo que va debajo de la tarjeta.
 * Pasado este tiempo deja de esperar (un backend lento no deja el Muro en blanco) y, si la tarjeta
 * llega después, aparece igual.
 */
export const PENDING_WAIT_MS = 1000

export interface PendingResultsState {
  /** El partido sin resultado más antiguo y cuántos más hay, o `null` si no hay. */
  pending: PendingResults | null
  /**
   * `true` cuando ya se sabe si la tarjeta va (llegó la respuesta, falló o pasó `PENDING_WAIT_MS`).
   * El Muro pinta lo que va debajo de la tarjeta recién entonces, para que no lo empuje (CLS).
   */
  settled: boolean
}

/**
 * Partidos terminados sin cerrar donde el usuario es capitán (`GET /api/matches?pendingResult=true`,
 * CONTRATO SCRUM-192 §3) que piden acción. Si falla o el backend no manda `closure`, `pending` es
 * `null`: la tarjeta no aparece y el muro sigue igual. Un 401 cierra la sesión.
 */
export function usePendingResults(accessToken: string): PendingResultsState {
  const logoutOn401 = useLogoutOn401()
  const [matches, setMatches] = useState<readonly MatchSummary[]>([])
  const [settled, setSettled] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => setSettled(true), PENDING_WAIT_MS)
    listMatches(accessToken, { pendingResult: true, limit: PENDING_LIMIT }, controller.signal)
      .then((data) => {
        // En el mismo render: la tarjeta y lo que va debajo aparecen juntos.
        if (!controller.signal.aborted) {
          setMatches(Array.isArray(data?.matches) ? data.matches : [])
          setSettled(true)
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSettled(true)
          logoutOn401(error)
        }
      })
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [accessToken, logoutOn401])

  return { pending: pendingResults(matches), settled }
}
