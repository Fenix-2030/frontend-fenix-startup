import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { ROUTES, matchDetailPath, matchResultPath, newMatchPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { AsistenciaLink } from '../features/asistencia/AsistenciaLink'
import { resultCartelData } from '../features/cartel/cartelData'
import { CargarResultado } from '../features/cierre/CargarResultado'
import { EsperandoRival } from '../features/cierre/EsperandoRival'
import { MarcadoresDistintos } from '../features/cierre/MarcadoresDistintos'
import { ResultadoConfirmado } from '../features/cierre/ResultadoConfirmado'
import type { HeadToHeadState } from '../features/cierre/ResultadoConfirmado'
import {
  PUBLICAR_EN_MURO_HABILITADO,
  closureTeams,
  contactCaptain,
  disputeShareText,
  matchClosure,
  reportSentence,
  scoreSentence,
  submitFailure,
  waitingShareText,
} from '../features/cierre/cierre'
import type { ClosureTeams } from '../features/cierre/cierre'
import { rematchNotCaptainText } from '../features/desafios/lanzar'
import { useResultCartel } from '../features/cierre/useResultCartel'
import { venueComuna, versusDay } from '../features/desafios/versusText'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { getHeadToHead, getMatch, putMatchResult } from '../services/matches'
import { listTeams } from '../services/teams'
import type { MatchClosure as Closure, MatchDetail, MatchReport } from '../services/matches'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/cierre/cierre.css'

type PageState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; match: MatchDetail }

const LOAD_ERROR = 'No pudimos cargar el partido. Intenta de nuevo en unos minutos.'

/** Equipos que capitanea quien mira: `null` mientras carga o si no se pudo saber. */
type Captaincy = { status: 'loading' } | { status: 'unknown' } | { status: 'ready'; ids: ReadonlySet<string> }

/**
 * SCRUM-199 (code-review de SCRUM-198) · Enlace de la revancha (o de "Proponer otra fecha"):
 * siempre desde el equipo que jugó ese partido. Si quien mira no lo capitanea no hay enlace y se
 * explica; si no se pudo saber, se ofrece y /partidos/nuevo vuelve a comprobarlo.
 */
function rematchLink(
  teams: ClosureTeams,
  venueId: string,
  captaincy: Captaincy,
): { link: { to: string; state: unknown } | null; note: string | null } {
  const { mine, other } = teams
  if (mine === null || other === null) return { link: null, note: null }
  if (captaincy.status === 'loading') return { link: null, note: null }
  if (captaincy.status === 'ready' && !captaincy.ids.has(mine.id)) {
    return { link: null, note: rematchNotCaptainText(mine.name) }
  }
  return {
    link: {
      to: newMatchPath(mine.id, venueId),
      state: {
        rival: { id: other.id, name: other.name, sport: other.sport, logoUrl: other.logoUrl },
        rematchFrom: { teamId: mine.id, teamName: mine.name },
      },
    },
    note: null,
  }
}

/**
 * SCRUM-199 · "Publicar en el muro": solo capitanes actuales de uno de los dos equipos (el BE
 * responde 403 NOT_MATCH_CAPTAIN a los jugadores). Si no se pudo saber, se muestra y el muro
 * maneja el 403 con su mensaje.
 */
function canPublishResult(teams: ClosureTeams, captaincy: Captaincy): boolean {
  if (!PUBLICAR_EN_MURO_HABILITADO || captaincy.status === 'loading') return false
  return captaincy.status === 'unknown' || captaincy.ids.has(teams.home.id) || captaincy.ids.has(teams.away.id)
}

/** Lo que se anuncia (aria-live) tras enviar un reporte, según el estado en que quedó el cierre. */
function announcementFor(closure: Closure, teams: ClosureTeams): string {
  switch (closure.status) {
    case 'PLAYED':
      return closure.result ? `Resultado confirmado: ${scoreSentence(teams, closure.result)}.` : 'Resultado confirmado.'
    case 'NOT_PLAYED':
      return 'El partido quedó cerrado como no jugado.'
    case 'DISPUTED':
      return 'Los marcadores no coinciden. El partido queda en disputa.'
    default:
      return closure.myReport
        ? `Resultado enviado: ${reportSentence(teams, closure.myReport)}. Falta que el otro capitán lo confirme.`
        : 'Resultado enviado.'
  }
}

