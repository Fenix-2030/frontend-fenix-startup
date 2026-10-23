import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { TeamAvatar } from '../components/TeamAvatar'
import { Banner } from '../components/ui/Banner'
import { CourtHeader, Page } from '../components/ui/CourtHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { CARD_CLASS, buttonClass, chipClass } from '../components/ui/styles'
import { ROLE_LABELS, SPORT_LABELS } from '../constants/teams'
import { ROUTES, teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listTeams } from '../services/teams'
import type { TeamSummary } from '../services/teams'
import { errorMessage } from '../utils/errors'

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; teams: TeamSummary[] }

const GENERIC_ERROR = 'No pudimos cargar tus equipos. Intenta de nuevo en unos minutos.'

/** Pantalla 1: "Mis equipos" — listado de equipos donde soy miembro. */
export function TeamsList() {
  const { accessToken } = useAuth()
  const logoutOn401 = useLogoutOn401()
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)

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

  return (
    <Page
      header={
        <CourtHeader back={{ to: ROUTES.home, label: 'Inicio' }} title="Mis equipos" subtitle="Los equipos donde juegas o eres capitán." />
      }
    >
      {state.status === 'ready' && state.teams.length === 0 ? null : (
        <div className="mb-5 flex justify-end">
          <Link to={ROUTES.teamsNew} className={buttonClass('primary')}>
            Crear equipo
          </Link>
        </div>
      )}

      {state.status === 'loading' ? <Spinner label="Cargando tus equipos" /> : null}

      {state.status === 'error' ? (
        <Banner
          className="mb-4"
          onRetry={() => {
            setState({ status: 'loading' })
            setReloadKey((key) => key + 1)
          }}
        >
          {state.message}
        </Banner>
      ) : null}

      {state.status === 'ready' && state.teams.length === 0 ? (
        <EmptyState
          label="Sin equipos"
          title="Todavía no formas parte de ningún equipo"
          description="Crea tu equipo o pídele al capitán que te agregue."
        >
          <Link to={ROUTES.teamsNew} className={buttonClass('primary')}>
            Crear equipo
          </Link>
        </EmptyState>
      ) : null}

      {state.status === 'ready' && state.teams.length > 0 ? (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {state.teams.map((team) => (
            <li key={team.id}>
              <Link
                to={teamDetailPath(team.id)}
                className={`flex h-full items-center gap-3 p-4 hover:shadow-[0_2px_0_var(--color-tiza)] ${CARD_CLASS}`}
              >
                <TeamAvatar name={team.name} sport={team.sport} logoUrl={team.logoUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-t3 titulo">{team.name}</p>
                  <p className="mt-1 truncate text-sm text-tiza">
                    {SPORT_LABELS[team.sport]} · {team.memberCount}{' '}
                    {team.memberCount === 1 ? 'miembro' : 'miembros'}
                  </p>
                  <span className={`mt-2 ${chipClass(team.myRole === 'capitan' ? 'asfalto' : 'neutral')}`}>
                    {ROLE_LABELS[team.myRole]}
                  </span>
                  {(team.comunas ?? []).length > 0 ? (
                    <p className="mt-2 truncate text-sm text-tiza">
                      {team.comunas.map((comuna) => comuna.nombre).join(' · ')}
                    </p>
                  ) : null}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </Page>
  )
}
