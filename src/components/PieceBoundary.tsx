import { Component, createRef, Suspense, type ErrorInfo, type ReactNode } from 'react'

interface PieceBoundaryProps {
  /** La pieza diferida (lazyPage): "Reintentar" olvida su fallo para que el `import()` se pida otra vez. */
  piece: { retry: () => void }
  /** Lo que se ve mientras baja el chunk (fallback del Suspense local). */
  fallback: ReactNode
  /** Texto del error local. Sin `onError`, se pinta en un aviso con "Reintentar" en el lugar de la pieza. */
  errorText: string
  /**
   * Si está, el error lo maneja la pantalla (p. ej. cerrar el modal y avisar en su propio aviso) y aquí
   * no se pinta nada. La pantalla debe desmontar este boundary o llamar a `piece.retry()` antes de
   * volver a pintarlo.
   */
  onError?: () => void
  children: ReactNode
}

interface PieceBoundaryState {
  failed: boolean
}

/**
 * SCRUM-208 · Boundary LOCAL para una pieza diferida de una pantalla (selector de comunas, modal de
 * confirmación). Sin él, si su chunk no baja (red caída, deploy nuevo) el error sube al RouteBoundary
 * de la ruta, que reemplaza toda la pantalla y se pierde lo escrito. Con él, la pantalla sigue montada
 * con su estado y solo la pieza muestra el error.
 *
 * "Reintentar" vuelve a pedir el chunk (`piece.retry()` + re-render). Ojo: Chrome guarda en su mapa de
 * módulos un `import()` fallido y puede devolverlo rechazado sin pedirlo de nuevo (ver RouteBoundary);
 * si vuelve a fallar se ve otra vez el aviso, pero el formulario no se pierde.
 */
export class PieceBoundary extends Component<PieceBoundaryProps, PieceBoundaryState> {
  state: PieceBoundaryState = { failed: false }

  private container = createRef<HTMLDivElement>()

  static getDerivedStateFromError(): Partial<PieceBoundaryState> {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) console.error('PieceBoundary', error, info.componentStack) // eslint-disable-line no-console
    this.props.onError?.()
  }

  private retry = () => {
    this.props.piece.retry()
    this.setState({ failed: false }, () => {
      // El botón desaparece: el foco va al contenedor de la pieza, no a <body>.
      this.container.current?.focus()
    })
  }

  render() {
    const { fallback, errorText, onError, children } = this.props
    let content: ReactNode
    if (!this.state.failed) {
      content = <Suspense fallback={fallback}>{children}</Suspense>
    } else if (onError) {
      content = null
    } else {
      content = (
        <div role="alert" className="pzl-alert">
          <p className="pzl-alert__text">{errorText}</p>
          <button type="button" className="pzl-alert__action" onClick={this.retry}>
            Reintentar
          </button>
        </div>
      )
    }
    return (
      <div ref={this.container} tabIndex={-1} className="outline-none">
        {content}
      </div>
    )
  }
}
