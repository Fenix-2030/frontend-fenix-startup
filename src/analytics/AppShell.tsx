import { useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ConsentBanner } from './ConsentBanner'
import { trackPageView } from './events'

/** page_view en cada cambio de ruta (la app es SPA: el navegador no recarga). */
function PageViewTracker() {
  const { pathname } = useLocation()
  // StrictMode corre el efecto dos veces al montar en desarrollo: no contar doble.
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    trackPageView(pathname, document.title)
  }, [pathname])
  return null
}

/** SCRUM-54 · Raíz de todas las rutas: la pantalla + medición + banner de cookies. */
export function AppShell() {
  return (
    <>
      <PageViewTracker />
      <Outlet />
      <ConsentBanner />
    </>
  )
}
