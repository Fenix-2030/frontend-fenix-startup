import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { NotificationIcon } from './icons'
import { badgeText, bellLabel } from './notifText'
import './notificaciones.css'

/**
 * SCRUM-196 AC-1 · Campana del encabezado del muro: lleva a `/notificaciones`. Con sin leer
 * muestra el contador y se anuncia "Notificaciones, N sin leer"; con 0 (o sin dato) va sola.
 * Acepta `ref`: al descartar el aviso emergente el foco vuelve aquí.
 */
export const NotificationBell = forwardRef<HTMLAnchorElement, { count: number | null }>(function NotificationBell(
  { count },
  ref,
) {
  return (
    <Link ref={ref} to={ROUTES.notifications} className="pzn-bell" aria-label={bellLabel(count)}>
      <NotificationIcon kind="bell" size={24} />
      {count !== null && count > 0 ? (
        <span className="pzn-bell__count" aria-hidden="true">
          {badgeText(count)}
        </span>
      ) : null}
    </Link>
  )
})
