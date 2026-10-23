import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { MatchStatusBadge } from '../components/MatchStatusBadge'
import { Spinner } from '../components/Spinner'
import { TeamAvatar } from '../components/TeamAvatar'
import { MATCH_SIDE_LABELS } from '../constants/matches'
import { ROUTES, venueDetailPath } from '../constants/routes'
import { SPORT_LABELS } from '../constants/teams'
import { useAuth } from '../context/auth-context'
import { useToast } from '../context/toast-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { acceptMatch, cancelMatch, getMatch, rejectMatch } from '../services/matches'
import type { MatchDetail as MatchDetailData, MatchSide, MatchTeam } from '../services/matches'
import { errorMessage } from '../utils/errors'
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

function TeamBlock({ team, side, mySide }: { team?: MatchTeam; side: MatchSide; mySide: MatchSide | null }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
      <span aria-hidden="true">
        {team ? <TeamAvatar name={team.name} sport={team.sport} logoUrl={team.logoUrl} /> : null}
      </span>
      <span className="text-xs font-semibold tracking-wide text-gray-500 uppercase">{MATCH_SIDE_LABELS[side]}</span>
      <span className={`max-w-full font-semibold break-words ${mySide === side ? 'text-indigo-700' : 'text-gray-900'}`}>
        {team?.name ?? 'Equipo'}
      </span>
      {mySide === side ? (
        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">Tu equipo</span>
      ) : null}
    </div>
  )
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
      } else if (action === 'reject') {
        setState({ status: 'ready', match: await rejectMatch(token, id) })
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
      // 409 (ya no está pendiente, equipo archivado…) o 403 (cambió la capitanía): el estado real cambió.
      if (error instanceof ApiError && (error.status === 409 || error.status === 403)) {
        refetch()
      }
    } finally {
      setBusy(null)
    }
  }

  const backLink = (
    <Link to={ROUTES.matches} className="mb-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700">
      ← Partidos
    </Link>
  )

  if (state.status === 'loading') {
    return (
      <main className="min-h-screen bg-gray-50 p-4">
        <div className="mx-auto max-w-3xl">
          {backLink}
          <Spinner label="Cargando partido" />
        </div>
      </main>
    )
  }

  if (state.status === 'not-found' || state.status === 'error') {
    const notFound = state.status === 'not-found'
    return (
      <main className="min-h-screen bg-gray-50 p-4">
        <div className="mx-auto max-w-3xl">
          {backLink}
          <section
            aria-label={notFound ? MATCH_NOT_FOUND_MESSAGE : 'Error al cargar el partido'}
            className={`rounded-lg border p-6 text-center ${
              notFound ? 'border-gray-200 bg-white' : 'border-red-200 bg-red-50'
            }`}
          >
            <p className={`font-medium ${notFound ? 'text-gray-900' : 'text-red-700'}`}>
              {notFound ? MATCH_NOT_FOUND_MESSAGE : state.message}
            </p>
            {notFound ? (
              <Link
                to={ROUTES.matches}
                className="mt-4 inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
              >
                Ver mis partidos
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setState({ status: 'loading' })
                  refetch()
                }}
                className="mt-4 h-11 rounded-md border border-red-300 bg-white px-4 font-semibold text-red-700 hover:bg-red-100"
              >
                Reintentar
              </button>
            )}
          </section>
        </div>
      </main>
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

  return (
    <main className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-3xl">
        {backLink}

        {actionError ? (
          <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
            {actionError}
          </div>
        ) : null}

        <article aria-labelledby="match-title" className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              {SPORT_LABELS[match.sport] ?? match.sport}
            </span>
            <MatchStatusBadge status={match.status} />
          </div>

          <h1
            id="match-title"
            ref={titleRef}
            tabIndex={-1}
            className="mt-4 text-center text-xl font-bold break-words text-gray-900 focus:outline-none focus-visible:outline-2 focus-visible:outline-indigo-600 sm:text-2xl"
          >
            {proponente?.name ?? 'Equipo'} vs {rival?.name ?? 'Equipo'}
          </h1>

          <div className="mt-4 flex items-start justify-center gap-3 sm:gap-6">
            <TeamBlock team={proponente} side="proponente" mySide={mySide} />
            <span aria-hidden="true" className="pt-3 text-sm font-semibold text-gray-400">
              vs
            </span>
            <TeamBlock team={rival} side="rival" mySide={mySide} />
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium text-gray-500">Fecha</dt>
              <dd className="text-gray-900 first-letter:uppercase">{formatLongDay(match.startAt)}</dd>
              <dd className="text-gray-900">{formatTimeRange(match.startAt, match.endAt)} h</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-500">Cancha</dt>
              <dd>
                <Link
                  to={venueDetailPath(match.venue.id)}
                  className="font-semibold break-words text-indigo-600 hover:text-indigo-700"
                >
                  {match.venue.name}
                </Link>
              </dd>
              <dd className="break-words text-gray-700">{match.venue.address}</dd>
              <dd className="break-words text-gray-700">{match.venue.city}</dd>
            </div>
            <div>
              <dt className="font-medium text-gray-500">Organiza</dt>
              <dd className="break-words text-gray-900">{match.owner.name}</dd>
            </div>
          </dl>

          {waitingRival ? (
            <p className="mt-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Esperando la respuesta de {rival?.name ?? 'el rival'}.
            </p>
          ) : null}

          {showOnlyCaptain ? (
            <p className="mt-4 rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              {ONLY_CAPTAIN_MESSAGE}
            </p>
          ) : null}

          {hasActions ? (
            <div className="mt-6 flex flex-col gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end">
              {viewer.canAccept ? (
                <button
                  type="button"
                  onClick={() => void runAction('accept')}
                  disabled={busy !== null}
                  className="h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 sm:order-last"
                >
                  {busy === 'accept' ? 'Aceptando…' : 'Aceptar'}
                </button>
              ) : null}
              {viewer.canReject ? (
                <button
                  type="button"
                  onClick={() => setConfirm('reject')}
                  disabled={busy !== null}
                  className="h-11 rounded-md border border-red-200 bg-white px-4 font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  Rechazar
                </button>
              ) : null}
              {viewer.canCancel ? (
                <button
                  type="button"
                  onClick={() => setConfirm('cancel')}
                  disabled={busy !== null}
                  className="h-11 rounded-md border border-red-200 bg-white px-4 font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60"
                >
                  Cancelar partido
                </button>
              ) : null}
            </div>
          ) : null}
        </article>
      </div>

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
        />
      ) : null}
    </main>
  )
}
