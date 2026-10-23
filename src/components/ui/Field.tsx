import { forwardRef } from 'react'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { FIELD_ERROR_CLASS, HINT_CLASS, INPUT_CLASS, LABEL_CLASS } from './styles'

export function Label({ htmlFor, children, className = '' }: { htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={`${LABEL_CLASS}${className ? ` ${className}` : ''}`}>
      {children}
    </label>
  )
}

/** Error de campo: rojo cono (texto #A33522) con role="alert". */
export function FieldError({ id, children, className = '' }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} role="alert" className={`${FIELD_ERROR_CLASS}${className ? ` ${className}` : ''}`}>
      {children}
    </p>
  )
}

export function Hint({ id, children, className = '' }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <p id={id} className={`${HINT_CLASS}${className ? ` ${className}` : ''}`}>
      {children}
    </p>
  )
}

/** Select nativo con el estilo de los inputs y un chevron pintado (decorativo). */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className = '', children, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={`${INPUT_CLASS} appearance-none pr-10${className ? ` ${className}` : ''}`} {...rest}>
        {children}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-tiza"
      >
        <path d="m5 8 5 5 5-5" />
      </svg>
    </div>
  )
})
