import { Suspense, lazy } from 'react'
import { Spinner } from '../components/Spinner'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'

// SCRUM-230: el detalle de equipo (panel del capitán y vista del jugador) va en su propio chunk,
// como la landing en Home.tsx: no hace crecer el chunk principal (umbral de Lighthouse en /muro).
const TeamDetail = lazy(() => import('./TeamDetail').then((m) => ({ default: m.TeamDetail })))

/** Ruta `/teams/:teamId`: mientras baja el chunk, fondo carbón con el spinner (tono Pizarra). */
export function TeamDetailRoute() {
  return (
    <Suspense
      fallback={
        <main className="pz-app pzc">
          <Spinner label="Cargando equipo" tone="pizarra" />
        </main>
      }
    >
      <TeamDetail />
    </Suspense>
  )
}
