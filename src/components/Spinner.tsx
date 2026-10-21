export interface SpinnerProps {
  /** Texto accesible del estado de carga (no se muestra visualmente por default). */
  label?: string
}

/** Indicador de carga del design system (mismo indigo que los botones de auth). */
export function Spinner({ label = 'Cargando' }: SpinnerProps) {
  return (
    <div role="status" aria-label={label} className="flex justify-center py-10">
      <span
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-2 border-gray-300 border-t-indigo-600"
      />
    </div>
  )
}
