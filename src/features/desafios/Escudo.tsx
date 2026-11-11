import { useState } from 'react'
import { teamInitials } from './bandeja'

/** Clases por variante: la bandeja usa `pzb-escudo*` (bandeja.css), el versus `pzd-escudo*` (versus.css). */
const VARIANTS = {
  bandeja: { root: 'pzb-escudo', img: 'pzb-escudo__img', initials: 'pzb-escudo__initials' },
  versus: { root: 'pzd-escudo', img: 'pzd-escudo__logo', initials: 'pzd-escudo__initials' },
} as const

interface EscudoBase {
  /** Nombre del equipo (para las iniciales); `null` = sin equipo, muestra "?". */
  name: string | null
  logoUrl: string | null
}

/** `bandeja` (default): filas, cartel y rivales. `versus`: escena del detalle, con su lado (SCRUM-128). */
export type EscudoProps =
  | (EscudoBase & { variant?: 'bandeja'; side?: never })
  | (EscudoBase & { variant: 'versus'; side: 'proponente' | 'rival' })

/**
 * Escudo de equipo (SPEC SCRUM-78 §2 "Logo que falla"): logo o, sin logo o si la imagen falla
 * (`onerror`), iniciales con fondo y borde sólidos. Decorativo: el nombre del equipo va en el
 * texto que lo acompaña. SCRUM-128: único escudo del front (antes el versus tenía uno propio).
 */
export function Escudo(props: EscudoProps) {
  const { name, logoUrl, variant = 'bandeja' } = props
  const [failed, setFailed] = useState<string | null>(null)
  const showLogo = logoUrl !== null && logoUrl !== '' && failed !== logoUrl
  const css = VARIANTS[variant]
  const initials = name === null ? '?' : teamInitials(name)

  if (props.variant === 'versus') {
    // Mismo DOM que el escudo local previo del versus (sin lazy: la escena está a la vista al cargar).
    return (
      <div className={`${css.root} ${css.root}--${props.side}`}>
        {showLogo ? (
          <img src={logoUrl} alt="" className={css.img} onError={() => setFailed(logoUrl)} />
        ) : (
          <span className={css.initials}>{initials}</span>
        )}
      </div>
    )
  }

  return (
    <span className={css.root} aria-hidden="true">
      {showLogo ? (
        <img src={logoUrl} alt="" className={css.img} loading="lazy" onError={() => setFailed(logoUrl)} />
      ) : (
        <span className={css.initials}>{initials}</span>
      )}
    </span>
  )
}
