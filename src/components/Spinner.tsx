/**
 * SCRUM-151 · Tono del anillo. `losa` (default) = colores Multicancha de siempre; `pizarra` =
 * tokens `--pz-*` (pista `--pz-gris`, arco `--pz-texto`, ≈12:1 sobre carbón, WCAG 1.4.11).
 * Las variables `--pz-*` solo existen dentro de `.pz-app`, así que la variante Pizarra se las
 * da al propio contenedor del spinner (la clase solo declara variables: no cambia layout).
 */
export type SpinnerTone = 'losa' | 'pizarra'

export interface SpinnerProps {
  /** Texto accesible del estado de carga (no se muestra visualmente por default). */
  label?: string
  /** Paleta del anillo según la dirección visual de la pantalla. */
  tone?: SpinnerTone
}

const WRAPPER: Record<SpinnerTone, string> = {
  losa: 'flex justify-center py-10',
  pizarra: 'pz-app flex justify-center py-10',
}

const RING: Record<SpinnerTone, string> = {
  losa: 'border-borde border-t-cancha',
  pizarra: 'border-(--pz-gris) border-t-(--pz-texto)',
}

/**
 * Indicador de carga: círculo central pintado que gira (con
 * prefers-reduced-motion queda quieto; el estado lo anuncia role=status).
 */
export function Spinner({ label = 'Cargando', tone = 'losa' }: SpinnerProps) {
  return (
    <div role="status" aria-label={label} className={WRAPPER[tone]}>
      <span aria-hidden="true" className={`h-9 w-9 animate-spin rounded-full border-3 ${RING[tone]}`} />
    </div>
  )
}
