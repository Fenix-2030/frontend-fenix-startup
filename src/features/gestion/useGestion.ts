import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { getTeamAvailability } from '../../services/availability'
import type { TeamAvailability } from '../../services/availability'
import { getHeadToHead, listMatches } from '../../services/matches'
import type { HeadToHead, MatchSummary } from '../../services/matches'
import { getTeam } from '../../services/teams'
import type { TeamDetail } from '../../services/teams'

/** Tope del contrato de `GET /api/matches`. */
const RECEIVED_LIMIT = 50

/**
 * SCRUM-236 · Disponibilidad semanal del equipo que desafía (SCRUM-224). `null` mientras carga, si
 * falla o sin equipo: en esos casos el flujo se pinta sin conteos (vista normal).
 */
export function useTeamAvailability(accessToken: string | null, teamId: string | null): TeamAvailability | null {
  return useTeamAvailabilityState(accessToken, teamId).value
}

/** Un dato de gestión y si su lectura ya terminó (con dato o sin él). */
export interface Settled<T> {
  value: T | null
  /** `true` cuando ya no hay nada que esperar: llegó, falló o no había qué pedir. */
  settled: boolean
}

/**
 * SCRUM-240 · La disponibilidad con su estado de carga: la página única de escritorio espera a que
 * esté resuelta antes de pintar las secciones que cambian de alto con ella.
 */
export function useTeamAvailabilityState(accessToken: string | null, teamId: string | null): Settled<TeamAvailability> {
  const logoutOn401 = useLogoutOn401()
  const [loaded, setLoaded] = useState<{ key: string; value: TeamAvailability | null } | null>(null)
  const key = accessToken !== null && teamId !== null ? `${accessToken}|${teamId}` : null

  useEffect(() => {
    if (accessToken === null || teamId === null || key === null) return undefined
    const controller = new AbortController()
    getTeamAvailability(accessToken, teamId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoaded({ key, value })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        logoutOn401(error)
        setLoaded({ key, value: null })
      })
    return () => controller.abort()
  }, [accessToken, teamId, key, logoutOn401])

  const current = loaded !== null && loaded.key === key ? loaded : null
  return { value: current?.value ?? null, settled: key === null || current !== null }
}

/**
 * SCRUM-235 · Desafíos que me mandaron y sigo sin responder (una sola petición por pantalla), para
 * avisar "Ya te desafió" al elegir a ese rival. Vacío mientras carga o si falla.
 */
export function useReceivedChallenges(accessToken: string | null): MatchSummary[] {
  const logoutOn401 = useLogoutOn401()
  const [loaded, setLoaded] = useState<{ key: string; matches: MatchSummary[] } | null>(null)

  useEffect(() => {
    if (accessToken === null) return undefined
    const controller = new AbortController()
    listMatches(accessToken, { scope: 'received', status: 'propuesto', limit: RECEIVED_LIMIT }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setLoaded({ key: accessToken, matches: data.matches })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401])

  return loaded !== null && loaded.key === accessToken ? loaded.matches : EMPTY
}

const EMPTY: MatchSummary[] = []

/**
 * SCRUM-235 · Historial entre mi equipo (A) y el rival elegido (`GET /api/matches/head-to-head`).
 * `null` mientras carga, si falla o sin rival: la ficha simplemente no muestra el historial.
 */
export function useHeadToHead(accessToken: string | null, teamId: string | null, rivalId: string | null): HeadToHead | null {
  const logoutOn401 = useLogoutOn401()
  const [loaded, setLoaded] = useState<{ key: string; value: HeadToHead } | null>(null)
  const key = accessToken !== null && teamId !== null && rivalId !== null ? `${teamId}|${rivalId}` : null

  useEffect(() => {
    if (accessToken === null || teamId === null || rivalId === null || key === null) return undefined
    const controller = new AbortController()
    getHeadToHead(accessToken, teamId, rivalId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoaded({ key, value })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) logoutOn401(error)
      })
    return () => controller.abort()
  }, [accessToken, teamId, rivalId, key, logoutOn401])

  return loaded !== null && loaded.key === key ? loaded.value : null
}

/**
 * SCRUM-237 · Plantel del equipo que desafía (`GET /api/teams/:teamId`), para armar la convocatoria
 * antes de enviar. `null` mientras carga, si falla o sin equipo: el flujo sigue sin ese paso.
 */
export function useRoster(accessToken: string | null, teamId: string | null): TeamDetail | null {
  return useRosterState(accessToken, teamId).value
}

/** SCRUM-240 · El plantel con su estado de carga (ver {@link useTeamAvailabilityState}). */
export function useRosterState(accessToken: string | null, teamId: string | null): Settled<TeamDetail> {
  const logoutOn401 = useLogoutOn401()
  const [loaded, setLoaded] = useState<{ key: string; value: TeamDetail | null } | null>(null)
  const key = accessToken !== null && teamId !== null ? `${accessToken}|${teamId}` : null

  useEffect(() => {
    if (accessToken === null || teamId === null || key === null) return undefined
    const controller = new AbortController()
    getTeam(accessToken, teamId, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setLoaded({ key, value })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        logoutOn401(error)
        setLoaded({ key, value: null })
      })
    return () => controller.abort()
  }, [accessToken, teamId, key, logoutOn401])

  const current = loaded !== null && loaded.key === key ? loaded : null
  return { value: current?.value ?? null, settled: key === null || current !== null }
}
