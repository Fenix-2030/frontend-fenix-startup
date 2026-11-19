import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { matchDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import {
  NOT_AVAILABLE_TEXT,
  PRIVACY_TEXT,
  hasChanges,
  initialMarks,
  liveCounts,
  loadFailure,
  marksPayload,
  matchLine,
  parseAttendance,
  playerInitials,
  readOnlyMark,
  roleLabel,
  saveFailure,
  teamChoices,
  LOAD_ERROR,
} from '../features/asistencia/asistencia'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { getAttendance, putAttendance } from '../services/attendance'
import type { Attendance } from '../services/attendance'
import { getMatch } from '../services/matches'
import type { MatchDetail } from '../services/matches'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/cierre/cierre.css'
import '../features/asistencia/asistencia.css'

type AttendanceState =
  | { status: 'loading' }
  | { status: 'ready'; data: Attendance }
  | { status: 'not-available' }
  | { status: 'team-required' }
  | { status: 'error'; message: string; notFound: boolean }

type MatchState = { status: 'loading' } | { status: 'ready'; match: MatchDetail } | { status: 'error' }

/**
 * /partidos/:matchId/asistencia — "¿Quiénes llegaron?" (SCRUM-229, SPEC gestión deportiva
 * "Asistencia", CONTRATO §5). El capitán marca con casillas reales y guarda (único botón azul); un
 * jugador ve la lista en solo lectura. El partido se lee aparte solo para el encabezado y para
 * elegir equipo si el usuario está en los dos: si esa lectura falla, la lista igual se muestra.
 */
export function MatchAttendance() {
  const { matchId } = useParams<{ matchId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const teamId = searchParams.get('teamId')
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<AttendanceState>({ status: 'loading' })
  const [matchState, setMatchState] = useState<MatchState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [marks, setMarks] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [focusTitle, setFocusTitle] = useState(0)

  useEffect(() => {
    if (focusTitle > 0) titleRef.current?.focus()
  }, [focusTitle])

  // Encabezado (resultado) y equipos: opcional, no bloquea la lista.
  useEffect(() => {
    if (accessToken === null || matchId === undefined) return undefined
    const controller = new AbortController()
    getMatch(accessToken, matchId, controller.signal)
      .then((match) => {
        if (!controller.signal.aborted) setMatchState({ status: 'ready', match })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        setMatchState({ status: 'error' })
      })
    return () => controller.abort()
  }, [accessToken, matchId, reloadKey, logoutOn401])

  useEffect(() => {
    if (accessToken === null || matchId === undefined) return undefined
    const controller = new AbortController()
    getAttendance(accessToken, matchId, teamId, controller.signal)
      .then((raw) => {
        if (controller.signal.aborted) return
        const data = parseAttendance(raw)
        if (data === null) {
          setState({ status: 'error', message: LOAD_ERROR, notFound: false })
          return
        }
        setMarks(initialMarks(data.players))
        setState({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        const failure = loadFailure(error)
        if (failure.kind === 'error') setState({ status: 'error', message: failure.message, notFound: failure.notFound })
        else setState({ status: failure.kind })
      })
    return () => controller.abort()
  }, [accessToken, matchId, teamId, reloadKey, logoutOn401])

  if (accessToken === null || matchId === undefined) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const id = matchId
  const match = matchState.status === 'ready' ? matchState.match : null
  const line = matchLine(match)

  function reload(): void {
    setState({ status: 'loading' })
    setNotice(null)
    setReloadKey((key) => key + 1)
  }

  function chooseTeam(next: string): void {
    setNotice(null)
    setState({ status: 'loading' })
    setSearchParams({ teamId: next }, { replace: true })
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy || state.status !== 'ready') return
    const data = state.data
    setBusy(true)
    setNotice(null)
    setAnnouncement('')
    try {
      const next = parseAttendance(await putAttendance(token, id, marksPayload(data.players, marks), teamId))
      if (next === null) {
        // Respuesta ilegible: se relee antes que inventar lo guardado.
        setReloadKey((key) => key + 1)
      } else {
        setMarks(initialMarks(next.players))
        setState({ status: 'ready', data: next })
      }
      setAnnouncement('Asistencia guardada.')
    } catch (error) {
      if (logoutOn401(error)) return
      const failure = saveFailure(error)
      if (failure.kind === 'notice') {
        setNotice(failure.message)
        if (failure.refetch) setReloadKey((key) => key + 1)
      } else {
        setState({ status: failure.kind })
        setFocusTitle((value) => value + 1)
      }
    } finally {
      setBusy(false)
    }
  }

  const header = (
    <div className="pza-head">
      <Link to={matchDetailPath(id)} className="pza-back" aria-label="Volver al partido">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      <div className="pza-head__text">
        <p className="pza-eyebrow">Después del partido</p>
        {line ? <p className="pza-line">{line}</p> : null}
      </div>
    </div>
  )

  const title = (
    <h1 ref={titleRef} tabIndex={-1} className="pza-title">
      ¿Quiénes <span className="pza-title__accent">llegaron?</span>
    </h1>
  )

  let body: ReactNode
  if (state.status === 'loading') {
    body = (
      <>
        {title}
        <div className="pzr-skeleton" aria-hidden="true">
          <div className="pzr-skeleton__line" />
          <div className="pzr-skeleton__block" />
        </div>
        <p role="status" className="pzc-sr">
          Cargando asistencia
        </p>
      </>
    )
  } else if (state.status === 'not-available') {
    // AC5 · 409 ATTENDANCE_NOT_AVAILABLE: mensaje claro y vuelta al partido.
    body = (
      <>
        {title}
        <div role="alert" className="pza-panel">
          <p className="pza-panel__strong">Todavía no se puede marcar la asistencia</p>
          <p>{NOT_AVAILABLE_TEXT}</p>
        </div>
        <div className="pzr-actions">
          <Link to={matchDetailPath(id)} className="pza-btn pza-btn--primary">
            Volver al partido
          </Link>
        </div>
      </>
    )
  } else if (state.status === 'team-required') {
    const choices = teamChoices(match)
    body = (
      <>
        {title}
        <p className="pza-lead">Estás en los dos equipos de este partido. ¿De cuál quieres ver la asistencia?</p>
        {choices.length > 0 ? (
          <div className="pza-choices" role="group" aria-label="Elige tu equipo">
            {choices.map((team) => (
              <button key={team.id} type="button" className="pza-btn" onClick={() => chooseTeam(team.id)}>
                {team.name}
              </button>
            ))}
          </div>
        ) : matchState.status === 'loading' ? (
          <p role="status" className="pza-lead">
            Cargando equipos…
          </p>
        ) : (
          <>
            <div role="alert" className="pza-panel">
              <p>No pudimos cargar los equipos del partido.</p>
            </div>
            <div className="pzr-actions">
              <button type="button" className="pza-btn pza-btn--primary" onClick={reload}>
                Reintentar
              </button>
            </div>
          </>
        )}
      </>
    )
  } else if (state.status === 'error') {
    body = (
      <>
        {title}
        <div role="alert" className="pza-panel">
          <p className="pza-panel__strong">{state.notFound ? 'No encontramos la asistencia' : 'No pudimos cargar la asistencia'}</p>
          <p>{state.message}</p>
        </div>
        <div className="pzr-actions">
          <button type="button" className="pza-btn pza-btn--primary" onClick={reload}>
            Reintentar
          </button>
          <Link to={matchDetailPath(id)} className="pza-btn">
            Volver al partido
          </Link>
        </div>
      </>
    )
  } else {
    const data = state.data
    const counts = data.canEdit ? liveCounts(data.players, marks) : data.counts
    const pending = data.canEdit && hasChanges(data, marks)
    body = (
      <>
        {title}
        <div className="pza-counts" aria-live="polite">
          <p className="pza-count">
            <span className="pza-count__value">{counts.attended}</span> {counts.attended === 1 ? 'llegó' : 'llegaron'}
          </p>
          <p className="pza-count">
            <span className="pza-count__value">{counts.missed}</span> {counts.missed === 1 ? 'faltó' : 'faltaron'}
          </p>
        </div>
        <p className="pza-privacy">{PRIVACY_TEXT}</p>
        {notice ? (
          <div role="alert" className="pzr-alert">
            <p>{notice}</p>
          </div>
        ) : null}

        {data.players.length === 0 ? (
          <div className="pza-panel">
            <p className="pza-panel__strong">Todavía no hay jugadores en la lista</p>
            <p>Cuando tu equipo tenga jugadores o convocatoria, aparecerán aquí.</p>
          </div>
        ) : data.canEdit ? (
          <form className="pza-form" onSubmit={(event) => void save(event)} aria-label="Asistencia del partido">
            <ul className="pza-list">
              {data.players.map((player) => {
                const role = roleLabel(player.role)
                const inputId = `pza-${player.userId}`
                return (
                  <li key={player.userId} className="pza-row">
                    <span className="pza-ficha" aria-hidden="true">
                      {playerInitials(player.name)}
                    </span>
                    <span className="pza-name">
                      {player.name}
                      {role ? <span className="pza-role">{role}</span> : null}
                    </span>
                    <label className="pza-check" htmlFor={inputId}>
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={marks[player.userId] === true}
                        onChange={(event) => {
                          const checked = event.currentTarget.checked
                          setMarks((current) => ({ ...current, [player.userId]: checked }))
                        }}
                      />
                      <span className="pzc-sr">{player.name}:</span> Llegó
                    </label>
                  </li>
                )
              })}
            </ul>
            <p className="pza-note">
              {data.saved ? (pending ? 'Tienes cambios sin guardar.' : 'Guardada. Puedes corregirla cuando quieras.') : 'Aún no se guarda. Quien quede sin marcar cuenta como que faltó.'}
            </p>
            <div className="pzr-actions">
              <button type="submit" className="pza-btn pza-btn--primary" aria-disabled={busy || undefined}>
                {busy ? 'Guardando…' : 'Guardar asistencia'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <ul className="pza-list" aria-label="Asistencia del partido">
              {data.players.map((player) => {
                const role = roleLabel(player.role)
                return (
                  <li key={player.userId} className="pza-row">
                    <span className="pza-ficha" aria-hidden="true">
                      {playerInitials(player.name)}
                    </span>
                    <span className="pza-name">
                      {player.name}
                      {role ? <span className="pza-role">{role}</span> : null}
                    </span>
                    <span className="pza-mark" data-mark={player.attended === null ? 'none' : String(player.attended)}>
                      {readOnlyMark(player.attended)}
                    </span>
                  </li>
                )
              })}
            </ul>
            <p className="pza-note">{data.saved ? 'La marca tu capitán.' : 'Tu capitán todavía no la marca.'}</p>
          </>
        )}
      </>
    )
  }

  return (
    <main className="pz-app pzc pzr pza">
      <div className="pzr-wrap">
        {header}
        {body}
        <p role="status" aria-live="polite" className="pzc-sr">
          {announcement}
        </p>
      </div>
    </main>
  )
}
