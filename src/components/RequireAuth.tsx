import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { Spinner } from './Spinner'

/**
 * Guard de rutas privadas (equipos): mientras corre el refresh silencioso del
 * boot muestra carga; sin access token redirige al login (AC-F9).
 * Con token y sin `user` (sesión restaurada por cookie) SÍ deja pasar: la
 * identidad la resuelve la pantalla vía JWT/API.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { accessToken, status } = useAuth()

  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-4">
        <Spinner label="Cargando sesión" />
      </main>
    )
  }
  if (accessToken === null) {
    return <Navigate to={ROUTES.login} replace />
  }
  return <>{children}</>
}
