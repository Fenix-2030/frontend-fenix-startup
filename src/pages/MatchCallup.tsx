import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { matchDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { VistaCapitan } from '../features/convocatoria/VistaCapitan'
import { VistaJugador } from '../features/convocatoria/VistaJugador'
import {
  LOAD_ERROR,
  PROPOSED_TEXT,
  callupFailure,
  draftFrom,
  draftSelection,
  isDirty,
  isTeamRequired,
  perPlayerFee,
  placePlayer,
  venuePerHour,
} from '../features/convocatoria/convocatoria'
import type { CallupDraft, Placement } from '../features/convocatoria/convocatoria'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { getCallup, respondCallup, saveCallup } from '../services/callup'
import type { Callup, CallupResponse } from '../services/callup'
import { getMatch } from '../services/matches'
import type { MatchDetail } from '../services/matches'
import { getVenue } from '../services/venues'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/convocatoria/convocatoria.css'

type MatchState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; match: MatchDetail }

type CallupState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'team-required' }
  | { status: 'ready'; callup: Callup }

const MATCH_ERROR = 'No pudimos cargar el partido. Intenta de nuevo en unos minutos.'

/**
 * Vista de capitán: `canEdit` o, con la convocatoria cerrada, `notConvened` presente (el backend
 * de SCRUM-226 manda `canEdit: false` si está cerrada, pero `notConvened` solo va al capitán). Así el
 * capitán ve sus secciones en solo lectura en vez de la vista del jugador.
 */
function isCaptainView(callup: Callup): boolean {
  return callup.canEdit || (callup.closed && callup.notConvened !== null)
}

/** Copia las respuestas de `next` al borrador sin tocar los roles que el capitán aún no guarda. */
function withResponses(draft: CallupDraft, next: Callup): CallupDraft {
  const responses = new Map(next.players.map((player) => [player.userId, player.response]))
  return {
    ...draft,
    players: draft.players.map((player) =>
      responses.has(player.userId) ? { ...player, response: responses.get(player.userId) ?? null } : player,
    ),
  }
}

/**
 * /partidos/:matchId/convocatoria (SCRUM-227, CONTRATO §4): el capitán arma titulares y banca
 * (`canEdit`) y el jugador responde "Voy" o "No puedo". Si quien mira está en los dos equipos, el
 * BE pide `teamId` (400 `TEAM_REQUIRED`) y aquí se ofrece elegir el equipo. Si la convocatoria no
 * carga (p. ej. 404 de un backend sin SCRUM-226), error con "Reintentar"; el detalle del partido
 * no depende de esta pantalla.
 */
