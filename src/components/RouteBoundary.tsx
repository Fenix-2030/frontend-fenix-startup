import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react'
import { RouteLoading, type RouteTone } from './RouteLoading'

interface RouteBoundaryProps {
  /** Fondo de la pantalla de destino: el de la carga y el del error (SCRUM-137). */
  tone: RouteTone
  children: ReactNode
  /** Recarga la página ("Reintentar"). Inyectable para tests: jsdom no deja espiar `location`. */
  reload?: () => void
}

interface RouteBoundaryState {
  failed: boolean
}

const ERROR_SKIN: Record<RouteTone, { main: string; text: string; button: string }> = {
  pizarra: {
    main: 'pz-app bg-pizarra',
    text: 'text-(--pz-texto)',
    button: 'bg-(--pz-amarillo) text-(--pz-tinta)',
  },
  losa: {
    main: 'bg-losa',
    text: 'text-asfalto',
    button: 'bg-cancha text-white',
  },
}

function reloadPage() {
  window.location.reload()
}

/**
 * SCRUM-190 · Envuelve cada página diferida del router:
 *  - mientras baja su chunk, la misma pantalla de carga que la de sesión (RouteLoading, mismo `tone`),
 *    así que sesión → chunk → pantalla no cambia de fondo;
 *  - si el chunk no baja (red caída, o un deploy nuevo borró el archivo viejo), un error con
 *    "Reintentar" en vez de una pantalla en blanco. Reintentar recarga la página: Chrome guarda en
 *    su mapa de módulos el `import()` fallido y lo devuelve rechazado sin volver a pedirlo
 *    (verificado con Playwright), y tras un deploy hace falta el index.html con los chunks nuevos.
 */
export class RouteBoundary extends Component<RouteBoundaryProps, RouteBoundaryState> {
  state: RouteBoundaryState = { failed: false }

  static getDerivedStateFromError(): Partial<RouteBoundaryState> {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    // Sin datos de usuario: solo el error de carga y la pila de componentes, para la consola del dev.
    if (import.meta.env.DEV) console.error('RouteBoundary', error, info.componentStack) // eslint-disable-line no-console
  }

  private retry = () => {
    const reload = this.props.reload ?? reloadPage
    reload()
  }

  render() {
    const { tone, children } = this.props
    if (!this.state.failed) {
      return <Suspense fallback={<RouteLoading tone={tone} label="Cargando pantalla" />}>{children}</Suspense>
    }
    const skin = ERROR_SKIN[tone]
    return (
      <main
        className={`flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center ${skin.main} ${skin.text}`}
        data-tone={tone}
      >
        <h1 className="text-t2 font-bold">No pudimos cargar esta pantalla</h1>
        <p role="alert">Revisa tu conexión e inténtalo de nuevo.</p>
        <button type="button" onClick={this.retry} className={`rounded-cancha px-5 py-3 font-bold ${skin.button}`}>
          Reintentar
        </button>
      </main>
    )
  }
}
