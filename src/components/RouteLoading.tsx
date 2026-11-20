import { Spinner, type SpinnerTone } from './Spinner'
// SCRUM-190: el anillo Pizarra usa variables `--pz-*` que solo declara `.pz-app`. Con las páginas en
// chunks diferidos, sus CSS ya no viajan en la entrada: la carga las trae consigo.
import '../styles/pizarraTokens.css'

/**
 * SCRUM-137 · Fondo de la pantalla de carga: el mismo que pinta la pantalla de destino, para que
 * no haya destello entre el `html` (carbón), la carga y la pantalla. `pizarra` = carbón
 * (--color-pizarra = --pz-carbon); `losa` = pantallas Multicancha, que pintan losa en su <main>.
 */
export type RouteTone = SpinnerTone

const ROUTE_BG: Record<RouteTone, string> = {
  pizarra: 'bg-pizarra',
  losa: 'bg-losa',
}

/**
 * Pantalla completa de carga (SCRUM-137/151). La usan `RequireAuth` (sesión) y, desde SCRUM-190, el
 * `Suspense` de cada ruta mientras baja su chunk: la misma caja y el mismo fondo, así que pasar de
 * una a otra no cambia nada en pantalla (sin destello ni CLS). Sin animación propia: el giro del
 * anillo se detiene con `prefers-reduced-motion` (index.css).
 */
export function RouteLoading({ tone, label }: { tone: RouteTone; label: string }) {
  return (
    <main className={`flex min-h-screen items-center justify-center ${ROUTE_BG[tone]} p-4`} data-tone={tone}>
      <Spinner label={label} tone={tone} />
    </main>
  )
}
