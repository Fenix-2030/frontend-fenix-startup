import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddMemberModal } from '../components/AddMemberModal'
import { ComunaChips } from '../components/ComunaChips'
import { ConfirmModal } from '../components/ConfirmModal'
import { EditTeamModal } from '../components/EditTeamModal'
import { MemberActions } from '../components/MemberActions'
import { Spinner } from '../components/Spinner'
import { TeamAvatar } from '../components/TeamAvatar'
import { ROLE_LABELS, SPORT_LABELS } from '../constants/teams'
import { ROUTES, newMatchPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { archiveTeam, changeRole, getTeam, removeMember } from '../services/teams'
import type { MemberView, Role, TeamDetail } from '../services/teams'
import { formatDate } from '../utils/format'
import { decodeJwtSubject } from '../utils/jwt'
import { errorMessage } from '../utils/errors'

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; detail: TeamDetail }

type ConfirmState =
  | { kind: 'promote'; member: MemberView }
  | { kind: 'remove'; member: MemberView }
  | { kind: 'archive' }
  | null

const ACCESS_DENIED_MESSAGE = 'No tienes acceso a este equipo'
const GENERIC_ERROR = 'No pudimos cargar el equipo. Intenta de nuevo en unos minutos.'

const roleBadgeClasses: Record<Role, string> = {
  capitan: 'bg-indigo-50 text-indigo-700',
  jugador: 'bg-gray-100 text-gray-700',
}

