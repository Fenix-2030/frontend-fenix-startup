import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmModal } from '../components/ConfirmModal'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import { TeamCardActions } from '../components/TeamCardActions'
import { ROLE_LABELS, teamSportLabel } from '../constants/teams'
import { ROUTES, teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { Escudo } from '../features/desafios/Escudo'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { archiveTeam, listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { errorMessage } from '../utils/errors'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/equipos/equipos.css'

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

const GENERIC_ERROR = 'No pudimos cargar tus equipos. Intenta de nuevo en unos minutos.'
const GENERIC_DELETE_ERROR = 'No pudimos eliminar el equipo. Intenta de nuevo en unos minutos.'

/** Pantalla 1: "Mis equipos" — listado de equipos donde soy miembro. */
export function TeamsList() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [pendingDelete, setPendingDelete] = useState<TeamSummary | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  // Destino de foco cuando la tarjeta eliminada (y su kebab) ya no existen al cerrar el confirm.
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (accessToken === null) {
      return
    }
    const controller = new AbortController()
    listTeams(accessToken, controller.signal)
      .then((teams) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', teams })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return
        }
        if (logoutOn401(error)) {
          return
        }
        const message = errorMessage(error, GENERIC_ERROR)
        setState({ status: 'error', message })
      })
    return () => controller.abort()
  }, [accessToken, logoutOn401, reloadKey])

  const isEmpty = state.status === 'ready' && state.teams.length === 0

  async function handleConfirmDelete(): Promise<void> {
    const token = accessToken
    const target = pendingDelete
    if (target === null || token === null) {
      return
    }
    setDeleteError(null)
    setDeleteBusy(true)
    try {
      await archiveTeam(token, target.id)
      setPendingDelete(null)
      setState((current) =>
        current.status === 'ready'
          ? { status: 'ready', teams: current.teams.filter((team) => team.id !== target.id) }
          : current,
      )
      setAnnouncement(`Eliminaste el equipo ${target.name}.`)
    } catch (error) {
      // S1 (heredado de TeamDetail): el confirm se cierra en fallo; si quedara abierto,
      // el banner de error viviría detrás del overlay y la acción parecería un no-op.
      setPendingDelete(null)
      if (!logoutOn401(error)) {
        setDeleteError(errorMessage(error, GENERIC_DELETE_ERROR))
      }
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <main className="pz-app pzc">
      <section className="pzc-section pze-section" aria-labelledby="equipos-title">
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <header className="pze-head">
          <div>
            <p className="pzc-eyebrow">Tu club</p>
            <h1 id="equipos-title" ref={headingRef} tabIndex={-1} className="pzc-h1">
              Mis equipos
            </h1>
            <p className="pze-lead">Los equipos donde juegas o eres capitán.</p>
          </div>
          {isEmpty ? null : (
            <Link to={ROUTES.teamsNew} className="pzc-secondary">
              Crear equipo
            </Link>
          )}
        </header>

        <p role="status" className="pze-sr-only">
          {announcement}
        </p>

        {state.status === 'loading' ? <LoadingSkeleton label="Cargando tus equipos" layout="list" /> : null}

        {state.status === 'error' ? (
          <div role="alert" className="pzc-box pze-status">
            <p className="pzc-h2">No pudimos cargar tus equipos</p>
            <p className="pzc-muted">{state.message}</p>
            <button
              type="button"
              className="pzc-cta"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {deleteError ? (
          <p role="alert" className="pze-alert">
            {deleteError}
          </p>
        ) : null}

        {isEmpty ? (
          <section aria-label="Sin equipos" className="pzc-box pze-status">
            <h2 className="pzc-h2">Todavía no formas parte de ningún equipo</h2>
            <p className="pzc-muted">Crea tu equipo o pídele al capitán que te agregue.</p>
            <Link to={ROUTES.teamsNew} className="pzc-cta">
              Crear equipo
            </Link>
          </section>
        ) : null}

        {state.status === 'ready' && state.teams.length > 0 ? (
          <ul className="pze-list">
            {state.teams.map((team) => (
              <li key={team.id} className="pze-item">
                <Link to={teamDetailPath(team.id)} className="pze-card">
                  <Escudo name={team.name} logoUrl={team.logoUrl} />
                  <div className="pze-card__info">
                    <span className="pze-card__name">{team.name}</span>
                    <p className="pze-card__meta">
                      {teamSportLabel(team)} · {team.memberCount} {team.memberCount === 1 ? 'miembro' : 'miembros'}
                    </p>
                    <span className="pze-role" data-role={team.myRole}>
                      {ROLE_LABELS[team.myRole]}
                    </span>
                    {(team.comunas ?? []).length > 0 ? (
                      <p className="pze-card__comunas">{team.comunas.map((comuna) => comuna.nombre).join(' · ')}</p>
                    ) : null}
                  </div>
                </Link>
                {team.myRole === 'capitan' ? (
                  <TeamCardActions teamName={team.name} onDelete={() => setPendingDelete(team)} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {pendingDelete ? (
        <ConfirmModal
          title="Eliminar equipo"
          message={`¿Eliminar «${pendingDelete.name}»? El equipo se archiva y no vuelve a aparecer en tu lista.`}
          confirmLabel="Eliminar equipo"
          danger
          busy={deleteBusy}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setPendingDelete(null)}
          returnFocusFallbackRef={headingRef}
        >
          <p className="pze-confirm__note">
            Se cancelan los partidos propuestos que tenga. Si tiene un partido confirmado próximo,
            primero hay que cancelarlo. No se puede deshacer desde la app.
          </p>
        </ConfirmModal>
      ) : null}
    </main>
  )
}
