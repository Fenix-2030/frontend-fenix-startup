import { useCallback, useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { listMatches } from '../../services/matches'
import type { MatchSummary } from '../../services/matches'
import type { Role } from '../../services/teams'
import { involvesTeam, upcomingTeamMatches } from './panel'
import { fetchMyCallup } from './teamCallup'
import type { MyCallup } from './teamCallup'
import { fetchMyAvailability, fetchTeamAvailability } from './teamAvailability'
import type { MyAvailability, TeamAvailability } from './teamAvailability'

/** Tope del contrato de GET /api/matches (1..50). */
const MATCHES_LIMIT = 50

export type Loadable<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T }

export interface TeamMatches {
  upcoming: MatchSummary[]
  /** El equipo tiene al menos un partido (cualquier estado, pasado o futuro). */
  hasAny: boolean
}

export interface TeamPanelData {
  matches: Loadable<TeamMatches>
  retryMatches: () => void
  /** Solo capitán. `null` = falló, 404 o forma inesperada: el bloque no se muestra. */
  teamAvailability: Loadable<TeamAvailability | null>
  /** Solo jugador. */
  myAvailability: Loadable<MyAvailability | null>
  /** Solo jugador: convocatoria de su próximo partido (`null` si no responde). */
  callup: Loadable<MyCallup | null>
}

/**
 * SCRUM-230 · Datos secundarios del detalle de equipo, cada uno con su estado: si uno falla, el
 * resto de la pantalla sigue. Partidos para todos; disponibilidad del equipo para el capitán;
 * mi disponibilidad y la convocatoria del próximo partido para el jugador. Un 401 cierra sesión.
 */
export function useTeamPanelData(accessToken: string, teamId: string, role: Role | null): TeamPanelData {
  const logoutOn401 = useLogoutOn401()
  const [matches, setMatches] = useState<Loadable<TeamMatches>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [teamAvailability, setTeamAvailability] = useState<Loadable<TeamAvailability | null>>({ status: 'loading' })
  const [myAvailability, setMyAvailability] = useState<Loadable<MyAvailability | null>>({ status: 'loading' })
  // Convocatoria guardada junto al partido al que pertenece: si cambia el partido, vuelve a "cargando".
  const [callupEntry, setCallupEntry] = useState<{ matchId: string; value: MyCallup | null } | null>(null)

  useEffect(() => {
    if (role === null) return
    const controller = new AbortController()
    const { signal } = controller
    const now = Date.now()
    Promise.all([
      listMatches(accessToken, { scope: 'all', from: new Date(now).toISOString(), limit: MATCHES_LIMIT }, signal),
      listMatches(accessToken, { scope: 'all', limit: MATCHES_LIMIT }, signal),
    ])
      .then(([future, all]) => {
        if (signal.aborted) return
        const upcoming = upcomingTeamMatches(future.matches, teamId, now)
        const hasAny =
          future.matches.some((match) => involvesTeam(match, teamId)) ||
          all.matches.some((match) => involvesTeam(match, teamId))
        setMatches({ status: 'ready', value: { upcoming, hasAny } })
      })
      .catch((error: unknown) => {
        if (signal.aborted || logoutOn401(error)) return
        setMatches({ status: 'error' })
      })
    return () => controller.abort()
  }, [accessToken, teamId, role, attempt, logoutOn401])

  useEffect(() => {
    if (role !== 'capitan') return
    const controller = new AbortController()
    const { signal } = controller
    fetchTeamAvailability(accessToken, teamId, signal)
      .then((value) => {
        if (!signal.aborted) setTeamAvailability({ status: 'ready', value })
      })
      .catch((error: unknown) => {
        if (signal.aborted || logoutOn401(error)) return
        setTeamAvailability({ status: 'ready', value: null })
      })
    return () => controller.abort()
  }, [accessToken, teamId, role, logoutOn401])

  useEffect(() => {
    if (role !== 'jugador') return
    const controller = new AbortController()
    const { signal } = controller
    fetchMyAvailability(accessToken, signal)
      .then((value) => {
        if (!signal.aborted) setMyAvailability({ status: 'ready', value })
      })
      .catch((error: unknown) => {
        if (signal.aborted || logoutOn401(error)) return
        setMyAvailability({ status: 'ready', value: null })
      })
    return () => controller.abort()
  }, [accessToken, role, logoutOn401])

  const nextMatchId =
    role === 'jugador' && matches.status === 'ready' ? (matches.value.upcoming[0]?.id ?? null) : null

  useEffect(() => {
    if (nextMatchId === null) return
    const controller = new AbortController()
    const { signal } = controller
    fetchMyCallup(accessToken, nextMatchId, teamId, signal)
      .then((value) => {
        if (!signal.aborted) setCallupEntry({ matchId: nextMatchId, value })
      })
      .catch((error: unknown) => {
        if (signal.aborted || logoutOn401(error)) return
        setCallupEntry({ matchId: nextMatchId, value: null })
      })
    return () => controller.abort()
  }, [accessToken, teamId, nextMatchId, logoutOn401])

  const callup: Loadable<MyCallup | null> =
    nextMatchId !== null && callupEntry?.matchId === nextMatchId
      ? { status: 'ready', value: callupEntry.value }
      : { status: 'loading' }

  const retryMatches = useCallback(() => {
    setMatches({ status: 'loading' })
    setAttempt((value) => value + 1)
  }, [])

  return { matches, retryMatches, teamAvailability, myAvailability, callup }
}
