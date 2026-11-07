import { track } from '../analytics/events'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { MatchStatusBadge } from '../components/MatchStatusBadge'
import { Spinner } from '../components/Spinner'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { BackLink } from '../components/ui/CourtHeader'
import { CourtLines } from '../components/ui/CourtLines'
import { MatchupSplit } from '../components/ui/MatchupSplit'
import { CARD_CLASS, buttonClass } from '../components/ui/styles'
import { MATCH_SIDE_LABELS } from '../constants/matches'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { acceptMatch, cancelMatch, getMatch, rejectMatch } from '../services/matches'
import type { MatchDetail as MatchDetailData } from '../services/matches'
import { errorMessage } from '../utils/errors'
import {
  LATE_CANCELLATION_WARNING,
  actionErrorNeedsRefetch,
  cancellationLabel,
  cancellationWhen,
  isLateCancellation,
} from '../utils/matchCancellation'
import { formatLongDay, formatTimeRange } from '../utils/matchSchedule'
import { matchSides } from '../utils/matchTeams'

type DetailState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; match: MatchDetailData }

type PendingAction = 'accept' | 'reject' | 'cancel' | null

export const MATCH_NOT_FOUND_MESSAGE = 'No encontramos este partido'
export const ONLY_CAPTAIN_MESSAGE = 'Solo el capitán puede aceptar o rechazar'
const LOAD_ERROR = 'No pudimos cargar el partido. Intenta de nuevo en unos minutos.'
const ACTION_ERROR = 'No pudimos completar la acción. Intenta de nuevo.'

const SUCCESS_TOASTS: Record<Exclude<PendingAction, null>, string> = {
  accept: 'Partido confirmado',
  reject: 'Propuesta rechazada',
  cancel: 'Partido cancelado',
}

