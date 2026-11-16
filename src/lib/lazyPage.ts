import { createElement, type ComponentType, type ReactElement } from 'react'

/** Página cargada a demanda (SCRUM-190): un componente sin props con `preload()`. */
export type LazyPage = (() => ReactElement) & {
  /** Baja el chunk de la página sin pintarla. Nunca rechaza: un fallo queda guardado para el render. */
  preload: () => Promise<void>
}

/**
 * SCRUM-190 · Como `React.lazy`, más `preload()`: el chunk empieza a bajar antes de pintar (mientras
 * corre la carga de sesión) y, una vez bajado, la página pinta en el primer render sin pasar por el
 * fallback. Mientras baja, el render suspende (lo atrapa el `Suspense` de RouteBoundary); si falló,
 * lanza el error (lo atrapa el error boundary de RouteBoundary, que ofrece recargar).
 */
export function lazyPage(load: () => Promise<ComponentType>): LazyPage {
  let Component: ComponentType | null = null
  let pending: Promise<void> | null = null
  let failure: { error: unknown } | null = null

  function preload(): Promise<void> {
    if (Component !== null) return Promise.resolve()
    pending ??= load().then(
      (loaded) => {
        Component = loaded
      },
      (error: unknown) => {
        failure = { error }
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


/** El `LazyPage` detrás de un elemento (`<Muro />` → Muro), o null si el elemento no es diferido. */
export function lazyPageOf(element: ReactElement): LazyPage | null {
  const type: unknown = element.type
  return typeof type === 'function' && 'preload' in type ? (type as LazyPage) : null
}
