import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Spinner } from '../components/Spinner'
import { ROLE_LABELS, SPORT_LABELS } from '../constants/teams'
import { ROUTES, teamDetailPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { Escudo } from '../features/desafios/Escudo'
import { useLogoutOn401 } from '../hooks/useLogoutOn401'
import { listTeams } from '../services/teams'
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

  const isEmpty = state.status === 'ready' && state.teams.length === 0

  return (
    <main className="pz-app pzc">
      <section className="pzc-section pze-section" aria-labelledby="equipos-title">
        <Link to={ROUTES.home} className="pzc-back">
          <span aria-hidden="true">←</span> Inicio
        </Link>
        <header className="pze-head">
          <div>
            <p className="pzc-eyebrow">Tu club</p>
            <h1 id="equipos-title" className="pzc-h1">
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

        {state.status === 'loading' ? <Spinner label="Cargando tus equipos" tone="pizarra" /> : null}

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
              <li key={team.id}>
                <Link to={teamDetailPath(team.id)} className="pze-card">
                  <Escudo name={team.name} logoUrl={team.logoUrl} />
                  <div className="pze-card__info">
                    <span className="pze-card__name">{team.name}</span>
                    <p className="pze-card__meta">
                      {SPORT_LABELS[team.sport]} · {team.memberCount} {team.memberCount === 1 ? 'miembro' : 'miembros'}
                    </p>
                    <span className="pze-role" data-role={team.myRole}>
                      {ROLE_LABELS[team.myRole]}
                    </span>
                    {(team.comunas ?? []).length > 0 ? (
                      <p className="pze-card__comunas">{team.comunas.map((comuna) => comuna.nombre).join(' · ')}</p>
                    ) : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </main>
  )
}
