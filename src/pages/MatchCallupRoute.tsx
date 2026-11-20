import { Suspense, lazy } from 'react'

/**
 * SCRUM-227: la convocatoria va en su propio chunk (trae el menú de Base UI y no debe pesar en el
 * chunk principal, que mide Lighthouse en /muro). Mientras carga, un fondo Pizarra vacío (mismo
 * `tone` que la ruta, sin destello).
 */
const MatchCallup = lazy(() => import('./MatchCallup').then((m) => ({ default: m.MatchCallup })))

export function MatchCallupRoute() {
  return (
    <Suspense fallback={<main className="pz-app pzc" aria-busy="true" />}>
      <MatchCallup />
    </Suspense>
  )
}
