import { createElement, type ComponentType, type ReactElement } from 'react'

/** Página cargada a demanda (SCRUM-190): un componente sin props con `preload()`. */
export type LazyPage = (() => ReactElement) & {
  /** Baja el chunk de la página sin pintarla. Nunca rechaza: un fallo queda guardado para el render. */
  preload: () => Promise<void>
}

/** Reinicios de las páginas cuyo chunk falló; `retryFailedPages` los corre. */
const failedPages = new Set<() => void>()

/**
 * SCRUM-190 · Como `React.lazy`, con dos diferencias que necesita el router:
 *  - `preload()`: el chunk empieza a bajar antes de pintar (mientras corre la carga de sesión), y
 *    una vez bajado la página pinta en el primer render, sin pasar por el fallback.
 *  - un fallo de red no queda cacheado para siempre (React.lazy sí lo hace): `retryFailedPages()`
 *    lo olvida y el siguiente render vuelve a pedir el chunk (botón "Reintentar" de RouteBoundary).
 * Mientras baja, el render suspende (lo atrapa el `Suspense` de RouteBoundary); si falló, lanza el
 * error (lo atrapa el error boundary de RouteBoundary).
 */
export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let Component: ComponentType | null = null
  let pending: Promise<void> | null = null
  let failure: { error: unknown } | null = null

  function reset() {
    failure = null
    pending = null
  }

  function preload(): Promise<void> {
    if (Component !== null) return Promise.resolve()
    pending ??= load().then(
      (loaded) => {
        Component = loaded
      },
      (error: unknown) => {
        failure = { error }
        failedPages.add(reset)
      },
    )
    return pending
  }

  function Page(): ReactElement {
    if (Component !== null) return createElement(Component)
    if (failure !== null) throw failure.error
    // Protocolo de Suspense: lanzar la promesa; al resolverse React vuelve a pintar.
    throw preload()
  }

  return Object.assign(Page, { preload })
}

/** Olvida los fallos de carga: el próximo render de esas páginas vuelve a pedir su chunk. */
export function retryFailedPages(): void {
  for (const reset of failedPages) reset()
  failedPages.clear()
}

/** El `LazyPage` detrás de un elemento (`<Muro />` → Muro), o null si el elemento no es diferido. */
export function lazyPageOf(element: ReactElement): LazyPage | null {
  const type: unknown = element.type
  return typeof type === 'function' && 'preload' in type ? (type as LazyPage) : null
}
