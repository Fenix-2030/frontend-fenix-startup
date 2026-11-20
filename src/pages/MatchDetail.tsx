import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { track } from '../analytics/events'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { MATCH_STATUS_LABELS } from '../constants/matches'
import { ROUTES, matchCallupPath, venueDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { AsistenciaLink } from '../features/asistencia/AsistenciaLink'
import { attendanceAvailable } from '../features/asistencia/asistencia'
import { CartelPanel } from '../features/cartel/CartelPanel'
import { cartelData } from '../features/cartel/cartelData'
import { EstadoCierre } from '../features/cierre/EstadoCierre'
import { CLOSURE_LABELS, closureTeams, matchClosure } from '../features/cierre/cierre'
import { VersusScene } from '../features/desafios/VersusScene'
import type { VersusOutcome } from '../features/desafios/VersusScene'
import { markRevealSeen, wasRevealSeen } from '../features/desafios/revealMemory'
import {
  conflictCopy,
  isExpiredProposal,
  venueComuna,
  versusDay,
  versusDuration,
  versusHour,
  versusSummary,
} from '../features/desafios/versusText'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { acceptMatch, cancelMatch, getMatch, rejectMatch } from '../services/matches'
import type { MatchDetail as MatchDetailData, MatchTeam } from '../services/matches'
import { errorMessage } from '../utils/errors'
import {
  LATE_CANCELLATION_WARNING,
  actionErrorNeedsRefetch,
  cancellationLabel,
  cancellationWhen,
  isConflictError,
  isLateCancellation,
} from '../utils/matchCancellation'
import { formatTimeRange } from '../utils/matchSchedule'
import { matchSides } from '../utils/matchTeams'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/versus.css'

type DetailState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; match: MatchDetailData }

type Action = 'accept' | 'reject' | 'cancel'

/** Aviso tras una acción fallida; `conflict` = 409 (el estado real cambió y se relee). */
interface Notice {
  message: string
  conflict: boolean
}

export const MATCH_NOT_FOUND_MESSAGE = 'No encontramos este partido'
const LOAD_ERROR = 'No pudimos cargar el partido. Intenta de nuevo en unos minutos.'
const ACTION_ERROR = 'No pudimos completar la acción. Intenta de nuevo.'
const INBOX_LABEL = 'Ver mis desafíos'

/** Revelación completa (SPEC §3): choque 900 ms + datos 300 ms con retardo de 900 ms. */
export const REVEAL_MS = 1200

/** La revelación es para el capitán rival que abre un desafío pendiente y vigente. */
function revealApplies(match: MatchDetailData): boolean {
  const { rival } = matchSides(match.teams)
  return (
    match.status === 'propuesto' &&
    !isExpiredProposal(match) &&
    rival !== undefined &&
    (match.viewer.canAccept || match.viewer.canReject)
  )
}

/** Vista optimista mientras viaja aceptar/rechazar (SPEC §1 "Responder": < 100 ms). */
function optimisticView(match: MatchDetailData, action: 'accept' | 'reject'): MatchDetailData {
  return {
    ...match,
    status: action === 'accept' ? 'confirmado' : 'rechazado',
    viewer: { ...match.viewer, canAccept: false, canReject: false, canCancel: false },
  }
}

interface Headline {
  title: string
  lead?: string
}

