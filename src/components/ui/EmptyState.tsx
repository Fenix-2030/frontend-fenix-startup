import type { ReactNode } from 'react'

export interface EmptyStateProps {
  /** aria-label de la sección (si no se pasa, sin landmark). */
  label?: string
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
}

/** Estado vacío: recuadro con borde punteado (línea de cancha por pintar). */
export function EmptyState({ label, title, description, children }: EmptyStateProps) {
  const content = (
    <>
      <p className="text-t3 titulo text-asfalto">{title}</p>
      {description ? <p className="mx-auto mt-2 max-w-md text-base text-tiza">{description}</p> : null}
      {children ? <div className="mt-5 flex flex-wrap items-center justify-center gap-3">{children}</div> : null}
    </>
  )
  const className = 'rounded-cancha border-2 border-dashed border-tiza/60 bg-superficie px-5 py-8 text-center sm:px-8 sm:py-10'
  return label ? (
    <section aria-label={label} className={className}>
      {content}
    </section>
  ) : (
    <div className={className}>{content}</div>
  )
}