/** Pantalla 3: "Detalle de equipo" — miembros, roles y acciones del capitán. */
export function TeamDetail() {
  const { teamId } = useParams<{ teamId: string }>()
  const navigate = useNavigate()
  const { accessToken, user } = useAuth()
  const logoutOn401 = useLogoutOn401()

  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmState>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  // D2: destino estable del foco cuando el disparador del confirm desaparece
  // (miembro quitado, o acciones ocultas tras transferir la capitanía).
  const membersHeadingRef = useRef<HTMLHeadingElement>(null)

  // Identidad del usuario actual: user del login/registro o, tras un boot por
  // refresh (token sin user), el subject del access token JWT (userId).
  const myUserId = user?.id ?? decodeJwtSubject(accessToken ?? '')

  useEffect(() => {
    if (accessToken === null || teamId === undefined) {
      return
    }
    const controller = new AbortController()
    getTeam(accessToken, teamId, controller.signal)
      .then((detail) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', detail })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (logoutOn401(error)) {
          return
        }
        if (error instanceof ApiError && error.status === 404) {
          setState({ status: 'error', message: ACCESS_DENIED_MESSAGE })
          return
        }
        setState({
          status: 'error',
          message: errorMessage(error, GENERIC_ERROR),
        })
      })
    return () => controller.abort()
  }, [accessToken, teamId, logoutOn401, reloadKey])

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken

  const myRole: Role | null =
    state.status === 'ready'
      ? (state.detail.members.find((member) => member.user.id === myUserId)?.role ?? null)
      : null
  const isCaptain = myRole === 'capitan'
  const isArchived = state.status === 'ready' && state.detail.archived

  function runAction(action: () => Promise<void>): void {
    setActionError(null)
    setActionBusy(true)
    void action()
      .catch((error: unknown) => {
        // S1: cerrar el confirm en fallo — si queda abierto, el banner de error
        // queda detrás del overlay z-50 y la acción parece un no-op.
        setConfirm(null)
        if (!logoutOn401(error)) {
          setActionError(
            errorMessage(error, 'No pudimos completar la acción. Intenta de nuevo.'),
          )
        }
      })
      .finally(() => {
        setActionBusy(false)
      })
  }

  function handlePromote(member: MemberView) {
    runAction(async () => {
      const updated = await changeRole(token, teamId ?? '', member.userId, 'capitan')
      setState({ status: 'ready', detail: updated })
      setConfirm(null)
    })
  }

  function handleRemove(member: MemberView) {
    runAction(async () => {
      await removeMember(token, teamId ?? '', member.userId)
      setConfirm(null)
      setState((current) => {
        if (current.status !== 'ready') {
          return current
        }
        return {
          status: 'ready',
          detail: {
            ...current.detail,
            members: current.detail.members.filter((item) => item.userId !== member.userId),
          },
        }
      })
    })
  }

  function handleArchive() {
    runAction(async () => {
      await archiveTeam(token, teamId ?? '')
      setConfirm(null)
      navigate(ROUTES.teams)
    })
  }

  const confirmModal = (() => {
    if (confirm === null) {
      return null
    }
    if (confirm.kind === 'archive') {
      return (
        <ConfirmModal
          title="Eliminar equipo"
          message="El equipo se archivará y no aparecerá en tu lista."
          confirmLabel="Eliminar"
          danger
          busy={actionBusy}
          onConfirm={handleArchive}
          onCancel={() => setConfirm(null)}
        />
      )
    }
    if (confirm.kind === 'promote') {
      return (
        <ConfirmModal
          title="Transferir capitanía"
          message={`El capitán actual pasará a jugador. ¿Confirmas que ${confirm.member.user.name} sea el nuevo capitán?`}
          confirmLabel="Transferir"
          busy={actionBusy}
          onConfirm={() => handlePromote(confirm.member)}
          onCancel={() => setConfirm(null)}
          returnFocusFallbackRef={membersHeadingRef}
        />
      )
    }
    return (
      <ConfirmModal
        title="Quitar miembro"
        message={`¿Quitar a ${confirm.member.user.name} del equipo?`}
        confirmLabel="Quitar"
        danger
        busy={actionBusy}
        onConfirm={() => handleRemove(confirm.member)}
        onCancel={() => setConfirm(null)}
        returnFocusFallbackRef={membersHeadingRef}
      />
    )
  })()

  return (
    <main className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-3xl">
        <Link to={ROUTES.teams} className="mb-4 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700">
          ← Mis equipos
        </Link>

        {actionError ? (
          <div
            role="alert"
            className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            {actionError}
          </div>
        ) : null}

        {state.status === 'loading' ? <Spinner label="Cargando equipo" /> : null}

        {state.status === 'error' ? (
          <section
            aria-label="Error al cargar el equipo"
            className="rounded-lg border border-red-200 bg-red-50 p-6 text-center"
          >
            <p className="font-medium text-red-700">{state.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
              className="mt-4 h-11 rounded-md border border-red-300 bg-white px-4 font-semibold text-red-700 hover:bg-red-100"
            >
              Reintentar
            </button>
          </section>
        ) : null}

        {state.status === 'ready' ? (
          <section aria-label={`Equipo ${state.detail.name}`}>
            <header className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center gap-4">
                <TeamAvatar
                  name={state.detail.name}
                  sport={state.detail.sport}
                  logoUrl={state.detail.logoUrl}
                />
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-2xl font-bold text-gray-900">{state.detail.name}</h1>
                  <p className="text-sm text-gray-500">
                    {SPORT_LABELS[state.detail.sport]} · {state.detail.members.length}{' '}
                    {state.detail.members.length === 1 ? 'miembro' : 'miembros'}
                  </p>
                  {myRole ? (
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${roleBadgeClasses[myRole]}`}
                    >
                      {ROLE_LABELS[myRole]}
                    </span>
                  ) : null}
                  {isArchived ? (
                    <span className="mt-1 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      Equipo archivado
                    </span>
                  ) : null}
                </div>
                {isCaptain && !isArchived ? (
                  <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                    <Link
                      to={newMatchPath(state.detail.id)}
                      className="inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
                    >
                      Proponer partido
                    </Link>
                    <button
                      type="button"
                      onClick={() => setAddOpen(true)}
                      className="h-11 rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
                    >
                      Agregar jugador
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="h-11 rounded-md border border-gray-300 bg-white px-4 font-semibold text-gray-700 hover:bg-gray-50"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirm({ kind: 'archive' })}
                      className="h-11 rounded-md border border-red-200 bg-white px-4 font-semibold text-red-600 hover:bg-red-50"
                    >
                      Eliminar equipo
                    </button>
                  </div>
                ) : null}
              </div>
              {(state.detail.comunas ?? []).length > 0 ? (
                <div className="mt-4">
                  <ComunaChips comunas={state.detail.comunas} />
                </div>
              ) : null}
            </header>

            <section aria-label="Miembros" className="mt-4 rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
              <h2
                ref={membersHeadingRef}
                tabIndex={-1}
                className="mb-4 text-lg font-bold text-gray-900 focus:outline-2 focus:outline-indigo-600"
              >
                Miembros
              </h2>
              {state.detail.members.length <= 1 && isCaptain ? (
                <p className="mb-4 text-sm text-gray-500">
                  Todavía no hay otros miembros. Agrega jugadores para armar tu equipo.
                </p>
              ) : null}
              <ul className="divide-y divide-gray-100">
                {state.detail.members.map((member) => {
                  const isSelf = myUserId !== null && member.user.id === myUserId
                  return (
                    <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-gray-900">{member.user.name}</p>
                        <p className="truncate text-sm text-gray-500">{member.user.email}</p>
                        <p className="text-xs text-gray-400">Se unió el {formatDate(member.joinedAt)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${roleBadgeClasses[member.role]}`}
                        >
                          {ROLE_LABELS[member.role]}
                        </span>
                        {isCaptain && !isArchived ? (
                          <MemberActions
                            memberName={member.user.name}
                            isSelf={isSelf}
                            onPromote={() => setConfirm({ kind: 'promote', member })}
                            onRemove={() => setConfirm({ kind: 'remove', member })}
                          />
                        ) : null}
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          </section>
        ) : null}
      </div>

      {addOpen ? (
        <AddMemberModal
          accessToken={accessToken}
          teamId={teamId ?? ''}
          onClose={() => setAddOpen(false)}
          onAdded={() => setReloadKey((key) => key + 1)}
        />
      ) : null}
      {editOpen && state.status === 'ready' ? (
        <EditTeamModal
          accessToken={accessToken}
          team={state.detail}
          onClose={() => setEditOpen(false)}
          onSaved={(detail) => setState({ status: 'ready', detail })}
        />
      ) : null}
      {confirmModal}
    </main>
  )
}
