import { Link } from 'react-router-dom'
import { ExampleComponent } from '../components/ExampleComponent'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { useReceivedMatchesCount } from '../hooks/useReceivedMatchesCount'

export function Home() {
  const { user, accessToken, status, logout } = useAuth()
  const authenticated = accessToken !== null
  // Badge de propuestas recibidas pendientes; si falla, simplemente no se muestra.
  const pendingMatches = useReceivedMatchesCount(status === 'ready' ? accessToken : null)

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-8">
      <h1 className="text-4xl font-bold text-slate-900">Fénix</h1>
      <p className="max-w-prose text-center text-slate-600">
        Plataforma para conectar equipos, canchas y partidos amistosos.
      </p>
      {status === 'ready' && authenticated ? (
        <section aria-label="Sesión" className="flex w-full max-w-sm flex-col items-center gap-4">
          <p className="text-lg font-medium text-slate-800">
            Hola, {user?.nombre ?? 'usuario'}
          </p>
          <nav aria-label="Accesos principales" className="w-full">
            <ul className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              <li>
                <Link
                  to={ROUTES.teams}
                  className="flex h-full min-h-11 items-center justify-center rounded-md bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700 focus:outline-2 focus:outline-indigo-500"
                >
                  Mis equipos
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.venues}
                  className="flex h-full min-h-11 items-center justify-center rounded-md border border-indigo-300 bg-white px-4 py-3 font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-2 focus:outline-indigo-500"
                >
                  Canchas
                </Link>
              </li>
              <li>
                <Link
                  to={pendingMatches ? `${ROUTES.matches}?tab=recibidos` : ROUTES.matches}
                  className="flex h-full min-h-11 items-center justify-center gap-2 rounded-md border border-indigo-300 bg-white px-4 py-3 font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-2 focus:outline-indigo-500"
                >
                  Partidos
                  {pendingMatches ? (
                    <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-indigo-600 px-2 text-xs font-semibold text-white">
                      <span aria-hidden="true">{pendingMatches}</span>
                      <span className="sr-only">
                        , {pendingMatches} {pendingMatches === 1 ? 'pendiente' : 'pendientes'} de respuesta
                      </span>
                    </span>
                  ) : null}
                </Link>
              </li>
              <li>
                <Link
                  to={ROUTES.profile}
                  className="flex h-full min-h-11 items-center justify-center rounded-md border border-indigo-300 bg-white px-4 py-3 font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-2 focus:outline-indigo-500"
                >
                  Mi perfil
                </Link>
              </li>
            </ul>
          </nav>
          <button
            type="button"
            onClick={() => {
              void logout()
            }}
            className="rounded bg-slate-800 px-4 py-2 text-white hover:bg-slate-700 focus:outline-2 focus:outline-slate-500"
          >
            Cerrar sesión
          </button>
        </section>
      ) : null}
      {status === 'ready' && !authenticated ? (
        <Link
          to={ROUTES.login}
          className="rounded bg-slate-800 px-4 py-2 text-white hover:bg-slate-700 focus:outline-2 focus:outline-slate-500"
        >
          Iniciá sesión
        </Link>
      ) : null}
      <ExampleComponent title="Componente de ejemplo" />
    </main>
  )
}
