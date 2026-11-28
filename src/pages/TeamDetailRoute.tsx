import { Suspense, lazy } from 'react'
import { LoadingSkeleton } from '../components/LoadingSkeleton'
import '../styles/pizarraTokens.css'
import '../features/canchas/canchas.css'

// SCRUM-230: el detalle de equipo (panel del capitán y vista del jugador) va en su propio chunk,
// como la landing en Home.tsx: no hace crecer el chunk principal (umbral de Lighthouse en /muro).
const TeamDetail = lazy(() => import('./TeamDetail').then((m) => ({ default: m.TeamDetail })))

/** Ruta `/teams/:teamId`: mientras baja el chunk, muestra el placeholder del detalle. */
export function TeamDetailRoute() {
  return (
    <Suspense
      fallback={
        <main className="pz-app pzc">
          <div className="pz-app pzc">
            <LoadingSkeleton label="Cargando equipo" layout="detail" />
          </div>
        </main>
      }
    >
      <TeamDetail />
    </Suspense>
  )
}
