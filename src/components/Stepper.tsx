export interface StepperProps {
  steps: readonly string[]
  /** Índice 0-based del paso activo. */
  current: number
}

/** Indicador de progreso del formulario multi-paso con look de línea de cancha:
 * los pasos son marcas sobre una línea pintada (continua donde ya pasaste,
 * punteada donde falta) y el paso activo es un círculo central. Muestra solo
 * los círculos en todos los anchos: el nombre del paso activo vive en el
 * heading del formulario ("Paso N de 4: …"); las etiquetas quedan sr-only
 * para lectores de pantalla. */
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
                className={`flex shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                  isDone
                    ? 'h-8 w-8 bg-cancha text-white'
                    : isCurrent
                      ? 'h-10 w-10 border-3 border-cancha bg-superficie text-base text-cancha'
                      : 'h-8 w-8 border-2 border-tiza bg-superficie text-tiza'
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
                  className={`mx-1.5 flex-1 ${isDone ? 'h-[3px] bg-cancha' : 'border-t-[3px] border-dashed border-borde'}`}
                />
              ) : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
