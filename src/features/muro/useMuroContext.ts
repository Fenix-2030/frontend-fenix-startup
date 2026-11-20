import { useCallback, useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { listMatches } from '../../services/matches'
import type { MatchSummary } from '../../services/matches'
import { listTeams } from '../../services/teams'
import type { TeamSummary } from '../../services/teams'
import { getMe } from '../../services/users'
import type { Me } from '../../services/users'

/** Tope del contrato de /api/matches: la lista llega por `startAt asc` y, con `from`, solo trae los que empiezan desde ahora. */
const MATCHES_LIMIT = 50

export type Loadable<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T }

export interface MuroContext {
  /** Nombre y comunas del usuario (saludo y destinos "Comuna: …"). */
  me: Loadable<Me>
  /** Equipos no archivados (destinos "Equipo: …"). */
  teams: Loadable<TeamSummary[]>
  /** Partidos del usuario (próximo partido y "Adjuntar partido"). */
  matches: Loadable<MatchSummary[]>
  /** Reintenta lo que falló (perfil y equipos). */
  retry: () => void
}

/**
 * SCRUM-172 · Datos del usuario que necesita el muro, en paralelo y una vez por montaje:
 * GET /users/me, GET /teams (excluye archivados) y GET /matches. Cada uno con su estado: si
 * falla uno, el resto de la pantalla sigue funcionando. Un 401 cierra la sesión.
 */
export function useMuroContext(accessToken: string): MuroContext {
  const logoutOn401 = useLogoutOn401()
  const [me, setMe] = useState<Loadable<Me>>({ status: 'loading' })
  const [teams, setTeams] = useState<Loadable<TeamSummary[]>>({ status: 'loading' })
  const [matches, setMatches] = useState<Loadable<MatchSummary[]>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const onError = (set: (value: { status: 'error' }) => void) => (error: unknown) => {
      if (signal.aborted || logoutOn401(error)) return
      set({ status: 'error' })
    }
    getMe(accessToken, signal)
      .then((value) => {
        if (!signal.aborted) setMe({ status: 'ready', value })
      })
      .catch(onError(setMe))
    listTeams(accessToken, signal)
      .then((value) => {
        if (!signal.aborted) setTeams({ status: 'ready', value })
      })
      .catch(onError(setTeams))
    // SCRUM-180: el filtro de futuros lo hace la base (`from`), no el cliente: con más de 50
    // partidos pasados el límite ya no deja afuera a los próximos.
    listMatches(accessToken, { scope: 'all', from: new Date().toISOString(), limit: MATCHES_LIMIT }, signal)
      .then((data) => {
        if (!signal.aborted) setMatches({ status: 'ready', value: data.matches })
      })
      .catch(onError(setMatches))
    return () => controller.abort()
  }, [accessToken, attempt, logoutOn401])

  const retry = useCallback(() => {
    setMe((current) => (current.status === 'error' ? { status: 'loading' } : current))
    setTeams((current) => (current.status === 'error' ? { status: 'loading' } : current))
    setMatches((current) => (current.status === 'error' ? { status: 'loading' } : current))
    setAttempt((value) => value + 1)
  }, [])

  return { me, teams, matches, retry }
}
