import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { TeamAvatar } from '../components/TeamAvatar'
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
    <main className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold text-gray-900">Mis equipos</h1>
          <Link
            to={ROUTES.teamsNew}
            className="inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
          >
            Crear equipo
          </Link>
        </div>

        {state.status === 'loading' ? <Spinner label="Cargando tus equipos" /> : null}

        {state.status === 'error' ? (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            <span>{state.message}</span>
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' })
                setReloadKey((key) => key + 1)
              }}
              className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700 hover:bg-red-100"
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {state.status === 'ready' && state.teams.length === 0 ? (
          <section
            aria-label="Sin equipos"
            className="rounded-lg border border-dashed border-gray-300 bg-white p-8 text-center"
          >
            <p className="text-lg font-medium text-gray-800">Todavía no formas parte de ningún equipo</p>
            <p className="mt-1 text-sm text-gray-500">Crea tu equipo o pídele al capitán que te agregue.</p>
            <Link
              to={ROUTES.teamsNew}
              className="mt-4 inline-flex h-11 items-center rounded-md bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700"
            >
              Crear equipo
            </Link>
          </section>
        ) : null}

        {state.status === 'ready' && state.teams.length > 0 ? (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {state.teams.map((team) => (
              <li key={team.id}>
                <Link
                  to={teamDetailPath(team.id)}
                  className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm transition hover:border-indigo-300 hover:shadow"
                >
                  <TeamAvatar name={team.name} sport={team.sport} logoUrl={team.logoUrl} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">{team.name}</p>
                    <p className="truncate text-sm text-gray-500">
                      {SPORT_LABELS[team.sport]} · {team.memberCount}{' '}
                      {team.memberCount === 1 ? 'miembro' : 'miembros'}
                    </p>
                    <span className="mt-1 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                      {ROLE_LABELS[team.myRole]}
                    </span>
                    {(team.comunas ?? []).length > 0 ? (
                      <p className="mt-1 truncate text-xs text-gray-500">
                        {team.comunas.map((comuna) => comuna.nombre).join(' · ')}
                      </p>
                    ) : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </main>
  )
}
