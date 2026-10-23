import { forwardRef } from 'react'
import type { ButtonHTMLAttributes } from 'react'
import { buttonClass } from './styles'
import type { ButtonSize, ButtonVariant } from './styles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Ancho completo (CTA en mobile, formularios). */
  block?: boolean
}

/** Botón del design system: primary, secondary (outline), danger, dangerSolid, quiet y link. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', block = false, className = '', type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`${buttonClass(variant, { size, block })}${className ? ` ${className}` : ''}`}
      {...rest}
    />
  )
})
