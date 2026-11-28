import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AddMemberModal } from '../components/AddMemberModal'
import { ConfirmModal } from '../components/ConfirmModal'
import { EditTeamModal } from '../components/EditTeamModal'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { teamSportLabel } from '../constants/teams'
import { ROUTES, newMatchPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { Escudo } from '../features/desafios/Escudo'
import { PanelCapitan } from '../features/equipos/PanelCapitan'
import { VistaJugador } from '../features/equipos/VistaJugador'
import { roleOf } from '../features/equipos/panel'
import { useTeamPanelData } from '../features/equipos/useTeamPanelData'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { ApiError } from '../services/api'
import { archiveTeam, changeRole, getTeam, removeMember } from '../services/teams'
import type { MemberView, Role, TeamDetail } from '../services/teams'
import { decodeJwtSubject } from '../utils/jwt'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/equipos/detalle.css'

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

/**
 * Pantalla 3: "Detalle de equipo". SCRUM-230: en Pizarra y según el rol — el capitán ve su panel
 * (con todas las acciones de gestión de siempre) y el jugador su vista, sin acciones.
 */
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

  const myRole: Role | null = state.status === 'ready' ? roleOf(state.detail.members, myUserId) : null
  const isCaptain = myRole === 'capitan'
  // Sin rol reconocible (p. ej. identidad aún no resuelta) se muestra la vista sin acciones.
  const panelData = useTeamPanelData(
    accessToken ?? '',
    teamId ?? '',
    state.status === 'ready' && accessToken !== null ? (isCaptain ? 'capitan' : 'jugador') : null,
  )

  if (accessToken === null) {
    return null // RequireAuth redirige; defensivo.
  }
  const token = accessToken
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
  const viewRole: Role = isCaptain ? 'capitan' : 'jugador'

  return (
    <main className="pz-app pzc pzt">
      <div className="pzt-wrap">
        <Link to={ROUTES.teams} className="pzc-back">
          <span aria-hidden="true">←</span> Mis equipos
        </Link>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando equipo" layout="detail" /> : null}

        {state.status === 'error' ? (
          <section aria-label="Error al cargar el equipo" className="pzc-box pzt-status">
            <p className="pzc-h2">{state.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
              className="pzc-cta"
            >
              Reintentar
            </button>
          </section>
        ) : null}

        {ready ? (
          <>
            <header className="pzt-head">
              <div className="pzt-head__team">
                <Escudo name={ready.name} logoUrl={ready.logoUrl} />
                <div>
                  <p className="pzc-eyebrow">
                    {(ready.comunas ?? []).length > 0
                      ? ready.comunas.map((comuna) => comuna.nombre).join(' · ')
                      : isCaptain
                        ? 'Panel del capitán'
                        : 'Tu equipo'}
                  </p>
                  <h1 className="pzt-h1">{ready.name}</h1>
                  <p className="pzt-head__meta">
                    {/* SCRUM-221: formato junto al deporte ("Fútbol 5 · 2 miembros"). */}
                    <span>
                      {teamSportLabel(ready)} · {ready.members.length} {ready.members.length === 1 ? 'miembro' : 'miembros'}
                    </span>
                    {myRole ? <span>Eres {myRole === 'capitan' ? 'capitán' : 'jugador'}</span> : null}
                    {isArchived ? <span className="pzt-archived">Equipo archivado</span> : null}
                  </p>
                </div>
              </div>
              {isCaptain && !isArchived ? (
                <div className="pzt-head__actions">
                  <button type="button" className="pzt-btn pzt-btn--lg" onClick={() => setEditOpen(true)}>
                    Editar equipo
                  </button>
                  <div className="pzt-primary">
                    <Link to={newMatchPath(ready.id)} className="pzc-cta">
                      Proponer partido
                    </Link>
                  </div>
                </div>
              ) : null}
              {!isCaptain ? (
                <div className="pzt-head__actions">
                  <div className="pzt-primary">
                    <Link to={ROUTES.muro} className="pzc-cta">
                      Ver el muro
                    </Link>
                  </div>
                </div>
              ) : null}
            </header>

            {actionError ? (
              <p role="alert" className="pzt-banner">
                {actionError}
              </p>
            ) : null}

            {viewRole === 'capitan' ? (
              <PanelCapitan
                detail={ready}
                myUserId={myUserId}
                data={panelData}
                membersHeadingRef={membersHeadingRef}
                onAdd={() => setAddOpen(true)}
                onEdit={() => setEditOpen(true)}
                onPromote={(member) => setConfirm({ kind: 'promote', member })}
                onRemove={(member) => setConfirm({ kind: 'remove', member })}
                onArchive={() => setConfirm({ kind: 'archive' })}
              />
            ) : (
              <VistaJugador detail={ready} data={panelData} membersHeadingRef={membersHeadingRef} />
            )}
          </>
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
