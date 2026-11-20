import { createElement, type ComponentType, type ReactElement } from 'react'

/** Componente cargado a demanda (SCRUM-190) con `preload()`: una página (sin props) o una pieza de una. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- default: página sin props
export type LazyPage<P extends object = {}> = ((props: P) => ReactElement) & {
  /** Baja el chunk de la página sin pintarla. Nunca rechaza: un fallo queda guardado para el render. */
  preload: () => Promise<void>
  /**
   * SCRUM-208 · Olvida un fallo guardado para que el próximo render (o `preload`) vuelva a llamar al
   * `import()`. Lo usa el "Reintentar" local de las piezas de una página (PieceBoundary). Sin efecto
   * si el chunk ya bajó o si no falló.
   */
  retry: () => void
}

/**
 * SCRUM-190 · Como `React.lazy`, más `preload()`: el chunk empieza a bajar antes de pintar (mientras
 * corre la carga de sesión) y, una vez bajado, la página pinta en el primer render sin pasar por el
 * fallback. Mientras baja, el render suspende (lo atrapa el `Suspense` de RouteBoundary); si falló,
 * lanza el error (lo atrapa el error boundary de RouteBoundary, que ofrece recargar).
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- default: página sin props
export function lazyPage<P extends object = {}>(load: () => Promise<ComponentType<P>>): LazyPage<P> {
  let Component: ComponentType<P> | null = null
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

  function retry(): void {
    if (failure === null) return
    failure = null
    pending = null
  }

  function Page(props: P): ReactElement {
    if (Component !== null) return createElement(Component, props)
    if (failure !== null) throw failure.error
    // Protocolo de Suspense: lanzar la promesa; al resolverse React vuelve a pintar.
    throw preload()
  }

  return Object.assign(Page, { preload, retry })
}


/** El `LazyPage` detrás de un elemento (`<Muro />` → Muro), o null si el elemento no es diferido. */
export function lazyPageOf(element: ReactElement): LazyPage | null {
  const type: unknown = element.type
  return typeof type === 'function' && 'preload' in type ? (type as LazyPage) : null
}
