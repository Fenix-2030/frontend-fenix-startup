import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/instrument-sans/latin-700.css'
import { Navigate } from 'react-router-dom'
import { Suspense, lazy } from 'react'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../context/auth-context'
import { SEO_HOME } from '../constants/seo'
import { usePageMeta } from '../hooks/usePageMeta'
import { useMotionMode } from '../features/canchas/useMotionMode'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'
import '../features/inicio/inicio.css'

// SCRUM-53: la landing (y Motion) va en su propio chunk: quien tiene sesión no lo descarga.
const Landing = lazy(() => import('../landing/Landing').then((m) => ({ default: m.Landing })))

/**
 * Raíz `/`: sin sesión, la landing pública (SCRUM-53); con sesión, redirige al muro (SCRUM-172,
 * reemplaza el inicio de SCRUM-131: sus accesos, perfil, badge y "Cerrar sesión" viven en el muro).
 */
export function Home() {
  const { accessToken, status } = useAuth()
  const mode = useMotionMode()
  usePageMeta({ ...SEO_HOME, social: true })

  // SCRUM-172: con sesión, el inicio es el muro.
  if (status === 'ready' && accessToken !== null) {
    return <Navigate to={ROUTES.muro} replace />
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
