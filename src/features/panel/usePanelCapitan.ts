import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { getTeamAvailability } from '../../services/availability'
import type { TeamAvailability } from '../../services/availability'
import { listMatches } from '../../services/matches'
import type { MatchSummary } from '../../services/matches'
import type { Loadable } from '../muro/useMuroContext'
import { challengerNames, daysSincePlayed } from './panel'

/** Tope del contrato de `GET /api/matches`. */
const PAGE = 50
/** Desafíos recibidos que se leen para nombrar a los rivales (el total viene aparte). */
const RECEIVED_NAMES = 3

export interface PanelReceived {
  total: number
  names: string[]
}

export interface PanelData {
  availability: Loadable<TeamAvailability>
  /** Desafíos recibidos sin responder (de todos los equipos que capitaneo). */
  received: Loadable<PanelReceived>
  /** Días desde el último partido jugado del equipo; `null` = nunca jugó uno cerrado. */
  sincePlayed: Loadable<number | null>
}

const LOADING: PanelData = {
  availability: { status: 'loading' },
  received: { status: 'loading' },
  sincePlayed: { status: 'loading' },
}

/** Últimos partidos confirmados del usuario: la lista llega por `startAt asc`, así que se pide la última página. */
async function lastConfirmed(accessToken: string, signal: AbortSignal): Promise<MatchSummary[]> {
  const first = await listMatches(accessToken, { scope: 'all', status: 'confirmado', limit: PAGE }, signal)
  if (first.total <= first.matches.length) return first.matches
  const tail = await listMatches(
    accessToken,
    { scope: 'all', status: 'confirmado', limit: PAGE, offset: Math.max(0, first.total - PAGE) },
    signal,
  )
  return tail.matches
}

/**
 * SCRUM-234 · Datos del panel del capitán, en paralelo y una vez por equipo: disponibilidad del
 * equipo (SCRUM-224), desafíos por responder y último partido jugado. Cada uno con su estado: si
 * uno falla, ese bloque no se muestra y el resto sigue. Sin equipo (`teamId` null) no pide nada.
 */
export function usePanelCapitan(accessToken: string, teamId: string | null): PanelData {
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<{ key: string; data: PanelData } | null>(null)
  const key = teamId === null ? null : `${accessToken}|${teamId}`

  useEffect(() => {
    if (teamId === null || key === null) return undefined
    const controller = new AbortController()
    const { signal } = controller
    const patch = (change: Partial<PanelData>) => {
      if (signal.aborted) return
      setState((current) => ({
        key,
        data: { ...(current !== null && current.key === key ? current.data : LOADING), ...change },
      }))
    }
    const failed = (error: unknown): boolean => signal.aborted || logoutOn401(error)

    getTeamAvailability(accessToken, teamId, signal)
      .then((value) => patch({ availability: { status: 'ready', value } }))
      .catch((error: unknown) => {
        if (!failed(error)) patch({ availability: { status: 'error' } })
      })
    listMatches(accessToken, { scope: 'received', status: 'propuesto', limit: RECEIVED_NAMES }, signal)
      .then((data) =>
        patch({ received: { status: 'ready', value: { total: data.total, names: challengerNames(data.matches) } } }),
      )
      .catch((error: unknown) => {
        if (!failed(error)) patch({ received: { status: 'error' } })
      })
    lastConfirmed(accessToken, signal)
      .then((matches) => patch({ sincePlayed: { status: 'ready', value: daysSincePlayed(matches, teamId) } }))
      .catch((error: unknown) => {
        if (!failed(error)) patch({ sincePlayed: { status: 'error' } })
      })
    return () => controller.abort()
  }, [accessToken, teamId, key, logoutOn401])

  return state !== null && state.key === key ? state.data : LOADING
}