/** Título y bajada de la decisión según el estado (SPEC §2 y §4). */
function headlineFor(
  match: MatchDetailData,
  proponente: MatchTeam | undefined,
  rival: MatchTeam | undefined,
  conflict: boolean,
): Headline {
  const proponenteName = proponente?.name ?? 'El equipo que propuso'
  const { viewer } = match
  if (match.status === 'confirmado') {
    // SCRUM-198: con cierre (partido terminado) el título dice en qué quedó, no "¡Se juega!".
    const closure = matchClosure(match)
    if (closure !== null && !conflict) {
      if (closure.status === 'PLAYED') return { title: 'Partido jugado' }
      if (closure.status === 'NOT_PLAYED') return { title: 'El partido no se jugó' }
      return { title: 'El partido ya terminó' }
    }
    return { title: conflict ? 'Este desafío ya fue aceptado' : '¡Se juega!' }
  }
  if (match.status === 'rechazado') {
    return {
      title: conflict ? 'Este desafío ya fue rechazado' : 'Será en otra',
      lead: viewer.myTeamSide === 'rival' ? `${proponenteName} lo verá en su bandeja de Fénix.` : undefined,
    }
  }
  if (match.status === 'cancelado') {
    // El BE registra `cancellation` en todo DELETE (retiro de un propuesto o cancelación de un
    // confirmado) sin el estado de origen: el texto es neutro y vale para ambos casos.
    const { cancellation } = match
    if (cancellation === null) {
      return { title: 'Partido cancelado' }
    }
    if (cancellation.byTeamSide === 'proponente' && viewer.isOwner) {
      return { title: 'Cancelaste este desafío' }
    }
    if (cancellation.byTeamSide === viewer.myTeamSide) {
      return { title: 'Tu equipo canceló el desafío' }
    }
    const side = cancellation.byTeamSide === 'proponente' ? proponente : rival
    return { title: `${side?.name ?? 'El otro equipo'} canceló el desafío` }
  }
  if (rival === undefined) {
    return { title: 'A este desafío le falta el rival', lead: 'No se puede responder.' }
  }
  if (isExpiredProposal(match)) {
    return { title: 'La fecha ya pasó' }
  }
  if (viewer.canAccept || viewer.canReject) {
    return {
      title: 'Te desafiaron',
      lead: 'Si aceptas, el partido queda confirmado para los dos equipos. Si lo rechazas, no se puede deshacer.',
    }
  }
  if (viewer.myTeamSide === 'rival') {
    return { title: 'Tu capitán decide', lead: 'Solo el capitán puede aceptar o rechazar el desafío.' }
  }
  return { title: 'Esperando respuesta', lead: `${rival.name} lo recibe en su bandeja de Fénix y lo acepta o lo rechaza.` }
}

/** Vista tras el 204 de DELETE (sin body): como la registrará el BE (SCRUM-19), sin acciones. */
function cancelledView(match: MatchDetailData): MatchDetailData {
  return {
    ...match,
    status: 'cancelado',
    cancellation: {
      byTeamSide: match.viewer.isOwner ? 'proponente' : 'rival',
      at: new Date().toISOString(),
      late: isLateCancellation(match),
    },
    viewer: { ...match.viewer, canAccept: false, canReject: false, canCancel: false },
  }
}

function sceneOutcome(match: MatchDetailData, hasRival: boolean): VersusOutcome {
  if (match.status === 'confirmado') {
    return 'confirmed'
  }
  return match.status === 'propuesto' && hasRival && !isExpiredProposal(match) ? 'pending' : 'quiet'
}

/**
 * /partidos/:matchId — detalle del desafío en la dirección A "Pizarra" (SCRUM-126): revelación
 * versus, respuesta optimista (¡Se juega! / Será en otra), retirar y cancelar (SCRUM-63).
 */
