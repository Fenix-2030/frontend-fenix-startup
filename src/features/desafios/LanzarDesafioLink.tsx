import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import './lanzarBoton.css'

export const LAUNCH_LABEL = 'Lanzar desafío'
export const NO_TEAM_LABEL = 'Primero arma tu equipo'

export interface LanzarDesafioLinkProps {
  /** Destino del flujo (con equipo, día y franja si el panel los conoce). */
  to: string
  /** Etiqueta; por defecto "Lanzar desafío". */
  label?: string
  /** Sin equipo: no abre el flujo, lleva a crear equipo y no usa azul. */
  noTeam?: boolean
  className?: string
}

/**
 * SCRUM-211 · El botón "Lanzar desafío" (lienzo "Botón Lanzar desafío"): 52 px de alto, radio 12,
 * banderín a la izquierda y los cuatro estados (reposo, hover, foco y "Primero arma tu equipo").
 * Es el ÚNICO azul de la vista: quien lo usa no pone otro botón primario al lado.
 */
export const LanzarDesafioLink = forwardRef<HTMLAnchorElement, LanzarDesafioLinkProps>(function LanzarDesafioLink(
  { to, label = LAUNCH_LABEL, noTeam = false, className },
  ref,
) {
  const classes = ['pzd-launch', className].filter(Boolean).join(' ')
  if (noTeam) {
    return (
      <Link ref={ref} to={ROUTES.teamsNew} className={classes} data-variant="sin-equipo">
        {NO_TEAM_LABEL}
      </Link>
    )
  }
  return (
    <Link ref={ref} to={to} className={classes}>
      <svg
        aria-hidden="true"
        className="pzd-launch__icon"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 21V4" />
        <path d="M5 4h12l-2.5 4L17 12H5" />
      </svg>
      <span className="pzd-launch__label">{label}</span>
    </Link>
  )
})
