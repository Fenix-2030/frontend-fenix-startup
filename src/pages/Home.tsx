import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { Link } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { ROUTES, newMatchPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useMotionMode } from '../features/canchas/useMotionMode'
import { useReceivedMatchesCount } from '../hooks/useReceivedMatchesCount'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/desafios/bandeja.css'
import '../features/inicio/inicio.css'

// SCRUM-53: la landing (y Motion) va en su propio chunk: quien tiene sesión no lo descarga.
const Landing = lazy(() => import('../landing/Landing').then((m) => ({ default: m.Landing })))

function TeamsIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pzi-icon">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 1.3-4.5 3-4.5s3.5 2 3.5 4.5" />
    </svg>
  )
}

function CourtIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pzi-icon">
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="pzi-icon">
      <rect x="4" y="5" width="16" height="15" rx="1" />
      <line x1="4" y1="10" x2="20" y2="10" />
      <line x1="9" y1="3" x2="9" y2="7" />
      <line x1="15" y1="3" x2="15" y2="7" />
    </svg>
  )
}

/** Singular o plural según el conteo de pendientes (aviso y texto accesible del badge). */
function byCount(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

/** SCRUM-131 · Inicio con sesión en Pizarra (mini-spec de triage, comentario 10471). */
export function Home() {
  const { user, accessToken, status, logout } = useAuth()
  const mode = useMotionMode()
  const authenticated = accessToken !== null
  // Badge de propuestas recibidas pendientes; si falla, simplemente no se muestra.
  const pendingMatches = useReceivedMatchesCount(status === 'ready' ? accessToken : null)
  const name = user?.nombre ?? 'usuario'
  const initial = (Array.from(name.trim())[0] ?? 'U').toUpperCase()

  if (status === 'ready' && authenticated) {
    const matchesHref = pendingMatches ? `${ROUTES.matches}?tab=recibidos` : ROUTES.matches
    return (
      <main className="pz-app pzc" data-mode={mode}>
        <div className="pzc-section">
          <div className="pzi-wrap">
            <header>
              <div className="pzi-top">
                <p className="pzc-eyebrow">Fénix</p>
                <Link to={ROUTES.profile} aria-label="Mi perfil" className="pzi-avatar">
                  <span aria-hidden="true">{initial}</span>
                </Link>
              </div>
              <h1 className="pzc-h1 pzi-h1">Hola, {name}</h1>
              <p className="pzc-muted pzi-lead">Tus equipos, canchas y partidos amistosos.</p>
            </header>

            {pendingMatches ? (
              <Link
                to={`${ROUTES.matches}?tab=recibidos`}
                className="pzb-row pzi-pending"
                data-tone="desafio"
              >
                <span className="pzc-h2 pzi-pending__count">{pendingMatches}</span>
                <span className="pzi-pending__text">
                  <strong>
                    {byCount(pendingMatches, 'partido espera tu respuesta', 'partidos esperan tu respuesta')}
                  </strong>
                  <span className="pzi-pending__hint">Revisa la bandeja de recibidos</span>
                </span>
              </Link>
            ) : null}

            <nav aria-label="Accesos principales" className="pzi-nav">
              <ul className="pzi-grid">
                <li>
                  <Link to={ROUTES.teams} className="pzb-row pzi-tile">
                    <TeamsIcon />
                    <span className="pzi-tile__label">Mis equipos</span>
                  </Link>
                </li>
                <li>
                  <Link to={ROUTES.venues} className="pzb-row pzi-tile">
                    <CourtIcon />
                    <span className="pzi-tile__label">Canchas</span>
                  </Link>
                </li>
                <li>
                  <Link to={matchesHref} className="pzb-row pzi-tile">
                    <CalendarIcon />
                    <span className="pzi-tile__label">
                      Partidos
                      {pendingMatches ? (
                        <span className="pzb-badge">
                          <span aria-hidden="true">{pendingMatches}</span>
                          <span className="pzc-sr">
                            , {pendingMatches} {byCount(pendingMatches, 'pendiente', 'pendientes')} de respuesta
                          </span>
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              </ul>
            </nav>

            <div className="pzi-logout-row">
              <button
                type="button"
                onClick={() => {
                  void logout()
                }}
                className="pzi-logout"
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>

        <div className="pzc-dock">
          <div className="pzc-dock__inner pzc-dock__inner--narrow">
            <Link to={newMatchPath()} className="pzc-cta pzc-dock__primary">
              Lanzar desafío
            </Link>
          </div>
        </div>
      </main>
    )
  }

  // Restaurando la sesión (o bajando el chunk de la landing): fondo carbón con solo la
  // marca, sin accesos, para que un usuario con sesión no vea aparecer la landing al recargar.
  const waiting = (
    <main className="pz-app pzc" data-mode={mode}>
      <div className="pzc-section">
        <div className="pzi-wrap">
          <div className="pzi-top">
            <p className="pzc-eyebrow">Fénix</p>
          </div>
          <p role="status" className="pzc-sr">
            Cargando…
          </p>
        </div>
      </div>
    </main>
  )

  // SCRUM-53: visitante sin sesión → landing pública.
  if (status === 'ready') {
    return (
      <Suspense fallback={waiting}>
        <Landing />
      </Suspense>
    )
  }

  return waiting
}