export function MatchDetail() {
  const { matchId } = useParams<{ matchId: string }>()
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const fullMotion = useMotionMode() === '3d'
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [confirm, setConfirm] = useState<'reject' | 'cancel' | null>(null)
  const [busy, setBusy] = useState<Action | null>(null)
  const [optimistic, setOptimistic] = useState<'accept' | 'reject' | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // Partido cuya revelación se está jugando (null = estado final).
  const [revealFor, setRevealFor] = useState<string | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const skipRef = useRef<HTMLButtonElement>(null)
  // Revelaciones ya jugadas en este montaje (por si `localStorage` no está disponible).
  const revealedRef = useRef(new Set<string>())
  // Fondo de las confirmaciones: `inert` mientras hay un diálogo (SPEC §7). En fase de layout
  // para que se quite antes de que el Modal devuelva el foco a su disparador.
  const backgroundRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const background = backgroundRef.current
    if (confirm === null || background === null) {
      return undefined
    }
    background.setAttribute('inert', '')
    return () => background.removeAttribute('inert')
  }, [confirm])
  // Pedido de foco al título cuando desaparece el control usado (Saltar, Aceptar, Rechazar…).
  const [focusTitle, setFocusTitle] = useState(0)
  useEffect(() => {
    if (focusTitle > 0) {
      titleRef.current?.focus()
    }
  }, [focusTitle])

  // Movimiento reducido o pantalla baja (en vivo): la revelación salta al estado final.
  if (revealFor !== null && !fullMotion) {
    setRevealFor(null)
  }
  const revealing = revealFor !== null && revealFor === matchId

  useEffect(() => {
    if (!revealing) {
      return undefined
    }
    const timer = window.setTimeout(() => {
      if (document.activeElement === skipRef.current) {
        setFocusTitle((value) => value + 1)
      }
      setRevealFor(null)
    }, REVEAL_MS)
    return () => window.clearTimeout(timer)
  }, [revealing])

  useEffect(() => {
    if (accessToken === null || matchId === undefined) {
      return undefined
    }
    const controller = new AbortController()
    getMatch(accessToken, matchId, controller.signal)
      .then((match) => {
        if (controller.signal.aborted) {
          return
        }
        // Una vez por desafío y por dispositivo (SPEC §9.3); las relecturas no la repiten.
        if (revealApplies(match) && !revealedRef.current.has(match.id) && !wasRevealSeen(match.id)) {
          revealedRef.current.add(match.id)
          markRevealSeen(match.id)
          setRevealFor(matchId)
        }
        setState({ status: 'ready', match })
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

  if (accessToken === null || matchId === undefined) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const id = matchId

  /** Relectura silenciosa: mantiene el desafío visible mientras llega el estado real. */
  function refetch(): void {
    setReloadKey((key) => key + 1)
  }

  /**
   * Error de una acción: 404 → no encontrado; 409/403 → mensaje y relectura; resto → mensaje.
   * `respondConflict`: la acción era aceptar, rechazar o retirar; solo entonces un 409 cambia el
   * título ("Este desafío ya fue aceptado"…). El 409 de cancelar un confirmado no lo hace.
   */
  function handleActionError(error: unknown, respondConflict: boolean): void {
    if (logoutOn401(error)) {
      return
    }
    if (error instanceof ApiError && error.status === 404) {
      setState({ status: 'not-found' })
      return
    }
    setNotice({ message: errorMessage(error, ACTION_ERROR), conflict: respondConflict && isConflictError(error) })
    if (actionErrorNeedsRefetch(error)) {
      refetch()
    }
  }

  async function respond(action: 'accept' | 'reject', proponenteName: string): Promise<void> {
    if (busy !== null) {
      return
    }
    setBusy(action)
    setConfirm(null)
    setNotice(null)
    setAnnouncement('')
    setOptimistic(action)
    setCelebrate(action === 'accept')
    setFocusTitle((value) => value + 1)
    try {
      const updated = action === 'accept' ? await acceptMatch(token, id) : await rejectMatch(token, id)
      setState({ status: 'ready', match: updated })
      track({ name: action === 'accept' ? 'accept_match' : 'reject_match' })
      setAnnouncement(
        action === 'accept'
          ? '¡Se juega! El desafío quedó confirmado.'
          : `Será en otra. ${proponenteName} lo verá en su bandeja de Fénix.`,
      )
    } catch (error) {
      // Se revierte lo optimista: vuelve el desafío tal como estaba hasta que llegue la relectura.
      setCelebrate(false)
      handleActionError(error, true)
    } finally {
      setOptimistic(null)
      setBusy(null)
    }
  }

  async function cancel(withdraw: boolean): Promise<void> {
    if (busy !== null) {
      return
    }
    // El botón solo existe con el desafío cargado.
    const before = state.status === 'ready' ? state.match : null
    setBusy('cancel')
    setNotice(null)
    setAnnouncement('')
    try {
      await cancelMatch(token, id)
      // 204 sin body: vista provisional sin acciones y relectura del estado real.
      if (before !== null) {
        const next = cancelledView(before)
        const { proponente, rival } = matchSides(next.teams)
        setState({ status: 'ready', match: next })
        // Se anuncia exactamente el título visible.
        setAnnouncement(headlineFor(next, proponente, rival, false).title)
      }
      refetch()
      setConfirm(null)
      setFocusTitle((value) => value + 1)
    } catch (error) {
      // El confirm se cierra en fallo: si quedara abierto, el aviso quedaría detrás del overlay.
      setConfirm(null)
      handleActionError(error, withdraw)
    } finally {
      setBusy(null)
    }
  }

  const backLink = (
    <Link to={ROUTES.matches} className="pzc-backbtn pzd-back">
      <span aria-hidden="true">←</span> Mis desafíos
    </Link>
  )

  if (state.status === 'loading') {
    return (
      <main className="pz-app pzc pzd" data-motion={fullMotion ? 'full' : 'static'}>
        <section className="pzd-wrap">
          {backLink}
          <div className="pzd-skeleton" aria-hidden="true">
            <div className="pzd-skeleton__cartel" />
            <div className="pzd-skeleton__line" />
            <div className="pzd-skeleton__line pzd-skeleton__line--short" />
          </div>
          <p role="status" aria-label="Cargando desafío" className="pzc-sr">
            Cargando desafío
          </p>
        </section>
      </main>
    )
  }

  if (state.status === 'not-found' || state.status === 'error') {
    const notFound = state.status === 'not-found'
    return (
      <main className="pz-app pzc pzd" data-motion="static">
        <section className="pzd-wrap">
          {backLink}
          <div role="alert" className="pzd-box">
            <h1 className="pzc-h2">{notFound ? MATCH_NOT_FOUND_MESSAGE : 'No pudimos cargar el desafío'}</h1>
            {notFound ? null : <p className="pzd-lead">{state.message}</p>}
          </div>
          {notFound ? (
            <Link to={ROUTES.matches} className="pzc-cta">
              {INBOX_LABEL}
            </Link>
          ) : (
            <button
              type="button"
              className="pzc-cta"
              onClick={() => {
                setState({ status: 'loading' })
                refetch()
              }}
            >
              Reintentar
            </button>
          )}
        </section>
      </main>
    )
  }

  const shown = optimistic ? optimisticView(state.match, optimistic) : state.match
  const { proponente, rival } = matchSides(shown.teams)
  const { viewer, cancellation } = shown
  const proponenteName = proponente?.name ?? 'Equipo'
  const expired = isExpiredProposal(shown)
  const canRespond = shown.status === 'propuesto' && !expired && rival !== undefined && !revealing
  const canWithdraw = shown.status === 'propuesto' && viewer.canCancel && !revealing
  const canCancelConfirmed = shown.status === 'confirmado' && viewer.canCancel
  const headline = headlineFor(shown, proponente, rival, notice?.conflict === true)
  const outcome = sceneOutcome(shown, rival !== undefined)
  // SCRUM-198: estado del cierre, solo si la API lo envía (ausente o null → nada cambia).
  const closure = matchClosure(shown)
  const sides = closure === null ? null : closureTeams(shown)
  // SCRUM-81: cartel compartible para los miembros de ambos equipos de un confirmado. Terminado el
  // partido (hay cierre), el cartel "¡Se juega!" cede su lugar al estado del cierre.
  const cartel = closure === null ? cartelData(shown) : null

  return (
    <main className="pz-app pzc pzd" data-motion={fullMotion ? 'full' : 'static'}>
      <div ref={backgroundRef}>
        <section className="pzd-wrap" aria-labelledby="match-title">
          {backLink}
          <div className="pzd-layout">
            <div className="pzd-stage">
              <VersusScene
                proponente={{ name: proponenteName, logoUrl: proponente?.logoUrl ?? null }}
                rival={rival ? { name: rival.name, logoUrl: rival.logoUrl } : null}
                venue={shown.venue.name}
                comuna={venueComuna(shown.venue)}
                day={versusDay(shown.startAt)}
                hour={versusHour(shown.startAt)}
                duration={versusDuration(shown.startAt, shown.endAt)}
                basket={shown.sport === 'basquetbol'}
                outcome={outcome}
                reveal={revealing}
                celebrate={celebrate && outcome === 'confirmed'}
              />
              <p className="pzc-sr">{versusSummary(shown, proponenteName, rival?.name ?? null)}</p>
            </div>

            <div className="pzd-decision">
              <p className="pzd-eyebrow">
                {SPORT_LABELS[shown.sport] ?? shown.sport} · {closure ? CLOSURE_LABELS[closure.status] : MATCH_STATUS_LABELS[shown.status]}
              </p>
              <h1 id="match-title" ref={titleRef} tabIndex={-1} className="pzc-h2 pzd-title">
                {headline.title}
              </h1>
              {headline.lead ? <p className="pzd-lead">{headline.lead}</p> : null}

              {notice ? (
                <div role="alert" className="pzd-notice">
                  <p>{notice.conflict ? conflictCopy(notice.message) : notice.message}</p>
                  {notice.conflict ? <Link to={ROUTES.matches}>{INBOX_LABEL}</Link> : null}
                </div>
              ) : null}

              {closure !== null && sides !== null ? <EstadoCierre matchId={shown.id} closure={closure} teams={sides} /> : null}
              {/* SCRUM-229 (AC6): partido terminado (salvo "no se jugó") → "¿Quiénes llegaron?". */}
              {sides !== null && attendanceAvailable(shown) ? <AsistenciaLink matchId={shown.id} /> : null}

              {cancellation ? (
                <div className="pzd-notice pzd-notice--info">
                  <p className="pzd-notice__strong">{cancellationLabel(cancellation)}</p>
                  <p className="first-letter:uppercase">{cancellationWhen(cancellation)}</p>
                </div>
              ) : null}

              <dl className="pzd-meta">
                <div>
                  <dt>Cancha</dt>
                  <dd>
                    <Link to={venueDetailPath(shown.venue.id)}>{shown.venue.name}</Link>
                    <span className="pzd-meta__sub">{shown.venue.address}</span>
                  </dd>
                </div>
                <div>
                  <dt>Horario</dt>
                  <dd>{formatTimeRange(shown.startAt, shown.endAt)} h</dd>
                </div>
                <div>
                  <dt>Organiza</dt>
                  <dd>{shown.owner.name}</dd>
                </div>
              </dl>

              {/* SCRUM-227: acceso a la convocatoria (no llama a su endpoint: si falla, el detalle no se entera). */}
              {shown.status === 'propuesto' || shown.status === 'confirmado' ? (
                <Link to={matchCallupPath(shown.id)} className="pzc-secondary mt-5">
                  Ver convocatoria
                </Link>
              ) : null}

              {cartel ? <CartelPanel key={JSON.stringify(cartel)} data={cartel} /> : null}
            </div>
          </div>
        </section>

        <div className="pzc-dock pzd-dock">
          <div className="pzc-dock__inner">
            {revealing ? (
              <button
                ref={skipRef}
                type="button"
                className="pzc-secondary"
                data-grow=""
                onClick={() => {
                  setRevealFor(null)
                  setFocusTitle((value) => value + 1)
                }}
              >
                Saltar
              </button>
            ) : null}
            {canRespond && viewer.canReject ? (
              <button
                type="button"
                className="pzc-secondary"
                data-grow=""
                disabled={busy !== null}
                onClick={() => setConfirm('reject')}
              >
                Rechazar
              </button>
            ) : null}
            {canRespond && viewer.canAccept ? (
              <button
                type="button"
                className="pzc-cta pzc-dock__primary"
                disabled={busy !== null}
                onClick={() => void respond('accept', proponenteName)}
              >
                Aceptar
              </button>
            ) : null}
            {canWithdraw || canCancelConfirmed ? (
              <button
                type="button"
                className="pzc-secondary"
                data-grow=""
                disabled={busy !== null}
                onClick={() => setConfirm('cancel')}
              >
                {canWithdraw ? 'Retirar desafío' : 'Cancelar partido'}
              </button>
            ) : null}
            {!revealing && !(canRespond && (viewer.canAccept || viewer.canReject)) ? (
              <Link to={ROUTES.matches} className="pzc-cta pzc-dock__primary">
                {INBOX_LABEL}
              </Link>
            ) : null}
          </div>
        </div>

        <p role="status" aria-live="polite" className="pzc-sr">
          {announcement}
        </p>
      </div>

      {confirm === 'reject' ? (
        <ConfirmModal
          title="¿Rechazar este desafío?"
          message="No se puede deshacer."
          confirmLabel="Rechazar"
          cancelLabel="Volver"
          danger
          onConfirm={() => void respond('reject', proponenteName)}
          onCancel={() => setConfirm(null)}
          returnFocusFallbackRef={titleRef}
        />
      ) : null}
      {confirm === 'cancel' ? (
        <ConfirmModal
          title={canWithdraw ? '¿Retirar este desafío?' : 'Cancelar partido'}
          message={
            canWithdraw
              ? 'No se puede deshacer.'
              : 'El partido se cancelará para ambos equipos. La cancelación es definitiva.'
          }
          confirmLabel={canWithdraw ? 'Retirar desafío' : 'Cancelar partido'}
          cancelLabel="Volver"
          danger
          busy={busy === 'cancel'}
          onConfirm={() => void cancel(canWithdraw)}
          onCancel={() => setConfirm(null)}
          returnFocusFallbackRef={titleRef}
        >
          {isLateCancellation(shown) ? (
            <p className="mb-5 rounded-cancha border-l-4 border-linea bg-losa px-3 py-2.5 text-base font-semibold text-asfalto">
              {LATE_CANCELLATION_WARNING}
            </p>
          ) : null}
        </ConfirmModal>
      ) : null}
    </main>
  )
}
