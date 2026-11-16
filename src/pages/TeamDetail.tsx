import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddMemberModal } from '../components/AddMemberModal'
import { ComunaChips } from '../components/ComunaChips'
import { ConfirmModal } from '../components/ConfirmModal'
import { EditTeamModal } from '../components/EditTeamModal'
import { MemberActions } from '../components/MemberActions'
import { Spinner } from '../components/Spinner'
import { TeamAvatar } from '../components/TeamAvatar'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { CARD_CLASS, buttonClass, chipClass } from '../components/ui/styles'
import type { ChipTone } from '../components/ui/styles'
import { ROLE_LABELS, SPORT_LABELS } from '../constants/teams'
import { ROUTES, newMatchPath, teamInvitePath } from '../constants/routes'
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

const roleChipTone: Record<Role, ChipTone> = {
  capitan: 'asfalto',
  jugador: 'neutral',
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

  const ready = state.status === 'ready' ? state.detail : null

  return (
    <Page
      width="medium"
      header={
        <CourtHeader
          width="medium"
          back={{ to: ROUTES.teams, label: 'Mis equipos' }}
          title={ready ? ready.name : undefined}
        >
          {ready ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
              <TeamAvatar name={ready.name} sport={ready.sport} logoUrl={ready.logoUrl} />
              <p className="text-base text-borde">
                {SPORT_LABELS[ready.sport]} · {ready.members.length}{' '}
                {ready.members.length === 1 ? 'miembro' : 'miembros'}
              </p>
              {myRole ? (
                <span className={myRole === 'capitan' ? chipClass('linea') : chipClass('neutral')}>{ROLE_LABELS[myRole]}</span>
              ) : null}
              {isArchived ? <span className={chipClass('tiza')}>Equipo archivado</span> : null}
            </div>
          ) : null}
        </CourtHeader>
      }
    >
      {actionError ? <Banner className="mb-4">{actionError}</Banner> : null}

      {state.status === 'loading' ? <Spinner label="Cargando equipo" /> : null}

      {state.status === 'error' ? (
        <section aria-label="Error al cargar el equipo" className={`p-6 text-center ${CARD_CLASS}`}>
          <p className="text-t3 titulo text-cono-texto">{state.message}</p>
          <button
            type="button"
            onClick={() => {
              setState({ status: 'loading' })
              setReloadKey((key) => key + 1)
            }}
            className={`mt-5 ${buttonClass('danger')}`}
          >
            Reintentar
          </button>
        </section>
      ) : null}

      {state.status === 'ready' ? (
        <section aria-label={`Equipo ${state.detail.name}`} className="space-y-4">
          {isCaptain && !isArchived ? (
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              <Link to={newMatchPath(state.detail.id)} className={buttonClass('primary')}>
                Proponer partido
              </Link>
              <Link to={teamInvitePath(state.detail.id)} className={buttonClass('secondary')}>
                Invitar por enlace
              </Link>
              <Button variant="secondary" onClick={() => setAddOpen(true)}>
                Agregar jugador
              </Button>
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <Button variant="quiet" onClick={() => setEditOpen(true)}>
                  Editar
                </Button>
                <Button variant="danger" onClick={() => setConfirm({ kind: 'archive' })}>
                  Eliminar equipo
                </Button>
              </div>
            </div>
          ) : null}

          {(state.detail.comunas ?? []).length > 0 ? (
            <div className={`p-4 ${CARD_CLASS}`}>
              <p className="mb-2 text-sm font-semibold text-tiza">Juega en</p>
              <ComunaChips comunas={state.detail.comunas} />
            </div>
          ) : null}

          <section aria-label="Miembros" className={`p-4 sm:p-6 ${CARD_CLASS}`}>
            <h2 ref={membersHeadingRef} tabIndex={-1} className="mb-2 text-t3 titulo">
              Miembros
            </h2>
            {state.detail.members.length <= 1 && isCaptain ? (
              <p className="mb-2 text-base text-tiza">
                Todavía no hay otros miembros. Agrega jugadores para armar tu equipo.
              </p>
            ) : null}
            <ul className="divide-y-2 divide-losa">
              {state.detail.members.map((member) => {
                const isSelf = myUserId !== null && member.user.id === myUserId
                return (
                  <li key={member.userId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-bold">{member.user.name}</p>
                      {isCaptain && member.user.email ? (
                        <p className="truncate text-sm text-tiza">{member.user.email}</p>
                      ) : null}
                      <p className="text-sm text-tiza">Se unió el {formatDate(member.joinedAt)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={chipClass(roleChipTone[member.role])}>{ROLE_LABELS[member.role]}</span>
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
    </Page>
  )
}
