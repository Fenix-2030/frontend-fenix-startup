import { useEffect, useState } from 'react'
import { useLogoutOn401 } from '../../hooks/useLogoutOn401'
import { getMatch } from '../../services/matches'
import type { MatchDetail } from '../../services/matches'
import { closureTeams, matchClosure } from '../cierre/cierre'
import type { AttachedResult } from './Composer'
import { PUBLISH_RESULT_ERRORS, resultLoadMessage } from './resultado'

/** Parámetro del muro con el partido a publicar (`/muro?resultado=<matchId>`). */
export const RESULT_PARAM = 'resultado'

export type ResultToPublish =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: AttachedResult }

/** Partido jugado → la forma de `match` de una publicación con resultado (CONTRATO §4). */
export function attachedResult(match: MatchDetail): AttachedResult | null {
  const closure = matchClosure(match)
  const teams = closureTeams(match)
  if (closure === null || closure.status !== 'PLAYED' || closure.result === null || teams === null) return null
  return {
    match: {
      id: match.id,
      home: { teamId: teams.home.id, name: teams.home.name },
      away: { teamId: teams.away.id, name: teams.away.name },
      result: closure.result,
      playedAt: match.startAt,
      venueName: match.venue.name,
    },
    teamId: teams.mine?.id ?? null,
  }
}

function stateFor(match: MatchDetail): ResultToPublish {
  const value = attachedResult(match)
  return value === null ? { status: 'error', message: PUBLISH_RESULT_ERRORS.notPlayed } : { status: 'ready', value }
}

/**
 * SCRUM-199 · Lee el partido que llega desde "Publicar en el muro" para la vista previa del
 * composer. Si no está jugado (sin `closure` PLAYED) o no se puede leer, devuelve el error para
 * mostrarlo sin bloquear el muro.
 */
export function useResultToPublish(accessToken: string, matchId: string | null): ResultToPublish {
  const logoutOn401 = useLogoutOn401()
  const [loaded, setLoaded] = useState<{ id: string; state: ResultToPublish } | null>(null)

  useEffect(() => {
    if (matchId === null) return undefined
    const controller = new AbortController()
    getMatch(accessToken, matchId, controller.signal)
      .then((match) => {
        if (!controller.signal.aborted) setLoaded({ id: matchId, state: stateFor(match) })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !logoutOn401(error)) {
          setLoaded({ id: matchId, state: { status: 'error', message: resultLoadMessage(error) } })
        }
      })
    return () => controller.abort()
  }, [accessToken, matchId, logoutOn401])

  if (matchId === null) return { status: 'idle' }
  return loaded !== null && loaded.id === matchId ? loaded.state : { status: 'loading' }
}
