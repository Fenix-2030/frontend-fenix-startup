import { Link } from 'react-router-dom'
import { ExampleComponent } from '../components/ExampleComponent'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'

export function Home() {
  const { user, accessToken, status, logout } = useAuth()
  const authenticated = accessToken !== null

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-slate-50 p-8">
      <h1 className="text-4xl font-bold text-slate-900">Fénix</h1>
      <p className="max-w-prose text-center text-slate-600">
        Plataforma para conectar equipos, canchas y partidos amistosos.
      </p>
      {status === 'ready' && authenticated ? (
        <section aria-label="Sesión" className="flex flex-col items-center gap-3">
          <p className="text-lg font-medium text-slate-800">
            Hola, {user?.nombre ?? 'usuario'}
          </p>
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
