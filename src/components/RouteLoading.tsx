import { LoadingSkeleton } from './LoadingSkeleton'
import type { SpinnerTone } from './Spinner'
// SCRUM-190: Pizarra uses `--pz-*` variables declared by `.pz-app`; the loading state needs them
// even before the deferred route's stylesheet has loaded.
import '../styles/pizarraTokens.css'

/**
 * SCRUM-137 · Fondo de la pantalla de carga: el mismo que pinta la pantalla de destino, para que
 * no haya destello entre el `html` (carbón), la carga y la pantalla. `pizarra` = carbón
 * (--color-pizarra = --pz-carbon); `losa` = pantallas Multicancha, que pintan losa en su <main>.
 */
export type RouteTone = SpinnerTone

const ROUTE_BG: Record<RouteTone, string> = {
  pizarra: 'pz-app bg-pizarra',
  losa: 'bg-losa',
}

/**
 * Pantalla completa de carga (SCRUM-137/151). La usan `RequireAuth` (sesión) y, desde SCRUM-190, el
 * `Suspense` de cada ruta mientras baja su chunk: la misma caja y el mismo fondo, así que pasar de
 * una a otra no cambia nada en pantalla (sin destello ni CLS).
 */
export function RouteLoading({ tone, label }: { tone: RouteTone; label: string }) {
  return (
    <main className={`flex min-h-screen items-center justify-center ${ROUTE_BG[tone]} p-4`} data-tone={tone}>
      <LoadingSkeleton label={label} layout="feed" className="max-w-3xl" />
    </main>
  )
}