/** /partidos/:matchId — detalle con acciones según `viewer` (aceptar, rechazar, cancelar). */
export function MatchDetail() {
  const { matchId } = useParams<{ matchId: string }>()
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const { showToast } = useToast()
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [confirm, setConfirm] = useState<'reject' | 'cancel' | null>(null)
  const [busy, setBusy] = useState<PendingAction>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  // Destino del foco cuando las acciones desaparecen (p. ej. tras rechazar o cancelar).
  const titleRef = useRef<HTMLHeadingElement>(null)
  // Pedido de foco al título tras una acción exitosa: el botón usado desaparece y el foco
  // quedaría en <body>. Corre después del cleanup del Modal (que restaura su propio foco).
  const [focusTitle, setFocusTitle] = useState(0)
  useEffect(() => {
    if (focusTitle > 0) {
      titleRef.current?.focus()
    }
  }, [focusTitle])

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

  if (accessToken === null || matchId === undefined) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
  const id = matchId

  /** Refetch silencioso (sin spinner): mantiene el detalle visible mientras llega el estado real. */
  function refetch(): void {
    setReloadKey((key) => key + 1)
  }

  async function runAction(action: Exclude<PendingAction, null>): Promise<void> {
    if (busy !== null) {
      return
    }
    setBusy(action)
    setActionError(null)
    try {
      if (action === 'accept') {
        setState({ status: 'ready', match: await acceptMatch(token, id) })
        track({ name: 'accept_match' })
      } else if (action === 'reject') {
        setState({ status: 'ready', match: await rejectMatch(token, id) })
        track({ name: 'reject_match' })
      } else {
        await cancelMatch(token, id)
        // 204 sin body: actualización optimista (sin acciones) y relectura del estado real.
        setState((current) =>
          current.status === 'ready'
            ? {
                status: 'ready',
                match: {
                  ...current.match,
                  status: 'cancelado',
                  viewer: { ...current.match.viewer, canAccept: false, canReject: false, canCancel: false },
                },
              }
            : current,
        )
        refetch()
      }
      setConfirm(null)
      setFocusTitle((value) => value + 1)
      showToast(SUCCESS_TOASTS[action])
    } catch (error) {
      // El confirm se cierra en fallo: si quedara abierto, el banner quedaría detrás del overlay.
      setConfirm(null)
      if (logoutOn401(error)) {
        return
      }
      if (error instanceof ApiError && error.status === 404) {
        // Ya no existe o dejé de participar: no tiene sentido mostrar acciones.
        setState({ status: 'not-found' })
        return
      }
      setActionError(errorMessage(error, ACTION_ERROR))
      // 409 (horario ya tomado, ya no está pendiente, ya empezó…) o 403 (cambió la capitanía):
      // el estado real cambió. No se distingue por texto: se muestra `message` y se relee.
      if (actionErrorNeedsRefetch(error)) {
        refetch()
      }
    } finally {
      setBusy(null)
    }
  }

  const shell = (content: ReactNode, band?: ReactNode, aside?: ReactNode) => (
    <main className="min-h-screen bg-losa pb-16">
      <header className="sobre-asfalto relative overflow-hidden bg-asfalto text-white">
        {band ? null : <CourtLines box={false} />}
        <div className={`relative mx-auto max-w-3xl px-4 pt-3 sm:px-6 ${band ? 'pb-6' : 'pb-10'}`}>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <BackLink to={ROUTES.matches} label="Partidos" />
            {aside}
          </div>
          {band}
        </div>
      </header>
      <div className="mx-auto mt-5 max-w-3xl space-y-4 px-4 sm:px-6">{content}</div>
    </main>
  )

  if (state.status === 'loading') {
    return shell(<Spinner label="Cargando partido" />)
  }

  if (state.status === 'not-found' || state.status === 'error') {
    const notFound = state.status === 'not-found'
    return shell(
      <section
        aria-label={notFound ? MATCH_NOT_FOUND_MESSAGE : 'Error al cargar el partido'}
        className={`flex flex-col items-center gap-5 p-6 text-center ${CARD_CLASS}`}
      >
        <p className={`text-t3 titulo ${notFound ? 'text-asfalto' : 'text-cono-texto'}`}>
          {notFound ? MATCH_NOT_FOUND_MESSAGE : state.message}
        </p>
        {notFound ? (
          <Link to={ROUTES.matches} className={buttonClass('primary')}>
            Ver mis partidos
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              refetch()
            }}
            className={buttonClass('danger')}
          >
            Reintentar
          </button>
        )}
      </section>,
    )
  }

  const { match } = state
  const { proponente, rival } = matchSides(match.teams)
  const { viewer } = match
  const mySide = viewer.myTeamSide
  const showOnlyCaptain =
    match.status === 'propuesto' && mySide === 'rival' && !viewer.isOwner && !viewer.canAccept && !viewer.canReject
  const waitingRival = match.status === 'propuesto' && viewer.isOwner
  const hasActions = viewer.canAccept || viewer.canReject || viewer.canCancel
  const { cancellation } = match
  const rowClass = 'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3.5'

  return (
    <>
      {shell(
        <>
          {actionError ? <Banner>{actionError}</Banner> : null}

          {cancellation ? (
            <Banner tone="warning" role={null}>
              <span className="block font-bold">{cancellationLabel(cancellation)}</span>
              <span className="block first-letter:uppercase">{cancellationWhen(cancellation)}</span>
            </Banner>
          ) : null}

          <dl className={`px-4 py-1 text-base sm:px-6 ${CARD_CLASS} divide-y-2 divide-losa`}>
            <div className={rowClass}>
              <dt className="text-tiza">Fecha</dt>
              <dd className="text-right font-bold first-letter:uppercase">{formatLongDay(match.startAt)}</dd>
            </div>
            <div className={rowClass}>
              <dt className="text-tiza">Horario</dt>
              <dd className="text-right font-bold">{formatTimeRange(match.startAt, match.endAt)} h</dd>
            </div>
            <div className={rowClass}>
              <dt className="text-tiza">Cancha</dt>
              <dd className="min-w-0 text-right">
                <Link
                  to={venueDetailPath(match.venue.id)}
                  className="font-bold break-words text-cancha underline decoration-2 underline-offset-4 hover:text-cancha-oscuro"
                >
                  {match.venue.name}
                </Link>
                <span className="block text-sm break-words text-tiza">{match.venue.address}</span>
                <span className="block text-sm break-words text-tiza">{match.venue.city}</span>
              </dd>
            </div>
            <div className={rowClass}>
              <dt className="text-tiza">Organiza</dt>
              <dd className="min-w-0 text-right font-bold break-words">{match.owner.name}</dd>
            </div>
          </dl>

          {waitingRival ? (
            <Banner tone="warning" role={null}>
              Esperando la respuesta de {rival?.name ?? 'el rival'}.
            </Banner>
          ) : null}

          {showOnlyCaptain ? (
            <Banner tone="info" role={null}>
              {ONLY_CAPTAIN_MESSAGE}
            </Banner>
          ) : null}

          {viewer.canAccept ? (
            <p className="text-base text-tiza">
              Si aceptas, el partido queda confirmado para los dos equipos. Si lo rechazas, no se puede deshacer.
            </p>
          ) : null}

          {hasActions ? (
            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:justify-end">
              {viewer.canAccept ? (
                <Button
                  size="lg"
                  onClick={() => void runAction('accept')}
                  disabled={busy !== null}
                  className="sm:order-last sm:min-w-48"
                >
                  {busy === 'accept' ? 'Aceptando…' : 'Aceptar'}
                </Button>
              ) : null}
              {viewer.canReject ? (
                <Button variant="danger" size="lg" onClick={() => setConfirm('reject')} disabled={busy !== null}>
                  Rechazar
                </Button>
              ) : null}
              {viewer.canCancel ? (
                <Button variant="danger" size="lg" onClick={() => setConfirm('cancel')} disabled={busy !== null}>
                  Cancelar partido
                </Button>
              ) : null}
            </div>
          ) : null}
        </>,
        <div className="mt-4">
          <MatchupSplit
            variant="court"
            as="h1"
            titleId="match-title"
            titleRef={titleRef}
            left={{ name: proponente?.name ?? 'Equipo', caption: MATCH_SIDE_LABELS.proponente, mine: mySide === 'proponente' }}
            right={{ name: rival?.name ?? 'Equipo', caption: MATCH_SIDE_LABELS.rival, mine: mySide === 'rival' }}
          />
        </div>,
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-borde">{SPORT_LABELS[match.sport] ?? match.sport}</span>
          <MatchStatusBadge status={match.status} />
        </div>,
      )}

      {confirm === 'reject' ? (
        <ConfirmModal
          title="Rechazar propuesta"
          message={`El rechazo es definitivo: ${proponente?.name ?? 'el equipo proponente'} tendrá que proponer un partido nuevo.`}
          confirmLabel="Rechazar"
          cancelLabel="Volver"
          danger
          busy={busy === 'reject'}
          onConfirm={() => void runAction('reject')}
          onCancel={() => setConfirm(null)}
          returnFocusFallbackRef={titleRef}
        />
      ) : null}
      {confirm === 'cancel' ? (
        <ConfirmModal
          title="Cancelar partido"
          message="El partido se cancelará para ambos equipos. La cancelación es definitiva."
          confirmLabel="Cancelar partido"
          cancelLabel="Volver"
          danger
          busy={busy === 'cancel'}
          onConfirm={() => void runAction('cancel')}
          onCancel={() => setConfirm(null)}
          returnFocusFallbackRef={titleRef}
        >
          {isLateCancellation(match) ? (
            <p className="mb-5 rounded-cancha border-l-4 border-linea bg-losa px-3 py-2.5 text-base font-semibold text-asfalto">
              {LATE_CANCELLATION_WARNING}
            </p>
          ) : null}
        </ConfirmModal>
      ) : null}
    </>
  )
}
