export interface SpinnerProps {
  /** Texto accesible del estado de carga (no se muestra visualmente por default). */
  label?: string
}

/**
 * Indicador de carga: círculo central pintado que gira (con
 * prefers-reduced-motion queda quieto; el estado lo anuncia role=status).
 */
export function Spinner({ label = 'Cargando' }: SpinnerProps) {
  return (
    <div role="status" aria-label={label} className="flex justify-center py-10">
      <span aria-hidden="true" className="h-9 w-9 animate-spin rounded-full border-3 border-borde border-t-cancha" />
    </div>
  )
}
