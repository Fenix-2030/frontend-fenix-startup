import { useState } from 'react'
import { teamInitials } from './bandeja'

/**
 * Escudo de equipo de la bandeja (SPEC SCRUM-78 §2 "Logo que falla"): logo sobre blanco o,
 * sin logo o si la imagen falla (`onerror`), iniciales sobre blanco con borde sólido.
 * Decorativo: el nombre del equipo va en el texto de la fila.
 */
export function Escudo({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  const showLogo = logoUrl !== null && logoUrl !== '' && failed !== logoUrl

  return (
    <span className="pzb-escudo" aria-hidden="true">
      {showLogo ? (
        <img src={logoUrl} alt="" className="pzb-escudo__img" loading="lazy" onError={() => setFailed(logoUrl)} />
      ) : (
        <span className="pzb-escudo__initials">{teamInitials(name)}</span>
      )}
    </span>
  )
}
