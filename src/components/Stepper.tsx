export interface StepperProps {
  steps: readonly string[]
  /** Índice 0-based del paso activo. */
  current: number
}

/** Indicador de progreso del formulario multi-paso. Muestra solo los círculos
 * en todos los anchos: el nombre del paso activo vive en el heading del
 * formulario ("Paso N de 4: …"), y las 4 etiquetas en fila no caben en la
 * tarjeta de 480px (desbordaban el borde en desktop). Las etiquetas quedan
 * sr-only para lectores de pantalla. */
export function Stepper({ steps, current }: StepperProps) {
  return (
    <nav aria-label="Progreso del formulario">
      <ol className="flex items-center">
        {steps.map((label, index) => {
          const isCurrent = index === current
          const isDone = index < current
          return (
            <li
              key={label}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex items-center ${index < steps.length - 1 ? 'flex-1' : ''}`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                  isDone
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : isCurrent
                      ? 'border-indigo-600 bg-white text-indigo-600'
                      : 'border-gray-300 bg-white text-gray-400'
                }`}
              >
                {isDone ? (
                  <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                    <path
                      fillRule="evenodd"
                      d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.5 7.6a1 1 0 0 1-1.42.005l-3.5-3.5a1 1 0 1 1 1.414-1.414l2.788 2.787 6.797-6.886a1 1 0 0 1 1.414-.006Z"
                      clipRule="evenodd"
                    />
                  </svg>
                ) : (
                  index + 1
                )}
              </span>
              <span className="sr-only">
                {label}
                {isDone ? ' (completado)' : ''}
              </span>
              {index < steps.length - 1 ? (
                <span
                  aria-hidden="true"
                  className={`mx-2 h-px flex-1 ${isDone ? 'bg-indigo-600' : 'bg-gray-300'}`}
                />
              ) : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
