import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import type { InviteUnavailableReason, InviteView } from '../../services/invites'
import { teamInitials } from '../desafios/bandeja'
import { UNAVAILABLE_TITLE, unavailableCopy } from './invitacionText'

interface EnlaceNoDisponibleProps {
  reason: InviteUnavailableReason
  /** Datos de la invitación si se alcanzaron a cargar (los errores del contrato no los traen). */
  invite: InviteView | null
  /** Con sesión, las salidas van a crear equipo y al muro; sin ella, a registro y a la portada. */
  signedIn: boolean
  /** true si la pantalla reemplazó a la invitación tras tocar "Unirme": el foco pasa al título. */
  focusTitle: boolean
}

/** SCRUM-194 · AC-3 · Enlace vencido, anulado, inexistente o equipo completo (artboard `Invitacion-Vencida`). */
export function EnlaceNoDisponible({ reason, invite, signedIn, focusTitle }: EnlaceNoDisponibleProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const copy = unavailableCopy(reason)

  useEffect(() => {
    if (focusTitle) {
      titleRef.current?.focus()
    }
  }, [focusTitle])

  return (
    <>
      <div className="pzv-gone">
        <p className="pzv-stamp">{copy.stamp}</p>
        <h1 ref={titleRef} tabIndex={-1} className="pzv-title">
          {UNAVAILABLE_TITLE}
        </h1>
        <p className="pzv-gone__text">{copy.text}</p>
      </div>
      {invite ? (
        <div className="pzv-team">
          <span className="pzv-escudo pzv-escudo--small" aria-hidden="true">
            {teamInitials(invite.team.name)}
          </span>
          <div className="pzv-team__body">
            <span className="pzv-team__name">{invite.team.name}</span>
            <span className="pzv-team__by">Te invitó {invite.invitedBy.name}</span>
          </div>
        </div>
      ) : null}
      <div className="pzv-foot">
        <Link to={signedIn ? ROUTES.teamsNew : ROUTES.register} className="pzv-primary">
          Crear mi propio equipo
        </Link>
        <Link to={signedIn ? ROUTES.muro : ROUTES.home} className="pzv-secondary">
          Ir al inicio
        </Link>
      </div>
    </>
  )
}