export function MatchCallup() {
  const { matchId } = useParams<{ matchId: string }>()
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [matchState, setMatchState] = useState<MatchState>({ status: 'loading' })
  const [callupState, setCallupState] = useState<CallupState>({ status: 'loading' })
  const [draft, setDraft] = useState<CallupDraft | null>(null)
  const [teamId, setTeamId] = useState<string | null>(null)
  const [matchReload, setMatchReload] = useState(0)
  const [callupReload, setCallupReload] = useState(0)
  const [perHour, setPerHour] = useState<number | null>(null)
  const [busy, setBusy] = useState<'save' | 'respond' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (accessToken === null || matchId === undefined) return undefined
    const controller = new AbortController()
    getMatch(accessToken, matchId, controller.signal)
      .then((match) => {
        if (!controller.signal.aborted) setMatchState({ status: 'ready', match })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
          setMatchState({ status: 'not-found' })
          return
        }
        setMatchState({ status: 'error', message: errorMessage(error, MATCH_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, matchId, matchReload, logoutOn401])

  useEffect(() => {
    if (accessToken === null || matchId === undefined) return undefined
    const controller = new AbortController()
    getCallup(accessToken, matchId, teamId, controller.signal)
      .then((callup) => {
        if (controller.signal.aborted) return
        setCallupState({ status: 'ready', callup })
        setDraft(draftFrom(callup))
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        if (isTeamRequired(error)) {
          setCallupState({ status: 'team-required' })
          return
        }
        setCallupState({ status: 'error', message: errorMessage(error, LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, matchId, teamId, callupReload, logoutOn401])

  // Cuota: solo si la cancha tiene precio (CONTRATO §2). Si la cancha no carga, no se muestra.
  const venueId = matchState.status === 'ready' ? matchState.match.venue.id : null
  useEffect(() => {
    if (accessToken === null || venueId === null) return undefined
    const controller = new AbortController()
    getVenue(venueId, accessToken, controller.signal)
      .then((venue) => {
        if (!controller.signal.aborted) setPerHour(venuePerHour(venue))
      })
      .catch(() => {
        if (!controller.signal.aborted) setPerHour(null)
      })
    return () => controller.abort()
  }, [accessToken, venueId])

  if (accessToken === null || matchId === undefined) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const id = matchId

  function reloadCallup(): void {
    setCallupState({ status: 'loading' })
    setCallupReload((key) => key + 1)
  }

  function handleFailure(error: unknown, current: Callup): void {
    if (logoutOn401(error)) return
    const failure = callupFailure(error)
    if (failure.teamRequired) {
      setCallupState({ status: 'team-required' })
      return
    }
    setNotice(failure.message)
    if (failure.closed) {
      setCallupState({ status: 'ready', callup: { ...current, closed: true } })
    }
    if (failure.refetch) {
      setCallupReload((key) => key + 1)
    }
  }

  async function save(current: Callup, list: CallupDraft): Promise<void> {
    setBusy('save')
    setNotice(null)
    setAnnouncement('')
    try {
      const next = await saveCallup(token, id, draftSelection(list), teamId)
      setCallupState({ status: 'ready', callup: next })
      setDraft(draftFrom(next))
      const proposed = matchState.status === 'ready' && matchState.match.status === 'propuesto'
      setAnnouncement(proposed ? `Convocatoria guardada. ${PROPOSED_TEXT}` : 'Convocatoria guardada.')
    } catch (error) {
      handleFailure(error, current)
    } finally {
      setBusy(null)
    }
  }

  async function respond(current: Callup, response: CallupResponse): Promise<void> {
    setBusy('respond')
    setNotice(null)
    setAnnouncement('')
    try {
      const next = await respondCallup(token, id, response, teamId)
      setCallupState({ status: 'ready', callup: next })
      setDraft((list) => (list === null ? draftFrom(next) : withResponses(list, next)))
      setAnnouncement(response === 'voy' ? 'Listo: vas al partido.' : 'Listo: avisamos a tu capitán que no puedes.')
    } catch (error) {
      handleFailure(error, current)
    } finally {
      setBusy(null)
    }
  }

  const backLink = (
    <Link to={matchDetailPath(id)} className="pzcv-back">
      <span aria-hidden="true">←</span> Partido
    </Link>
  )

  function shell(content: ReactNode) {
    return (
      <main className="pz-app pzc pzcv">
        <div className="pzcv-wrap">
          {backLink}
          {content}
          <p role="status" aria-live="polite" className="pzc-sr">
            {announcement}
          </p>
        </div>
      </main>
    )
  }

  if (matchState.status === 'loading' || (matchState.status === 'ready' && callupState.status === 'loading')) {
    return shell(
      <>
        <div className="pzcv-skeleton" aria-hidden="true">
          <div className="pzcv-skeleton__line" />
          <div className="pzcv-skeleton__block" />
        </div>
        <p role="status" aria-label="Cargando convocatoria" className="pzc-sr">
          Cargando convocatoria
        </p>
      </>,
    )
  }

  if (matchState.status === 'not-found') {
    return shell(
      <div role="alert">
        <h1 className="pzcv-title">No encontramos este partido</h1>
        <p className="pzcv-lead">Puede que no exista o que no seas parte de ninguno de los dos equipos.</p>
      </div>,
    )
  }

  if (matchState.status === 'error' || callupState.status === 'error') {
    const message = matchState.status === 'error' ? matchState.message : callupState.status === 'error' ? callupState.message : LOAD_ERROR
    return shell(
      <>
        <div role="alert">
          <h1 className="pzcv-title">No pudimos cargar la convocatoria</h1>
          <p className="pzcv-lead">{message}</p>
        </div>
        <div className="pzcv-actions">
          <button
            type="button"
            className="pzcv-btn pzcv-btn--primary"
            onClick={() => {
              if (matchState.status === 'error') {
                setMatchState({ status: 'loading' })
                setMatchReload((key) => key + 1)
              }
              reloadCallup()
            }}
          >
            Reintentar
          </button>
        </div>
      </>,
    )
  }

  const match = matchState.match

  if (callupState.status === 'team-required') {
    return shell(
      <>
        <h1 className="pzcv-title">¿Con qué equipo?</h1>
        <p className="pzcv-lead">Estás en los dos equipos de este partido y cada uno tiene su propia convocatoria.</p>
        <div className="pzcv-actions__pair pzcv-section">
          {match.teams.map((team) => (
            <button
              key={team.id}
              type="button"
              className="pzcv-btn"
              onClick={() => {
                setTeamId(team.id)
                reloadCallup()
              }}
            >
              Ver la de {team.name}
            </button>
          ))}
        </div>
        <div className="pzcv-spacer" />
      </>,
    )
  }

  if (callupState.status !== 'ready') return null // ya cubierto por la carga; defensivo para el tipo.
  const callup = callupState.callup
  const list = draft ?? draftFrom(callup)
  const alert = notice ? (
    <div role="alert" className="pzcv-alert">
      <p>{notice}</p>
    </div>
  ) : null
  const otherTeam = teamId !== null ? match.teams.find((team) => team.id !== teamId) : undefined
  const switchTeam = otherTeam ? (
    <button
      type="button"
      className="pzcv-back pzcv-link"
      onClick={() => {
        setNotice(null)
        setTeamId(otherTeam.id)
        reloadCallup()
      }}
    >
      Ver la convocatoria de {otherTeam.name}
    </button>
  ) : null

  return shell(
    <>
      {switchTeam}
      {isCaptainView(callup) ? (
        <VistaCapitan
          match={match}
          callup={callup}
          draft={list}
          dirty={isDirty(list, callup)}
          busy={busy !== null}
          saving={busy === 'save'}
          alert={alert}
          titleRef={titleRef}
          onPlace={(userId: string, target: Placement) => setDraft(placePlayer(list, userId, target))}
          onSave={() => void save(callup, list)}
          onRespond={(response) => void respond(callup, response)}
        />
      ) : (
        <VistaJugador
          match={match}
          callup={callup}
          fee={perPlayerFee(perHour, match.startAt, match.endAt, callup.players.length)}
          busy={busy !== null}
          alert={alert}
          titleRef={titleRef}
          onRespond={(response) => void respond(callup, response)}
        />
      )}
    </>,
  )
}
