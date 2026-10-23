import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { CourtLines } from '../components/ui/CourtLines'
import { buttonClass, CARD_CLASS } from '../components/ui/styles'
import { ROUTES, newMatchPath } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useReceivedMatchesCount } from '../hooks/useReceivedMatchesCount'

const TILE_CLASS = `${CARD_CLASS} flex h-full min-h-20 flex-col justify-between gap-2 p-3 text-asfalto hover:shadow-[0_2px_0_var(--color-tiza)] sm:min-h-24 sm:p-4`

function TeamsIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-cancha">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 1.3-4.5 3-4.5s3.5 2 3.5 4.5" />
    </svg>
  )
}

function CourtIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-cancha">
      <rect x="3" y="5" width="18" height="14" rx="1" />
      <line x1="12" y1="5" x2="12" y2="19" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-cancha">
      <rect x="4" y="5" width="16" height="15" rx="1" />
      <line x1="4" y1="10" x2="20" y2="10" />
      <line x1="9" y1="3" x2="9" y2="7" />
      <line x1="15" y1="3" x2="15" y2="7" />
    </svg>
  )
}

function HomeBand({ aside, children, tall }: { aside?: ReactNode; children?: ReactNode; tall: boolean }) {
  return (
    <header className="sobre-asfalto relative overflow-hidden bg-asfalto text-white">
      <CourtLines />
      <div className={`relative mx-auto max-w-2xl px-4 pt-5 sm:px-6 ${tall ? 'pb-24' : 'pb-12'}`}>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h1 className="text-t2 titulo-ancho">Fénix</h1>
          {aside}
        </div>
        {children}
      </div>
    </header>
  )
}

export function Home() {
  const { user, accessToken, status, logout } = useAuth()
  const authenticated = accessToken !== null
  // Badge de propuestas recibidas pendientes; si falla, simplemente no se muestra.
  const pendingMatches = useReceivedMatchesCount(status === 'ready' ? accessToken : null)
  const name = user?.nombre ?? 'usuario'
  const initial = (Array.from(name.trim())[0] ?? 'U').toUpperCase()

  if (status === 'ready' && authenticated) {
    return (
      <main className="min-h-screen bg-losa pb-12">
        <HomeBand
          tall
          aside={
            <Link
              to={ROUTES.profile}
              aria-label="Mi perfil"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-linea text-lg font-extrabold text-asfalto hover:bg-white"
            >
              <span aria-hidden="true">{initial}</span>
            </Link>
          }
        >
          <section aria-label="Sesión">
            <p className="mt-9 text-t1 titulo">
              Hola, {name}
            </p>
            <p className="mt-2 pr-10 text-base text-borde sm:pr-0">Tus equipos, canchas y partidos amistosos.</p>
          </section>
        </HomeBand>

        <div className="relative mx-auto -mt-14 max-w-2xl space-y-4 px-4 sm:px-6">
          {pendingMatches ? (
            <Link
              to={`${ROUTES.matches}?tab=recibidos`}
              className="flex min-h-16 items-center gap-4 rounded-cancha bg-linea px-4 py-3 text-asfalto shadow-pintada hover:bg-white"
            >
              <span className="text-t1 titulo leading-none">{pendingMatches}</span>
              <span className="text-base leading-snug">
                <strong className="block font-bold">
                  {pendingMatches === 1 ? 'partido espera tu respuesta' : 'partidos esperan tu respuesta'}
                </strong>
                Revisa la bandeja de recibidos
              </span>
            </Link>
          ) : null}

          <nav aria-label="Accesos principales">
            <ul className="grid grid-cols-3 gap-2 sm:gap-3">
              <li>
                <Link to={ROUTES.teams} className={TILE_CLASS}>
                  <TeamsIcon />
                  <span className="text-base leading-tight font-bold">Mis equipos</span>
                </Link>
              </li>
              <li>
                <Link to={ROUTES.venues} className={TILE_CLASS}>
                  <CourtIcon />
                  <span className="text-base leading-tight font-bold">Canchas</span>
                </Link>
              </li>
              <li>
                <Link to={pendingMatches ? `${ROUTES.matches}?tab=recibidos` : ROUTES.matches} className={TILE_CLASS}>
                  <CalendarIcon />
                  <span className="flex flex-wrap items-center gap-1.5 text-base leading-tight font-bold">
                    Partidos
                    {pendingMatches ? (
                      <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-linea px-1.5 text-sm font-extrabold text-asfalto">
                        <span aria-hidden="true">{pendingMatches}</span>
                        <span className="sr-only">
                          , {pendingMatches} {pendingMatches === 1 ? 'pendiente' : 'pendientes'} de respuesta
                        </span>
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            </ul>
          </nav>

          <Link to={newMatchPath()} className={buttonClass('primary', { size: 'lg', block: true })}>
            Proponer partido
          </Link>

          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => {
                void logout()
              }}
              className={buttonClass('link')}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-losa pb-12">
      <HomeBand tall={false}>
        <p className="mt-9 max-w-md pr-10 text-t1 titulo sm:pr-0">Arma tu equipo, encuentra cancha y rival.</p>
        <p className="mt-3 max-w-md pr-10 text-base text-borde sm:pr-0">
          Plataforma para conectar equipos, canchas y partidos amistosos.
        </p>
      </HomeBand>
      {status === 'ready' ? (
        <div className="mx-auto mt-6 flex max-w-2xl flex-col gap-3 px-4 sm:flex-row sm:px-6">
          <Link to={ROUTES.login} className={buttonClass('primary', { size: 'lg' })}>
            Inicia sesión
          </Link>
          <Link to={ROUTES.register} className={buttonClass('secondary', { size: 'lg' })}>
            Crear cuenta
          </Link>
        </div>
      ) : null}
    </main>
  )
}