/**
 * /partidos/:matchId/resultado — cierre del partido (SCRUM-198, SPEC SCRUM-192 fila 3): cargar el
 * resultado, esperar al rival, resultado confirmado (cartel y revancha) y marcadores distintos.
 * La vista sale de `closure.status`; sin `closure` (API previa a SCRUM-197, partido sin confirmar o
 * sin terminar) solo se explica que todavía no hay resultado que cargar.
 */
export function MatchClosure() {
  const { matchId } = useParams<{ matchId: string }>()
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<PageState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmNotPlayed, setConfirmNotPlayed] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const [h2h, setH2h] = useState<(HeadToHeadState & { key: string }) | null>(null)
  const [captaincy, setCaptaincy] = useState<Captaincy>({ status: 'loading' })
  const titleRef = useRef<HTMLHeadingElement>(null)
  const backgroundRef = useRef<HTMLDivElement>(null)

  // AC-6: tras cada paso el foco va al título de la vista nueva.
  const [focusTitle, setFocusTitle] = useState(0)
  useEffect(() => {
    if (focusTitle > 0) {
      titleRef.current?.focus()
    }
  }, [focusTitle])

  // Fondo `inert` mientras hay un diálogo (mismo patrón que el detalle del partido).
  useLayoutEffect(() => {
    const background = backgroundRef.current
    if (!confirmNotPlayed || background === null) {
      return undefined
    }
    background.setAttribute('inert', '')
    return () => background.removeAttribute('inert')
  }, [confirmNotPlayed])

  useEffect(() => {
    if (accessToken === null || matchId === undefined) {
      return undefined
    }
    const controller = new AbortController()
    getMatch(accessToken, matchId, controller.signal)
      .then((match) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', match })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
          setState({ status: 'not-found' })
          return
        }
        setState({ status: 'error', message: errorMessage(error, LOAD_ERROR) })
      })
    return () => controller.abort()
  }, [accessToken, matchId, reloadKey, logoutOn401])

  const match = state.status === 'ready' ? state.match : null
  const closure = match === null ? null : matchClosure(match)
  const teams = match === null ? null : closureTeams(match)
  const result = closure !== null && closure.status === 'PLAYED' ? closure.result : null
  const cartel = useResultCartel(match !== null && result !== null ? resultCartelData(match, result) : null)

  // Revancha: solo se ofrece desde el equipo propio de ese partido si lo capitaneo (cerrado).
  const closed = closure !== null && (closure.status === 'PLAYED' || closure.status === 'NOT_PLAYED')
  useEffect(() => {
    if (accessToken === null || !closed) {
      return undefined
    }
    const controller = new AbortController()
    listTeams(accessToken, controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return
        const ids = new Set(list.filter((team) => team.myRole === 'capitan').map((team) => team.id))
        setCaptaincy({ status: 'ready', ids })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) return
        setCaptaincy({ status: 'unknown' })
      })
    return () => controller.abort()
  }, [accessToken, closed, logoutOn401])

  // Cara a cara: solo con el resultado confirmado.
  const h2hKey = result !== null && teams !== null ? `${teams.home.id}|${teams.away.id}` : null
  useEffect(() => {
    if (accessToken === null || h2hKey === null) {
      return undefined
    }
    const [teamA, teamB] = h2hKey.split('|')
    const controller = new AbortController()
    getHeadToHead(accessToken, teamA, teamB, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setH2h({ key: h2hKey, status: 'ready', data })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || logoutOn401(error)) {
          return
        }
        setH2h({ key: h2hKey, status: 'error' })
      })
    return () => controller.abort()
  }, [accessToken, h2hKey, logoutOn401])

  if (accessToken === null || matchId === undefined) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const id = matchId

  async function submit(report: MatchReport): Promise<void> {
    if (busy || match === null || teams === null) {
      return
    }
    setBusy(true)
    setNotice(null)
    setAnnouncement('')
    try {
      const next = matchClosure({ closure: await putMatchResult(token, id, report) })
      if (next === null) {
        // Respuesta sin un cierre legible: se relee el partido antes que inventar un estado.
        setReloadKey((key) => key + 1)
      } else {
        setState({ status: 'ready', match: { ...match, closure: next } })
        setAnnouncement(announcementFor(next, teams))
      }
      setEditing(false)
      setFocusTitle((value) => value + 1)
    } catch (error) {
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        setState({ status: 'not-found' })
        return
      }
      const failure = submitFailure(error)
      setNotice(failure.message)
      if (failure.refetch) {
        // El estado real cambió: se sale de la corrección y se relee.
        setEditing(false)
        setReloadKey((key) => key + 1)
      }
    } finally {
      setConfirmNotPlayed(false)
      setBusy(false)
    }
  }

  function toggleEdit(next: boolean): void {
    setNotice(null)
    setEditing(next)
    setFocusTitle((value) => value + 1)
  }

  /** Web Share o WhatsApp con el texto prearmado y el enlace a esta pantalla. */
  function contact(text: string): void {
    setAnnouncement('')
    void contactCaptain(text, `${window.location.origin}${matchResultPath(id)}`).then((outcome) => {
      setAnnouncement(outcome === 'cancelled' ? 'No se envió el aviso.' : outcome === 'shared' ? 'Aviso compartido.' : 'Abrimos WhatsApp con el mensaje listo.')
    })
  }

  const backLink = (
    <Link to={ROUTES.matches} className="pzr-back">
      <span aria-hidden="true">←</span> Partidos
    </Link>
  )

  if (state.status === 'loading') {
    return (
      <main className="pz-app pzc pzr">
        <div className="pzr-wrap">
          {backLink}
          <div className="pzr-skeleton" aria-hidden="true">
            <div className="pzr-skeleton__line" />
            <div className="pzr-skeleton__block" />
          </div>
          <p role="status" aria-label="Cargando partido" className="pzc-sr">
            Cargando partido
          </p>
        </div>
      </main>
    )
  }

  if (state.status === 'not-found' || state.status === 'error') {
    const notFound = state.status === 'not-found'
    return (
      <main className="pz-app pzc pzr">
        <div className="pzr-wrap">
          {backLink}
          <div role="alert">
            <h1 className="pzr-title">{notFound ? 'No encontramos este partido' : 'No pudimos cargar el partido'}</h1>
            {notFound ? null : <p className="pzr-lead">{state.message}</p>}
          </div>
          <div className="pzr-actions">
            {notFound ? (
              <Link to={ROUTES.matches} className="pzr-btn pzr-btn--primary">
                Ver mis desafíos
              </Link>
            ) : (
              <button
                type="button"
                className="pzr-btn pzr-btn--primary"
                onClick={() => {
                  setState({ status: 'loading' })
                  setReloadKey((key) => key + 1)
                }}
              >
                Reintentar
              </button>
            )}
          </div>
        </div>
      </main>
    )
  }

  const shown = state.match
  const alert = notice ? (
    <div role="alert" className="pzr-alert">
      <p>{notice}</p>
    </div>
  ) : null

  let view: ReactNode
  if (closure === null || teams === null) {
    view = (
      <>
        <h1 ref={titleRef} tabIndex={-1} className="pzr-title">
          Todavía no hay resultado que cargar
        </h1>
        <p className="pzr-lead">Podrás cargarlo cuando el partido esté confirmado y haya terminado.</p>
        {alert}
        <div className="pzr-actions">
          <Link to={matchDetailPath(shown.id)} className="pzr-btn pzr-btn--primary">
            Ver el partido
          </Link>
        </div>
      </>
    )
  } else if (closure.status === 'PLAYED' && closure.result !== null) {
    const rematch = rematchLink(teams, shown.venue.id, captaincy)
    view = (
      <>
        {alert}
        <ResultadoConfirmado
          key="played"
          matchId={shown.id}
          teams={teams}
          result={closure.result}
          eyebrow={`Amistoso · ${versusDay(shown.startAt)}`}
          venue={shown.venue.name}
          venueSub={`${venueComuna(shown.venue)} · ${SPORT_LABELS[shown.sport] ?? shown.sport}`}
          headToHead={h2h !== null && h2h.key === h2hKey ? h2h : { status: 'loading' }}
          cartel={cartel}
          rematch={rematch.link}
          rematchNote={rematch.note}
          canPublish={canPublishResult(teams, captaincy)}
          titleRef={titleRef}
        />
      </>
    )
  } else if (closure.status === 'NOT_PLAYED') {
    const again = rematchLink(teams, shown.venue.id, captaincy)
    view = (
      <>
        <h1 ref={titleRef} tabIndex={-1} className="pzr-title">
          El partido no se jugó
        </h1>
        <p className="pzr-lead">
          Los dos capitanes avisaron que {teams.home.name} vs {teams.away.name} no se jugó. No cuenta para el historial.
        </p>
        {alert}
        {again.note ? <p className="pzr-lead">{again.note}</p> : null}
        <div className="pzr-actions">
          {again.link !== null ? (
            <Link to={again.link.to} state={again.link.state} className="pzr-btn pzr-btn--primary">
              Proponer otra fecha
            </Link>
          ) : null}
          <Link to={ROUTES.matches} className="pzr-btn">
            Ver mis desafíos
          </Link>
        </div>
      </>
    )
  } else if (closure.status === 'WAITING_RIVAL' && closure.myReport !== null && !editing) {
    const report = closure.myReport
    view = (
      <>
        {alert}
        <EsperandoRival
          key="waiting"
          teams={teams}
          report={report}
          titleRef={titleRef}
          onNotify={() => contact(waitingShareText(teams, report))}
          onEdit={() => toggleEdit(true)}
        />
      </>
    )
  } else if (closure.status === 'DISPUTED' && closure.myReport !== null && closure.rivalReport !== null && !editing) {
    const mine = closure.myReport
    const rival = closure.rivalReport
    view = (
      <>
        {alert}
        <MarcadoresDistintos
          key="disputed"
          teams={teams}
          mine={mine}
          rival={rival}
          busy={busy}
          titleRef={titleRef}
          onAccept={() => void submit(rival)}
          onEdit={() => toggleEdit(true)}
          onContact={() => contact(disputeShareText(teams, mine, rival))}
        />
      </>
    )
  } else {
    const mine = closure.myReport
    view = (
      <>
        {alert}
        <CargarResultado
          key={editing ? 'edit' : 'load'}
          teams={teams}
          subtitle={`${versusDay(shown.startAt)} · ${shown.venue.name}`}
          unit={shown.sport === 'futbol' ? 'gol' : 'punto'}
          initial={editing && mine !== null && !mine.notPlayed ? { home: mine.home, away: mine.away } : null}
          editing={editing}
          rivalReported={closure.status === 'WAITING_ME'}
          busy={busy}
          titleRef={titleRef}
          onSubmit={(report) => void submit(report)}
          onNotPlayed={() => setConfirmNotPlayed(true)}
          onCancel={editing ? () => toggleEdit(false) : undefined}
        />
      </>
    )
  }

  return (
    <main className="pz-app pzc pzr">
      <div ref={backgroundRef} className="pzr-wrap">
        {backLink}
        {view}
        {/* SCRUM-229 (AC6): tras cargar o confirmar el resultado, acceso a "¿Quiénes llegaron?". */}
        {closure !== null && !editing && ['WAITING_RIVAL', 'DISPUTED', 'PLAYED'].includes(closure.status) ? (
          <AsistenciaLink matchId={shown.id} />
        ) : null}
        <p role="status" aria-live="polite" className="pzc-sr">
          {announcement}
        </p>
      </div>

      {confirmNotPlayed ? (
        <ConfirmModal
          title="¿El partido no se jugó?"
          message="Queda cerrado como no jugado cuando el otro capitán avise lo mismo. Mientras tanto puedes corregirlo."
          confirmLabel="No se jugó"
          cancelLabel="Volver"
          busy={busy}
          onConfirm={() => void submit({ notPlayed: true })}
          onCancel={() => setConfirmNotPlayed(false)}
          returnFocusFallbackRef={titleRef}
        />
      ) : null}
    </main>
  )
}
