import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { usePageMeta } from '../hooks/usePageMeta'
import { Spinner } from './Spinner'

/**
 * SCRUM-137 · Fondo de la carga de sesión: el mismo que pinta la pantalla de destino, para que
 * no haya destello entre el `html` (carbón), la carga y la pantalla. `pizarra` = carbón
 * (--color-pizarra = --pz-carbon); `losa` = pantallas Multicancha (Teams, Profile, VenueForm),
 * que siguen pintando losa en su <main>.
 */
export type RequireAuthTone = 'pizarra' | 'losa'

const LOADING_BG: Record<RequireAuthTone, string> = {
  pizarra: 'bg-pizarra',
  losa: 'bg-losa',
}

/**
 * Guard de rutas privadas (equipos): mientras corre el refresh silencioso del
 * boot muestra carga; sin access token redirige al login (AC-F9).
 * Con token y sin `user` (sesión restaurada por cookie) SÍ deja pasar: la
 * identidad la resuelve la pantalla vía JWT/API.
 */
export function RequireAuth({ children, tone = 'losa' }: { children: ReactNode; tone?: RequireAuthTone }) {
  const { accessToken, status } = useAuth()
  // SCRUM-186: toda ruta con sesión lleva noindex (también durante la carga y el redirect).
  usePageMeta({ noindex: true })

  if (status === 'loading') {
    return (
      <main className={`flex min-h-screen items-center justify-center ${LOADING_BG[tone]} p-4`} data-tone={tone}>
        <Spinner label="Cargando sesión" tone={tone} />
      </main>
    )
  }
  if (accessToken === null) {
    return <Navigate to={ROUTES.login} replace />
  }
  return <>{children}</>
}
