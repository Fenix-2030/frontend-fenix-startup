import type { AriaRole, ReactNode } from 'react'
import { buttonClass } from './styles'

export type BannerTone = 'error' | 'warning' | 'info' | 'success'

const BAR: Record<BannerTone, string> = {
  error: 'border-cono',
  warning: 'border-linea',
  info: 'border-cancha',
  success: 'border-pasto',
}

const TEXT: Record<BannerTone, string> = {
  error: 'text-cono-texto font-semibold',
  warning: 'text-asfalto',
  info: 'text-asfalto',
  success: 'text-pasto font-semibold',
}

export interface BannerProps {
  tone?: BannerTone
  /** Rol ARIA explícito (los errores suelen ir con role="alert"). `null` = sin rol. */
  role?: AriaRole | null
  /** Si se pasa, muestra el botón "Reintentar". */
  onRetry?: () => void
  retryLabel?: string
  className?: string
  children: ReactNode
}

/**
 * Aviso en línea: superficie blanca con una franja pintada a la izquierda
 * (cono = error, línea = aviso, cancha = info, pasto = éxito).
 */
export function Banner({
  tone = 'error',
  role,
  onRetry,
  retryLabel = 'Reintentar',
  className = '',
  children,
}: BannerProps) {
  const resolvedRole = role === undefined ? (tone === 'error' ? 'alert' : undefined) : (role ?? undefined)
  return (
    <div
      role={resolvedRole}
      className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-cancha border-l-4 bg-superficie px-3 py-2.5 text-sm shadow-pintada ${BAR[tone]} ${TEXT[tone]}${
        className ? ` ${className}` : ''
      }`}
    >
      <span className="min-w-0 flex-1 basis-48">{children}</span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={buttonClass('danger', { size: 'sm' })}>
          {retryLabel}
        </button>
      ) : null}
    </div>
  )
}
